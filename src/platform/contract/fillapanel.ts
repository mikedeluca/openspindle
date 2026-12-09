import { z } from "zod"
import { LocalIPv4Schema } from "../../machine/contract/primitives.ts"
import { RemotePanelIdSchema } from "./remote-gamepad-wire.ts"

/**
 * A FillaPanel's HTTP API, version 1 (docs/fillapanel.md): what Spinnvill reads from a panel
 * and sends it. Everything the panel answers is untrusted and read through these schemas; a
 * field Spinnvill does not use is ignored, so a newer panel still reads.
 */
export const FILLAPANEL_API = 1
export const FILLAPANEL_HTTP_PORT = 80
/** The largest firmware image Spinnvill sends a panel. */
export const FILLAPANEL_MAX_IMAGE_BYTES = 4 * 1024 * 1024
/** The most log text one read returns; the panel holds 64 KB by default. */
export const FILLAPANEL_MAX_LOG_BYTES = 512 * 1024
/** The largest screen image accepted (800×480 at 16 bits is about 770 KB). */
export const FILLAPANEL_MAX_SCREEN_BYTES = 2 * 1024 * 1024

const Text = (max: number) => z.string().max(max)
const Dbm = z.int().min(-127).max(0).nullable()

const ColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/)

export const HALO_PATTERNS = [
  "off",
  "solid",
  "breathe",
  "chase",
  "blink",
  "split",
] as const

export const PanelHaloSchema = z.object({
  pattern: z.enum(HALO_PATTERNS),
  color: ColorSchema,
  color2: ColorSchema,
  brightness: z.int().min(0).max(100),
  leds: z.int().min(1).max(64),
})
export type PanelHalo = z.infer<typeof PanelHaloSchema>

export const PanelInfoSchema = z.object({
  product: z.literal("FillaPanel"),
  api: z.literal(FILLAPANEL_API),
  /** The panel's hostname, which is its ID for pairing. */
  id: RemotePanelIdSchema,
  version: Text(40),
  uptimeS: z.int().min(0),
  machine: z.object({
    adapter: Text(32),
    /** Whether a machine is attached to the panel now. */
    attached: z.boolean(),
    /** The attached machine's name, as it announces itself; "" when not known. */
    name: Text(128),
    model: Text(32),
    /** The machine's own Wi-Fi address, if known. */
    wifiIp: LocalIPv4Schema.nullable(),
    /** How the panel reaches the machine: its USB port, or the network. */
    link: z.enum(["usb", "tcp"]),
    /** Whether the attached machine is the one the panel is paired with. */
    pair: z.enum(["none", "ok", "new", "mismatch"]),
    /** The machine the panel is paired with; "" when none. */
    pairedName: Text(128),
  }),
  network: z.object({
    ethernet: z.object({ up: z.boolean(), ip: LocalIPv4Schema.nullable() }),
    wifi: z.object({
      configured: z.boolean(),
      up: z.boolean(),
      ssid: Text(32),
      ip: LocalIPv4Schema.nullable(),
      rssi: Dbm,
    }),
  }),
  system: z.object({
    state: z.enum(["normal", "updating", "update-pending", "restarting"]),
    /** 0–100 while updating, else -1. */
    progress: z.int().min(-1).max(100),
    message: Text(120),
  }),
  /** The panel's own gate for restarting and network changes: never while the machine works. */
  idle: z.object({ ok: z.boolean(), reason: Text(200).nullable() }),
  /** Whether an admin token is set; without one the panel is open, as the Z1 is. */
  adminConfigured: z.boolean(),
  /** What the panel's LED ring shows now, to draw it alike. */
  halo: PanelHaloSchema.optional(),
  gamepad: z.object({
    supported: z.boolean(),
    /**
     * Extension: false until the panel has really tried Bluetooth. Its radio is only
     * woken to pair, so `supported` alone means "not ruled out" until then.
     */
    checked: z.boolean().optional(),
    /** Extension: why Bluetooth isn't working, or what it is doing. */
    detail: Text(160).optional(),
    /** Bluetooth pairing mode is open. */
    pairing: z.boolean(),
    paired: z.object({ name: Text(64), address: Text(32) }).nullable(),
    connected: z.boolean(),
    battery: z.int().min(0).max(100).nullable(),
    rssi: Dbm,
    /** Where the panel sends the pad (docs/remote-gamepad.md), and whether a session is open. */
    spinnvill: z
      .object({
        host: LocalIPv4Schema,
        port: z.int().min(1).max(65_535),
        linked: z.boolean(),
        armed: z.boolean(),
      })
      .nullable(),
  }),
})
export type PanelInfo = z.infer<typeof PanelInfoSchema>

/** The panel's refusal of a request: what it was and why, in words to show. */
export const PanelErrorSchema = z.object({
  error: z.enum(["unauthorized", "busy", "invalid", "unsupported", "failed"]),
  reason: Text(200),
  /** A stable finer code, such as machine_running; not shown. */
  detail: Text(40).nullable().optional(),
})

export const PanelWifiSchema = z.strictObject({
  /** "" forgets the network. */
  ssid: z.string().max(32),
  /** 8–63 characters, or "" for an open network or to keep the stored one for the same SSID. */
  password: z
    .string()
    .max(63)
    .refine(
      (password) => password === "" || password.length >= 8,
      "A Wi-Fi password is 8 to 63 characters."
    ),
})
export type PanelWifi = z.infer<typeof PanelWifiSchema>

