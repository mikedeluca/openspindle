import { z } from "zod"

/**
 * The remote gamepad wire protocol, version 1 (docs/remote-gamepad.md): UDP datagrams between a
 * panel that holds a gamepad (a FillaPanel) and Spinnvill's main process. Each datagram is the
 * HMAC-SHA256 of its body under the pairing key, as 64 lowercase hex characters, followed by
 * the body: one JSON object. Zod only, so the main process and the dev tool share it.
 */
export const REMOTE_GAMEPAD_PROTOCOL = 1
export const REMOTE_GAMEPAD_DEFAULT_PORT = 7731
/** The largest datagram either side sends or accepts. */
export const REMOTE_GAMEPAD_MAX_DATAGRAM = 1024
/** The panel sends a state at least this often, changed or not. */
export const REMOTE_GAMEPAD_PERIOD_MS = 20
/**
 * No accepted state for this long, or a state delayed this much: the pad is gone. The same
 * bound as a local pad's delayed input and the machine process's direct-input expiry.
 */
export const REMOTE_GAMEPAD_STALE_MS = 150
/** Standard Gamepad API buttons 0–16 as a bit mask. */
export const REMOTE_GAMEPAD_BUTTONS = 17

const PanelIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, "A panel ID is 1–63 of a–z, 0–9 and -.")
const NonceSchema = z.string().regex(/^[0-9a-f]{16}$/)
const TimeSchema = z.int().min(0).max(Number.MAX_SAFE_INTEGER)
const AxisSchema = z.number().min(-1).max(1)
const DbmSchema = z.int().min(-127).max(0).nullable()

export const RemotePanelIdSchema = PanelIdSchema

/** 16 random bytes as 32 lowercase hex characters; spaces and dashes in typing are ignored. */
export const RemoteGamepadKeySchema = z
  .string()
  .transform((key) => key.replace(/[\s-]/g, "").toLowerCase())
  .pipe(
    z
      .string()
      .regex(/^[0-9a-f]{32}$/, "A pairing key is 32 hexadecimal characters.")
  )

export const RemotePadSchema = z.strictObject({
  /** A gamepad is paired to the panel and connected to it now. */
  connected: z.boolean(),
  name: z.string().max(64),
  /** 0–100, or null when the pad does not report it. */
  battery: z.int().min(0).max(100).nullable(),
  /** Standard Gamepad API axes: left x, left y, right x, right y; y is positive down. */
  axes: z.tuple([AxisSchema, AxisSchema, AxisSchema, AxisSchema]),
  /** Bit n is Standard Gamepad API button n pressed. */
  buttons: z
    .int()
    .min(0)
    .max(2 ** REMOTE_GAMEPAD_BUTTONS - 1),
})
export type RemotePad = z.infer<typeof RemotePadSchema>

export const PanelHelloSchema = z.strictObject({
  v: z.literal(REMOTE_GAMEPAD_PROTOCOL),
  type: z.literal("hello"),
  panel: PanelIdSchema,
  /** Random per panel start (or per link restart); answered with a session. */
  boot: NonceSchema,
  t: TimeSchema,
})

export const PanelStateSchema = z.strictObject({
  v: z.literal(REMOTE_GAMEPAD_PROTOCOL),
  type: z.literal("state"),
  panel: PanelIdSchema,
  boot: NonceSchema,
  /** The session of Spinnvill's last welcome. */
  session: NonceSchema,
  /** Increases by one per state in a session, from 1. */
  seq: z
    .int()
    .min(1)
    .max(2 ** 32 - 1),
  /** The panel's monotonic clock in ms when the pad was read. */
  t: TimeSchema,
  pad: RemotePadSchema,
  link: z.strictObject({
    /** The panel's Wi-Fi signal, if it is on Wi-Fi. */
    wifiRssi: DbmSchema,
    /** The pad's Bluetooth signal, if known. */
    padRssi: DbmSchema,
  }),
})
export type PanelState = z.infer<typeof PanelStateSchema>

export const PanelByeSchema = z.strictObject({
  v: z.literal(REMOTE_GAMEPAD_PROTOCOL),
  type: z.literal("bye"),
  panel: PanelIdSchema,
  boot: NonceSchema,
  session: NonceSchema,
  seq: z
    .int()
    .min(1)
    .max(2 ** 32 - 1),
  t: TimeSchema,
})

export const PanelMessageSchema = z.discriminatedUnion("type", [
  PanelHelloSchema,
  PanelStateSchema,
  PanelByeSchema,
])
export type PanelMessage = z.infer<typeof PanelMessageSchema>

export const SpinnvillWelcomeSchema = z.strictObject({
  v: z.literal(REMOTE_GAMEPAD_PROTOCOL),
  type: z.literal("welcome"),
  panel: PanelIdSchema,
  boot: NonceSchema,
  session: NonceSchema,
  t: TimeSchema,
  /** How often to send states, and when Spinnvill takes the pad as gone. */
  periodMs: z.int().positive(),
  staleMs: z.int().positive(),
})

export const SpinnvillAckSchema = z.strictObject({
  v: z.literal(REMOTE_GAMEPAD_PROTOCOL),
  type: z.literal("ack"),
  panel: PanelIdSchema,
  session: NonceSchema,
  /** The newest state accepted. */
  seq: z
    .int()
    .min(0)
    .max(2 ** 32 - 1),
  /** Whether Spinnvill's Jog card has this pad armed. */
  armed: z.boolean(),
  t: TimeSchema,
})

/** A state for a session Spinnvill no longer has: send hello again. */
export const SpinnvillRehelloSchema = z.strictObject({
  v: z.literal(REMOTE_GAMEPAD_PROTOCOL),
  type: z.literal("rehello"),
  panel: PanelIdSchema,
  boot: NonceSchema,
  t: TimeSchema,
})

export const SpinnvillMessageSchema = z.discriminatedUnion("type", [
  SpinnvillWelcomeSchema,
  SpinnvillAckSchema,
  SpinnvillRehelloSchema,
])
export type SpinnvillMessage = z.infer<typeof SpinnvillMessageSchema>
