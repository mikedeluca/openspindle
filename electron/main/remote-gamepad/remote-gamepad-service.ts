import { readFileSync } from "node:fs"
import path from "node:path"
import { z } from "zod"
import {
  DEFAULT_REMOTE_GAMEPAD_SETTINGS,
  RemoteGamepadSettingsSchema,
} from "../../../src/platform/contract/remote-gamepad"
import type {
  RemoteGamepadInput,
  RemoteGamepadSettings,
  RemoteGamepadStatus,
} from "../../../src/platform/contract/remote-gamepad"
import {
  RemoteGamepadKeySchema,
  RemotePanelIdSchema,
} from "../../../src/platform/contract/remote-gamepad-wire"
import { log } from "../diagnostics/log"
import { writeFileAtomic } from "../services/atomic-write"
import { secretFile } from "../services/secret-file"
import type { SecretFile } from "../services/secret-file"
import { RemoteGamepadReceiver } from "./receiver"

/** A setting that is missing or unreadable follows the default; the others stay. */
const StoredSchema = z.object({
  enabled: RemoteGamepadSettingsSchema.shape.enabled
    .optional()
    .catch(undefined),
  network: RemoteGamepadSettingsSchema.shape.network
    .optional()
    .catch(undefined),
  port: RemoteGamepadSettingsSchema.shape.port.optional().catch(undefined),
})
const StoredPairingSchema = z.strictObject({
  panelId: RemotePanelIdSchema,
  key: RemoteGamepadKeySchema,
})
type Pairing = z.infer<typeof StoredPairingSchema>

const hostOf = (network: RemoteGamepadSettings["network"]) =>
  network === "lan" ? "0.0.0.0" : "127.0.0.1"

function listenFailure(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const code = (error as NodeJS.ErrnoException).code
  if (code === "EADDRINUSE") return "another program listens there"
  if (code === "EACCES") return "the system does not allow it"
  return error.message
}

function chosenIn(
  patch: Partial<RemoteGamepadSettings>
): Partial<RemoteGamepadSettings> {
  const chosen: Partial<RemoteGamepadSettings> = {}
  if (patch.enabled !== undefined) chosen.enabled = patch.enabled
  if (patch.network !== undefined) chosen.network = patch.network
  if (patch.port !== undefined) chosen.port = patch.port
  return chosen
}

/**
 * The remote gamepad listener (docs/remote-gamepad.md): off until enabled in Settings, then a
 * UDP socket on the loopback address or, when chosen, every local network address. It accepts
 * only the paired panel; its key is kept encrypted (remote-gamepad-pairing) and never leaves the
 * main process. Accepted pad states go to the page, the gamepad source of the Jog card.
 */
export class RemoteGamepadService {
  private readonly file: string
  private readonly secret: SecretFile
  private chosen: Partial<RemoteGamepadSettings>
  private pairing: Pairing | null = null
  private kept = false
  private writes: Promise<void> = Promise.resolve()
  private changing: Promise<void> = Promise.resolve()
  private listening: string | null = null
  private error: string | null = null
  private readonly statusListeners = new Set<
    (status: RemoteGamepadStatus) => void
  >()
  private readonly inputListeners = new Set<
    (input: RemoteGamepadInput) => void
  >()
  private ticker: ReturnType<typeof setInterval> | null = null
  private readonly receiver: RemoteGamepadReceiver

  constructor(userData: string) {
    this.file = path.join(userData, "remote-gamepad.json")
    this.secret = secretFile(path.join(userData, "remote-gamepad-pairing"))
    this.chosen = this.readSync()
    this.receiver = new RemoteGamepadReceiver({
      input: (input) => {
        for (const listener of this.inputListeners) listener(input)
      },
      changed: () => this.emit(),
      log: (message) => log.info(message),
    })
  }

  get settings(): RemoteGamepadSettings {
    return { ...DEFAULT_REMOTE_GAMEPAD_SETTINGS, ...this.chosen }
  }

  async status(): Promise<RemoteGamepadStatus> {
    await this.changing
    return this.snapshot()
  }

  /** At launch: restores the pairing, then listens when enabled. */
  async start(): Promise<RemoteGamepadStatus> {
    const stored = await this.secret.load()
    if (stored) {
      try {
        const parsed = StoredPairingSchema.safeParse(JSON.parse(stored))
        if (parsed.success) {
          this.pairing = parsed.data
          this.kept = true
        }
      } catch {
        // Unreadable: not paired.
      }
    }
    this.receiver.pair(this.receiverPairing())
    return this.apply()
  }

