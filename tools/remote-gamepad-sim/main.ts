/**
 * Development-only remote gamepad panel: `npm run sim:remote-gamepad -- [options]`.
 * It speaks the remote gamepad protocol (docs/remote-gamepad.md) as a FillaPanel does, with a
 * scripted pad, so the Jog card's remote pad can be tried against the Z1 simulator. It only
 * sends to the address given, by default this computer. Never point it at real hardware.
 */
import { createSocket } from "node:dgram"
import { parseArgs } from "node:util"
import {
  REMOTE_GAMEPAD_DEFAULT_PORT,
  REMOTE_GAMEPAD_PERIOD_MS,
  REMOTE_GAMEPAD_PROTOCOL,
  RemoteGamepadKeySchema,
  SpinnvillMessageSchema,
} from "../../src/platform/contract/remote-gamepad-wire.ts"
import type { RemotePad } from "../../src/platform/contract/remote-gamepad-wire.ts"
import {
  newPairingKey,
  nonce,
  open,
  seal,
} from "../../electron/main/remote-gamepad/frame.ts"

const SCRIPTS = [
  "idle",
  "step",
  "direct",
  "drop",
  "stop",
  "unplug",
  "replay",
  "forged",
] as const
type Script = (typeof SCRIPTS)[number]

const { values } = parseArgs({
  options: {
    host: { type: "string", default: "127.0.0.1" },
    port: { type: "string", default: String(REMOTE_GAMEPAD_DEFAULT_PORT) },
    panel: { type: "string", default: "sim-panel" },
    key: { type: "string" },
    script: { type: "string", default: "idle" },
    "new-key": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
})

if (values.help) {
  console.log(`Remote gamepad panel simulator options:
  --host <IPv4>       where Spinnvill listens (default 127.0.0.1)
  --port <n>          its UDP port (default ${REMOTE_GAMEPAD_DEFAULT_PORT})
  --panel <id>        the panel ID to pair in Settings › Remote gamepad (default sim-panel)
  --key <hex>         the pairing key entered there (32 hex characters)
  --new-key           print a new pairing key and exit
  --script <name>     what the pad does, repeating:
      idle    sticks centred, nothing pressed (arm the pad in the Jog card with this)
      step    LB held with one stick push per axis and direction, back to centre between
      direct  LB held and the left stick half right for 3 s, then released
      drop    LB held and the stick pushed, then the panel goes silent for 2 s (fail-safe)
      stop    B pressed for 200 ms every 4 s
      unplug  the pad disconnects from the panel for 1 s every 4 s
      replay  sends one old state again (Spinnvill refuses it)
      forged  sends states sealed with another key (Spinnvill refuses them)`)
  process.exit(0)
}

if (values["new-key"]) {
  console.log(newPairingKey())
  process.exit(0)
}

const script = SCRIPTS.find((name) => name === values.script)
if (!script) {
  console.error(`Unknown script ${values.script}; see --help.`)
  process.exit(2)
}
const parsedKey = RemoteGamepadKeySchema.safeParse(values.key ?? "")
if (!parsedKey.success) {
  console.error(
    "Give the pairing key: --key <32 hex characters> (--new-key makes one)."
  )
  process.exit(2)
}
const key = Buffer.from(parsedKey.data, "hex")
const forgedKey = Buffer.from(newPairingKey(), "hex")
const host = values.host
const port = Number(values.port)
const panel = values.panel

const LB = 1 << 4
const B = 1 << 1
const pad = (
  axes: RemotePad["axes"] = [0, 0, 0, 0],
  buttons = 0,
  connected = true
): RemotePad => ({
  connected,
  name: "Simulated Xbox pad",
  battery: 87,
  axes,
  buttons,
})

/** What the pad does at a time into the script; null while the panel is silent. */
function padAt(name: Script, ms: number): RemotePad | null {
  switch (name) {
    case "step": {
      const pushes: RemotePad["axes"][] = [
        [1, 0, 0, 0],
        [0, -1, 0, 0],
        [0, 0, 0, -1],
        [-1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 0, 1],
      ]
      const cycle = Math.floor(ms / 2000) % pushes.length
      const phase = ms % 2000
      if (phase < 1000) return pad()
      if (phase < 1300) return pad(pushes[cycle], LB)
      return pad([0, 0, 0, 0], LB)
    }
    case "direct": {
      const phase = ms % 5000
      if (phase < 1000) return pad()
      if (phase < 4000) return pad([0.6, 0, 0, 0], LB)
      return pad()
    }
    case "drop": {
      const phase = ms % 6000
      if (phase < 1500) return pad()
      if (phase < 2500) return pad([0.6, 0, 0, 0], LB)
      if (phase < 4500) return null
      return pad()
    }
    case "stop":
      return pad([0, 0, 0, 0], ms % 4000 >= 3800 ? B : 0)
    case "unplug":
      return ms % 4000 >= 3000 ? pad([0, 0, 0, 0], 0, false) : pad()
    case "idle":
    case "replay":
    case "forged":
      return pad()
  }
}

const socket = createSocket("udp4")
const boot = nonce()
let session: string | null = null
let seq = 0
let armed: boolean | null = null
let lastAckAt = 0
let silent = false
let captured: Buffer | null = null
const started = Date.now()
const clock = () => Date.now() - started

function sendHello() {
  socket.send(
    seal(key, {
      v: REMOTE_GAMEPAD_PROTOCOL,
      type: "hello",
      panel,
      boot,
      t: clock(),
    }),
    port,
    host
  )
}

socket.on("message", (data) => {
  const message = SpinnvillMessageSchema.safeParse(open(key, data))
  if (!message.success) {
    console.log("Ignored a reply that is not sealed with the key or not valid")
    return
  }
  const reply = message.data
  if (
    reply.type === "welcome" &&
    reply.boot === boot &&
    reply.session !== session
  ) {
    session = reply.session
    seq = 0
    console.log(
      `Session ${session}: sending every ${reply.periodMs} ms, stale after ${reply.staleMs} ms`
    )
  } else if (reply.type === "rehello") {
    console.log("Spinnvill asks for a new session")
    session = null
  } else if (reply.type === "ack" && reply.session === session) {
    lastAckAt = Date.now()
    if (reply.armed !== armed) {
      armed = reply.armed
      console.log(
        armed ? "Spinnvill armed this pad" : "Spinnvill: pad not armed"
      )
    }
  }
})

setInterval(() => {
  if (!session) {
    sendHello()
    return
  }
  if (Date.now() - lastAckAt > 1000 && lastAckAt !== 0) {
    console.log("No acknowledgement for 1 s; saying hello again")
    session = null
    lastAckAt = 0
    return
  }
  const ms = clock()
  const state = padAt(script, ms)
  if (state === null) {
    if (!silent)
      console.log("Silent (no states): Spinnvill must release the pad")
    silent = true
    return
  }
  if (silent) console.log("Sending again")
  silent = false
  const body = {
    v: REMOTE_GAMEPAD_PROTOCOL,
    type: "state",
    panel,
    boot,
    session,
    seq: ++seq,
    t: ms,
    pad: state,
    link: { wifiRssi: null, padRssi: -60 },
  }
  if (script === "forged") {
    socket.send(seal(forgedKey, body), port, host)
    return
  }
  const datagram = seal(key, body)
  socket.send(datagram, port, host)
  if (script === "replay") {
    if (seq === 10) captured = datagram
    if (captured && seq % 100 === 0) {
      console.log("Replaying state 10")
      socket.send(captured, port, host)
    }
  }
}, REMOTE_GAMEPAD_PERIOD_MS)

console.log(
  `Panel ${panel} sending its ${script} pad to ${host}:${port}; Ctrl-C ends`
)
process.on("SIGINT", () => {
  if (session)
    socket.send(
      seal(key, {
        v: REMOTE_GAMEPAD_PROTOCOL,
        type: "bye",
        panel,
        boot,
        session,
        seq: ++seq,
        t: clock(),
      }),
      port,
      host,
      () => process.exit(0)
    )
  else process.exit(0)
})
