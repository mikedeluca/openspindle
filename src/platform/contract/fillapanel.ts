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
export const FILLAPANEL_MAX_IMAGE_BYTES = 8 * 1024 * 1024

const Text = (max: number) => z.string().max(max)
const Dbm = z.int().min(-127).max(0).nullable()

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
  /** Whether an admin token is set; without one the panel refuses every change. */
  adminConfigured: z.boolean(),
  gamepad: z.object({
    supported: z.boolean(),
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
  /** Asks for a firmware image file, then sends it to the panel. */
  "fillaPanel.updateFirmware": {
    params: z.strictObject(PanelTarget),
    result: PanelActionResultSchema,
    timeoutMs: 0,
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
