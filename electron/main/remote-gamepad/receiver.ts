import { createSocket } from "node:dgram"
import type { RemoteInfo, Socket } from "node:dgram"
import { isLocalIPv4 } from "../../../src/machine/contract/primitives.ts"
import {
  PanelMessageSchema,
  REMOTE_GAMEPAD_PERIOD_MS,
  REMOTE_GAMEPAD_PROTOCOL,
  REMOTE_GAMEPAD_STALE_MS,
} from "../../../src/platform/contract/remote-gamepad-wire.ts"
import type {
  PanelMessage,
  PanelState,
  RemotePad,
  SpinnvillMessage,
} from "../../../src/platform/contract/remote-gamepad-wire.ts"
import type {
  RemoteGamepadInput,
  RemoteGamepadLink,
} from "../../../src/platform/contract/remote-gamepad.ts"
import { nonce, open, seal } from "./frame.ts"

const WINDOW_MS = 2000
const ACK_MS = 200
const WELCOME_GAP_MS = 100
const REHELLO_GAP_MS = 1000

/** A released pad: what a pad that is gone reads as. */
export const NEUTRAL_PAD: RemotePad = {
  connected: false,
  name: "",
  battery: null,
  axes: [0, 0, 0, 0],
  buttons: 0,
}

export type Pairing = { readonly panelId: string; readonly key: Buffer }

type Session = {
  readonly boot: string
  readonly id: string
  readonly address: string
  readonly port: number
  lastSeq: number
  lastT: number
  /** The least arrival-minus-panel-clock offset seen, rising 1 ms/s for clock drift. */
  minOffset: number
  lastArrival: number
}

export type ReceiverEvents = {
  /** An accepted state, or `live: false` when the pad is gone (stale, bye, unpaired). */
  readonly input: (input: RemoteGamepadInput) => void
  /** The link changed state (none, live, stale) or a session started. */
  readonly changed: () => void
  readonly log: (message: string) => void
}

/**
 * Listens for one paired panel's remote gamepad (docs/remote-gamepad.md): authenticates each
 * datagram with the pairing key, validates it, holds the session the panel's hello opened,
 * refuses replays and delayed states, and takes the pad as gone (centred, released) when no
 * state is accepted for REMOTE_GAMEPAD_STALE_MS. Node only, no Electron.
 */
export class RemoteGamepadReceiver {
  private socket: Socket | null = null
  private pairing: Pairing | null = null
  private session: Session | null = null
  private staleTimer: ReturnType<typeof setTimeout> | null = null
  private state: RemoteGamepadLink["state"] = "none"
  private lastSeenAt: number | null = null
  private arrivals: { at: number; seq: number }[] = []
  private rejected = 0
  private pad: PanelState["pad"] | null = null
  private wifiRssi: number | null = null
  private padRssi: number | null = null
  private armed = false
  private lastAck = 0
  private lastWelcome = 0
  private lastRehello = 0
  private readonly events: ReceiverEvents

  constructor(events: ReceiverEvents) {
    this.events = events
  }

  /** Binds the socket; rejects when it cannot listen there. */
  listen(host: string, port: number): Promise<void> {
    this.close()
    const socket = createSocket({ type: "udp4", reuseAddr: false })
    return new Promise((resolve, reject) => {
      const failed = (error: Error) => {
        socket.close()
        reject(error)
      }
      socket.once("error", failed)
      socket.bind(port, host, () => {
        socket.off("error", failed)
        socket.on("error", (error) =>
          this.events.log(`Remote gamepad socket error: ${error.message}`)
        )
        socket.on("message", (data, remote) => this.receive(data, remote))
        this.socket = socket
        resolve()
      })
    })
  }

  close() {
    this.end("Listener closed")
    this.socket?.close()
    this.socket = null
  }

  /** Only this panel's messages, sealed with its key, are accepted. */
  pair(pairing: Pairing | null) {
    if (
      pairing?.panelId === this.pairing?.panelId &&
      pairing?.key.equals(this.pairing?.key ?? Buffer.alloc(0))
    )
      return
    this.end("Pairing changed")
    this.pairing = pairing
    this.state = "none"
    this.pad = null
    this.events.changed()
  }

  setArmed(armed: boolean) {
    if (armed === this.armed) return
    this.armed = armed
    this.sendAck(Date.now())
  }

  link(): RemoteGamepadLink {
    const now = Date.now()
    this.arrivals = this.arrivals.filter(({ at }) => now - at <= WINDOW_MS)
    const count = this.arrivals.length
    let lossPercent = 0
    if (count > 1) {
      const span = this.arrivals[count - 1].seq - this.arrivals[0].seq + 1
      lossPercent = Math.max(0, Math.min(100, (1 - count / span) * 100))
    }
    return {
      state: this.state,
      from: this.session
        ? `${this.session.address}:${this.session.port}`
        : null,
      lastSeenAt: this.lastSeenAt,
      rateHz: (count * 1000) / WINDOW_MS,
      lossPercent: Math.round(lossPercent * 10) / 10,
      rejected: this.rejected,
      pad: this.pad
        ? {
            connected: this.pad.connected,
            name: this.pad.name,
            battery: this.pad.battery,
          }
        : null,
      wifiRssi: this.wifiRssi,
      padRssi: this.padRssi,
    }
  }

  private reject(reason: string) {
    this.rejected++
    // The first of each hundred, so a flood cannot fill the log.
    if (this.rejected % 100 === 1)
      this.events.log(
        `Remote gamepad datagram refused (${reason}); ${this.rejected} so far`
      )
  }