  async update(
    patch: Partial<RemoteGamepadSettings>
  ): Promise<RemoteGamepadStatus> {
    const previous = this.chosen
    const next = { ...previous, ...chosenIn(patch) }
    this.chosen = next
    const contents = `${JSON.stringify({ version: 1, ...next }, null, 2)}\n`
    const write = this.writes.then(() => writeFileAtomic(this.file, contents))
    this.writes = write.catch(() => undefined)
    try {
      await write
    } catch (error) {
      if (this.chosen === next) this.chosen = previous
      throw error
    }
    log.info("Remote gamepad settings changed", this.settings)
    return this.apply()
  }

  async pair(pairing: Pairing): Promise<RemoteGamepadStatus> {
    const parsed = StoredPairingSchema.parse(pairing)
    this.pairing = parsed
    this.kept = await this.secret.save(JSON.stringify(parsed))
    this.receiver.pair(this.receiverPairing())
    log.info(`Remote gamepad paired with panel ${parsed.panelId}`)
    this.emit()
    return this.snapshot()
  }

  async forget(): Promise<RemoteGamepadStatus> {
    const panel = this.pairing?.panelId
    this.pairing = null
    this.kept = false
    await this.secret.clear()
    this.receiver.pair(null)
    if (panel) log.info(`Remote gamepad pairing with ${panel} forgotten`)
    this.emit()
    return this.snapshot()
  }

  reportArmed(armed: boolean) {
    this.receiver.setArmed(armed)
  }

  subscribe(listener: (status: RemoteGamepadStatus) => void): () => void {
    this.statusListeners.add(listener)
    listener(this.snapshot())
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  watchInput(listener: (input: RemoteGamepadInput) => void): () => void {
    this.inputListeners.add(listener)
    return () => {
      this.inputListeners.delete(listener)
    }
  }

  dispose() {
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = null
    this.receiver.close()
    this.listening = null
    this.statusListeners.clear()
    this.inputListeners.clear()
  }

  private receiverPairing() {
    if (!this.pairing) return null
    return {
      panelId: this.pairing.panelId,
      key: Buffer.from(this.pairing.key, "hex"),
    }
  }

  private snapshot(): RemoteGamepadStatus {
    return {
      settings: this.settings,
      listening: this.listening !== null,
      address: this.listening,
      error: this.error,
      pairing: this.pairing
        ? { panelId: this.pairing.panelId, kept: this.kept }
        : null,
      link: this.receiver.link(),
    }
  }

  private emit() {
    const status = this.snapshot()
    // While a pad is live, its rate and loss are sent again each second.
    if (status.link.state === "live" && !this.ticker)
      this.ticker = setInterval(() => this.emit(), 1000)
    if (status.link.state !== "live" && this.ticker) {
      clearInterval(this.ticker)
      this.ticker = null
    }
    for (const listener of this.statusListeners) listener(status)
  }

  /** Listens, stops or moves to follow the settings. */
  private apply(): Promise<RemoteGamepadStatus> {
    this.changing = this.changing.then(async () => {
      const { enabled, network, port } = this.settings
      const address = `${hostOf(network)}:${port}`
      if (!enabled) {
        if (this.listening) log.info("Remote gamepad listener stopped")
        this.receiver.close()
        this.listening = null
        this.error = null
        return
      }
      if (this.listening === address) return
      try {
        await this.receiver.listen(hostOf(network), port)
        this.listening = address
        this.error = null
        log.info(`Remote gamepad listening on ${address}`)
      } catch (error) {
        this.listening = null
        this.error = `It could not listen on ${address}: ${listenFailure(error)}.`
        log.warn("Remote gamepad listener could not start", error)
      }
    })
    return this.changing.then(() => {
      this.emit()
      return this.snapshot()
    })
  }

  private readSync(): Partial<RemoteGamepadSettings> {
    try {
      const stored = StoredSchema.safeParse(
        JSON.parse(readFileSync(this.file, "utf8"))
      )
      if (stored.success) return chosenIn(stored.data)
    } catch {
      // Missing or unreadable: the defaults.
    }
    return {}
  }
}
