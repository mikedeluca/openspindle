import type {
  MachineSnapshot,
  RunRequest,
  PreparedProgram,
  PrepareResult,
  SerialDevice,
  SerialTarget,
} from "../contract/index.ts"

/**
 * Everything the machine core needs from its host. The machine process supplies Node
 * implementations; the core itself never touches sockets, timers, threads or crypto directly.
 */

export type TimerHandle = { readonly timer: unknown }

export interface Clock {
  now: () => number
  setTimeout: (callback: () => void, milliseconds: number) => TimerHandle
  clearTimeout: (handle: TimerHandle | null | undefined) => void
}

export interface MachineByteConnection {
  write: (bytes: Uint8Array) => void
  destroy: () => void
}

export type TcpConnection = MachineByteConnection
export interface ByteStreamEvents {
  open: () => void
  data: (bytes: Uint8Array) => void
  closed: (error: string | null) => void
}
export interface SerialConnector {
  list: () => Promise<SerialDevice[]>
  connect: (
    target: SerialTarget,
    events: ByteStreamEvents
  ) => MachineByteConnection
}
export interface TcpConnector {
  connect: (
    host: string,
    port: number,
    events: {
      open: () => void
      data: (bytes: Uint8Array) => void
      /** Called once, after an error, a remote end or a local destroy. */
      closed: (error: string | null) => void
    }
  ) => TcpConnection
}

export interface DatagramListener {
  /** Listens passively; returns a function that stops listening. */
  listen: (
    port: number,
    events: {
      ready: () => void
      message: (data: Uint8Array, sender: string) => void
      error: (message: string) => void
    }
  ) => () => void
}

export interface CameraConnection {
  send: (text: string) => void
  close: () => void
}

export interface CameraConnector {
  open: (
    url: string,
    events: {
      open: () => void
      binary: (data: Uint8Array) => void
      closed: () => void
    }
  ) => CameraConnection
}

/** Where the core records what it cannot tell the user: the host's log. */
export interface MachineLog {
  warn: (message: string, detail?: unknown) => void
}

/**
 * Prepares programs away from the core's own loop, which polls the machine and carries Stop: a
 * long program takes the firmware's dialect most of a second.
 */
export interface ProgramPreparer {
  /** The firmware's result for `source`; rejects only when preparing itself failed. */
  prepare: (firmware: string, source: string) => Promise<PrepareResult>
}

export interface MachineJournal {
  begin: (
    request: RunRequest,
    program: PreparedProgram,
    snapshot: MachineSnapshot
  ) => void
  observe: (snapshot: MachineSnapshot) => void
  frame: (jpeg: Uint8Array, at: number) => void
}
/**
 * Devices that relay to a machine (bridges, such as a FillaPanel) and the user's choice, per
 * machine, of connecting through one.
 */
export interface BridgeRoutes {
  /**
   * What the bridge at this address says now, or null when it does not answer: the machine it
   * relays to (null when none, or not the one it is paired with), and whether that machine is
   * idle by the bridge's own gate.
   */
  bridgeStatus: (
    host: string
  ) => Promise<{ machine: string | null; idle: boolean } | null>
  /** Whether to connect to the machine through its bridge when one is available. */
  preferBridge: (machine: string) => boolean
  setPreferBridge: (machine: string, prefer: boolean) => Promise<void>
}

export type MachinePorts = {
  readonly journal?: MachineJournal
  readonly clock: Clock
  readonly tcp: TcpConnector
  readonly serial?: SerialConnector
  readonly udp: DatagramListener
  readonly camera: CameraConnector
  readonly md5: (bytes: Uint8Array) => string
  /** Without one, the core prepares programs on its own loop. */
  readonly programs?: ProgramPreparer
  /** Without one, the core logs nothing. */
  readonly log?: MachineLog
  /** Without one, a connection keeps the route it was given. */
  readonly bridges?: BridgeRoutes
}