/** The panel's admin token, as its screen or setup shows it. */
export const PanelTokenSchema = z
  .string()
  .trim()
  .min(16, "The panel's admin token is 16 to 64 characters.")
  .max(64, "The panel's admin token is 16 to 64 characters.")
  .regex(/^[\x21-\x7e]+$/, "The token has no spaces or special characters.")

/** What the panel said to a request; a refusal is a result, not an error. */
export const PanelActionResultSchema = z.strictObject({
  ok: z.boolean(),
  message: z.string().max(300),
})
export type PanelActionResult = z.infer<typeof PanelActionResultSchema>

const PanelTarget = { host: LocalIPv4Schema }

/** Text of the panel's log after an offset, and the offsets it holds. */
export const PanelLogSchema = z.strictObject({
  text: z.string().max(FILLAPANEL_MAX_LOG_BYTES),
  /** The oldest offset the panel still holds: older text was overwritten. */
  first: z.int().min(0),
  /** The offset to read from next. */
  next: z.int().min(0),
})
export type PanelLog = z.infer<typeof PanelLogSchema>

/** What the panel's display shows now: a BMP image. */
export const PanelScreenSchema = z.strictObject({
  bmp: z.custom<Uint8Array>(
    (value) =>
      value instanceof Uint8Array &&
      value.byteLength <= FILLAPANEL_MAX_SCREEN_BYTES,
    "Expected the screen image's bytes."
  ),
  /** Increases when the screen changes; null when the panel does not say. */
  seq: z.int().min(0).nullable(),
})
export type PanelScreen = z.infer<typeof PanelScreenSchema>

const Length = z.number().min(0).max(200)

/** One tool of a job, as the panel shows it beside its number (PUT /api/v1/job). */
export const PanelJobToolSchema = z.strictObject({
  number: z.int().min(0).max(9999),
  name: Text(64),
  /** The tool library's kind ("flat end mill", "ball end mill", "drill", "engraving"…). */
  kind: Text(40),
  diameter: Length,
  fluteLength: Length.optional(),
  shankDiameter: Length.optional(),
  /** Included angle of a V-bit's or drill's point, in degrees. */
  tipAngle: z.number().min(0).max(180).optional(),
  tipDiameter: Length.optional(),
  flutes: z.int().min(0).max(12).optional(),
  /** The library's coating ("TiN", "Nano blue", "DLC"…), which colors the drawing. */
  coating: Text(32).optional(),
})
export type PanelJobTool = z.infer<typeof PanelJobToolSchema>

/** What Spinnvill tells a panel about the job it sends: its title and its tools. */
export const PanelJobSchema = z.strictObject({
  title: Text(63).optional(),
  tools: z.array(PanelJobToolSchema).max(32),
})
export type PanelJob = z.infer<typeof PanelJobSchema>

/** A panel as Spinnvill sees it: its information, or why it cannot be read. */
export const PanelStatusSchema = z.strictObject({
  host: LocalIPv4Schema,
  info: PanelInfoSchema.nullable(),
  error: z.string().max(300).nullable(),
  /** Whether Spinnvill keeps this panel's admin token; the token itself is never returned. */
  hasToken: z.boolean(),
})
export type PanelStatus = z.infer<typeof PanelStatusSchema>

export const fillaPanelMethods = {
  "fillaPanel.status": {
    params: z.strictObject(PanelTarget),
    result: PanelStatusSchema,
    timeoutMs: 10_000,
  },
  /** Keeps the panel's admin token, encrypted, once the panel accepts it. */
  "fillaPanel.setToken": {
    params: z.strictObject({ ...PanelTarget, token: PanelTokenSchema }),
    result: PanelActionResultSchema,
    timeoutMs: 10_000,
  },
  "fillaPanel.forgetToken": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 10_000,
  },
  "fillaPanel.setWifi": {
    params: z.strictObject({ ...PanelTarget, wifi: PanelWifiSchema }),
    result: PanelActionResultSchema,
    timeoutMs: 15_000,
  },
  "fillaPanel.reboot": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 10_000,
  },
  /** The panel's log after an offset; it never needs the admin token. */
  "fillaPanel.log": {
    params: z.strictObject({ ...PanelTarget, since: z.int().min(0) }),
    result: PanelLogSchema,
    timeoutMs: 10_000,
  },
  /** What the panel's display shows; it never needs the admin token. */
  "fillaPanel.screen": {
    params: z.strictObject(PanelTarget),
    result: PanelScreenSchema,
    timeoutMs: 15_000,
  },
  /** Asks for a firmware image file, then sends it to the panel. */
  "fillaPanel.updateFirmware": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 0,
  },
  /** Tells the panel the job's title and tools, so its screen names them. */
  "fillaPanel.describeJob": {
    params: z.strictObject({ ...PanelTarget, job: PanelJobSchema }),
    result: PanelActionResultSchema,
    timeoutMs: 10_000,
  },
  /** Opens the panel's Bluetooth pairing for a gamepad. */
  "fillaPanel.pairGamepad": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 10_000,
  },
  "fillaPanel.forgetGamepad": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 10_000,
  },
  /** Pairs this Spinnvill with the panel's remote gamepad: a new key, sent to the panel. */
  "fillaPanel.linkGamepad": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 15_000,
  },
} as const