  private receive(data: Buffer, remote: RemoteInfo) {
    const pairing = this.pairing
    if (remote.family !== "IPv4" || !isLocalIPv4(remote.address)) {
      this.reject("not from a local network address")
      return
    }
    if (!pairing) {
      this.reject("no panel paired")
      return
    }
    const body = open(pairing.key, data)
    if (body === null) {
      this.reject("not sealed with the pairing key")
      return
    }
    const parsed = PanelMessageSchema.safeParse(body)
    if (!parsed.success) {
      this.reject("invalid message")
      return
    }
    const message = parsed.data
    if (message.panel !== pairing.panelId) {
      this.reject("another panel")
      return
    }
    const now = Date.now()
    if (message.type === "hello") this.hello(message, remote, now)
    else this.sessionMessage(message, remote, now)
  }

  private hello(
    message: Extract<PanelMessage, { type: "hello" }>,
    remote: RemoteInfo,
    now: number
  ) {
    if (now - this.lastWelcome < WELCOME_GAP_MS) return
    this.lastWelcome = now
    // Every hello opens a new session: states of an earlier one are refused from now on.
    this.end("New session")
    const session: Session = {
      boot: message.boot,
      id: nonce(),
      address: remote.address,
      port: remote.port,
      lastSeq: 0,
      lastT: -1,
      minOffset: Infinity,
      lastArrival: now,
    }
    this.session = session
    this.events.log(
      `Remote gamepad session opened by ${message.panel} at ${remote.address}:${remote.port}`
    )
    this.events.changed()
    this.send(session, {
      v: REMOTE_GAMEPAD_PROTOCOL,
      type: "welcome",
      panel: message.panel,
      boot: session.boot,
      session: session.id,
      t: now,
      periodMs: REMOTE_GAMEPAD_PERIOD_MS,
      staleMs: REMOTE_GAMEPAD_STALE_MS,
    })
  }

  private sessionMessage(
    message: Exclude<PanelMessage, { type: "hello" }>,
    remote: RemoteInfo,
    now: number
  ) {
    const session = this.session
    if (
      !session ||
      session.id !== message.session ||
      session.boot !== message.boot ||
      session.address !== remote.address ||
      session.port !== remote.port
    ) {
      this.reject("no such session")
      if (now - this.lastRehello >= REHELLO_GAP_MS) {
        this.lastRehello = now
        this.sendTo(remote.address, remote.port, {
          v: REMOTE_GAMEPAD_PROTOCOL,
          type: "rehello",
          panel: message.panel,
          boot: message.boot,
          t: now,
        })
      }
      return
    }
    if (message.seq <= session.lastSeq || message.t < session.lastT) {
      this.reject("replayed or out of order")
      return
    }
    // Panel clock to arrival: a state that took much longer than the quickest one is delayed.
    const offset = now - message.t
    session.minOffset = Math.min(
      session.minOffset + (now - session.lastArrival) / 1000,
      offset
    )
    session.lastArrival = now
    session.lastSeq = message.seq
    session.lastT = message.t
    if (offset - session.minOffset > REMOTE_GAMEPAD_STALE_MS) {
      this.reject("delayed")
      return
    }
    if (message.type === "bye") {
      this.events.log("Remote gamepad: the panel ended its session")
      this.end("Panel said bye")
      this.session = null
      this.events.changed()
      return
    }
    this.accept(message, now)
  }

  private accept(message: PanelState, now: number) {
    this.lastSeenAt = now
    this.arrivals.push({ at: now, seq: message.seq })
    if (this.arrivals.length > 1000) this.arrivals.shift()
    this.pad = message.pad
    this.wifiRssi = message.link.wifiRssi
    this.padRssi = message.link.padRssi
    if (this.staleTimer) clearTimeout(this.staleTimer)
    this.staleTimer = setTimeout(() => this.goStale(), REMOTE_GAMEPAD_STALE_MS)
    if (this.state !== "live") {
      this.state = "live"
      this.events.changed()
    }
    this.events.input({ panelId: message.panel, live: true, pad: message.pad })
    if (now - this.lastAck >= ACK_MS) this.sendAck(now)
  }

  private goStale() {
    this.staleTimer = null
    if (this.state !== "live") return
    this.events.log(
      `Remote gamepad: no state for ${REMOTE_GAMEPAD_STALE_MS} ms; pad released`
    )
    this.release()
    this.state = "stale"
    this.events.changed()
  }

  /** The pad reads as centred and released, and as gone. */
  private release() {
    if (this.staleTimer) clearTimeout(this.staleTimer)
    this.staleTimer = null
    const panelId = this.pairing?.panelId
    if (panelId && this.state === "live")
      this.events.input({ panelId, live: false, pad: NEUTRAL_PAD })
    if (this.pad) this.pad = { ...NEUTRAL_PAD, name: this.pad.name }
  }

  private end(reason: string) {
    if (this.state === "live") {
      this.events.log(`Remote gamepad released: ${reason}`)
      this.release()
      this.state = "stale"
    }
    if (this.staleTimer) clearTimeout(this.staleTimer)
    this.staleTimer = null
    this.session = null
    this.arrivals = []
  }

  private sendAck(now: number) {
    const session = this.session
    const panel = this.pairing?.panelId
    if (!session || !panel) return
    this.lastAck = now
    this.send(session, {
      v: REMOTE_GAMEPAD_PROTOCOL,
      type: "ack",
      panel,
      session: session.id,
      seq: session.lastSeq,
      armed: this.armed,
      t: now,
    })
  }

  private send(session: Session, message: SpinnvillMessage) {
    this.sendTo(session.address, session.port, message)
  }

  private sendTo(address: string, port: number, message: SpinnvillMessage) {
    const key = this.pairing?.key
    if (!this.socket || !key) return
    this.socket.send(seal(key, message), port, address, (error) => {
      if (error)
        this.events.log(`Remote gamepad reply failed: ${error.message}`)
    })
  }
}
