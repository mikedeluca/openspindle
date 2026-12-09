import { z } from "zod"
import {
  REMOTE_GAMEPAD_DEFAULT_PORT,
  RemoteGamepadKeySchema,
  RemotePadSchema,
  RemotePanelIdSchema,
} from "./remote-gamepad-wire.ts"

export const REMOTE_GAMEPAD_NETWORKS = ["loopback", "lan"] as const

export const RemoteGamepadSettingsSchema = z.strictObject({
  /** Whether Spinnvill listens for a paired panel's gamepad at all. Off until turned on. */
  enabled: z.boolean(),
  /** This computer only (127.0.0.1), or every local network address. */
  network: z.enum(REMOTE_GAMEPAD_NETWORKS),
  port: z.int().min(1024).max(65_535),
})
export type RemoteGamepadSettings = z.infer<typeof RemoteGamepadSettingsSchema>

export const DEFAULT_REMOTE_GAMEPAD_SETTINGS: RemoteGamepadSettings = {
  enabled: false,
  network: "loopback",
  port: REMOTE_GAMEPAD_DEFAULT_PORT,
}

const RemotePadSummarySchema = RemotePadSchema.pick({
  connected: true,
  name: true,
  battery: true,
})

export const RemoteGamepadLinkSchema = z.strictObject({
  /** none: nothing heard this session; live: states arrive; stale: they stopped. */
  state: z.enum(["none", "live", "stale"]),
  /** The panel's address while a session is open. */
  from: z.string().max(64).nullable(),
  /** When the last accepted state arrived (epoch ms). */
  lastSeenAt: z.number().nullable(),
  /** States per second and the share lost (by sequence) over the last two seconds. */
  rateHz: z.number().min(0),
  lossPercent: z.number().min(0).max(100),
  /** Datagrams refused since listening: unauthenticated, unknown panel, invalid or replayed. */
  rejected: z.int().min(0),
  pad: RemotePadSummarySchema.nullable(),
  wifiRssi: z.int().nullable(),
  padRssi: z.int().nullable(),
})
export type RemoteGamepadLink = z.infer<typeof RemoteGamepadLinkSchema>

export const RemoteGamepadStatusSchema = z.strictObject({
  settings: RemoteGamepadSettingsSchema,
  listening: z.boolean(),
  /** Where it listens, such as 127.0.0.1:7731. */
  address: z.string().max(64).nullable(),
  /** Why it does not listen although enabled. */
  error: z.string().max(500).nullable(),
  /** The one panel whose messages are accepted; its key is never returned. */
  pairing: z
    .strictObject({
      panelId: RemotePanelIdSchema,
      /** False when the system could not encrypt the key: the pairing lasts this session only. */
      kept: z.boolean(),
    })
    .nullable(),
  link: RemoteGamepadLinkSchema,
})
export type RemoteGamepadStatus = z.infer<typeof RemoteGamepadStatusSchema>

/** One accepted state of the paired panel's pad, or `live: false` when it is gone. */
export const RemoteGamepadInputSchema = z.strictObject({
  panelId: RemotePanelIdSchema,
  live: z.boolean(),
  pad: RemotePadSchema,
})
export type RemoteGamepadInput = z.infer<typeof RemoteGamepadInputSchema>

export const RemoteGamepadPairingSchema = z.strictObject({
  panelId: RemotePanelIdSchema,
  key: RemoteGamepadKeySchema,
})

export const remoteGamepadMethods = {
  "remoteGamepad.status": {
    params: z.undefined(),
    result: RemoteGamepadStatusSchema,
    timeoutMs: 10_000,
  },
  /** Starts, stops or moves the listener at once; the change is kept. */
  "remoteGamepad.update": {
    params: RemoteGamepadSettingsSchema.partial(),
    result: RemoteGamepadStatusSchema,
    timeoutMs: 10_000,
  },
  /** Pairs the panel whose ID and key are entered; replaces any earlier pairing. */
  "remoteGamepad.pair": {
    params: RemoteGamepadPairingSchema,
    result: RemoteGamepadStatusSchema,
    timeoutMs: 10_000,
  },
  "remoteGamepad.forget": {
    params: z.undefined(),
    result: RemoteGamepadStatusSchema,
    timeoutMs: 10_000,
  },
  /** The Jog card's arming of the remote pad, for the panel to show. */
  "remoteGamepad.reportArmed": {
    params: z.strictObject({ armed: z.boolean() }),
    result: z.void(),
  },
} as const

export const remoteGamepadEvents = {
  "remoteGamepad.changed": {
    params: z.undefined(),
    data: RemoteGamepadStatusSchema,
  },
  "remoteGamepad.input": {
    params: z.undefined(),
    data: RemoteGamepadInputSchema,
  },
} as const
