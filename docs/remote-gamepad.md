# Remote gamepad

A gamepad paired to a panel mounted on the machine (a [FillaPanel](fillapanel.md)) can drive the Jog card's [gamepad controls](gamepad-prototype.md) over the network. The remote pad is one more gamepad source: Spinnvill reads it exactly as it reads a pad plugged into the computer, and every gamepad rule applies unchanged: explicit arming in the Jog card with centred sticks and released buttons, Step and Direct modes, LB held for every move, one step per excursion from centre, B halts and disarms, X for the spindle, RB and L3 shortcuts, rearming after focus loss, controller or mode changes, and the machine's own availability and admission for every action. There is no other motion path.

The pad cannot arm itself: arming stays a click in the Jog card, as for a local pad. The Spinnvill window must have focus, as for a local pad; losing it disarms.

## Settings and pairing

**Settings › Remote gamepad** is off until turned on. **Listen on** is *This computer only* (127.0.0.1) by default; a panel on the network needs *Local network*, which listens on every local address. **UDP port** is 7731 unless changed. The page shows where it listens, or why it cannot.

Spinnvill accepts one panel at a time, by its panel ID, and only datagrams sealed with that panel's pairing key. Pair it either way:

- **Link to this Spinnvill** on the Device tab's [FillaPanel card](fillapanel.md): Spinnvill makes a new key and sends it, with the address and port to send to, through the panel's API; once the panel accepts it, Spinnvill pairs with that panel ID.
- **Panel ID** and **Pairing key** in Settings: the ID and the key the panel shows.

The key is kept encrypted with the system's key store (`remote-gamepad-pairing` in the app's data folder) and never leaves the main process; without encryption the pairing lasts until Spinnvill quits. **Forget** ends the pairing.

## Jog card

The Controller list shows the remote pad as "<pad name> on <panel ID>" beside local pads; choosing it is the same as choosing a local pad. While the remote gamepad is on and paired, the Gamepad section shows the panel, the pad's name and battery, whether states arrive (rate and loss) or when one last did, and the panel's Wi-Fi signal.

## Where it runs

The main process listens (`electron/main/remote-gamepad`): it checks each datagram's seal, reads it with the protocol's Zod schemas, holds the session and its sequence, and applies the timeouts below. It sends each accepted pad state to the page as the `remoteGamepad.input` event of the host contract; the page's gamepad poll (`useGamepadStepJog`) adds it to the browser's gamepads, read by the same `readController` into the same state machine. The page applies the same staleness limit by its own clock, so a stalled main process or page also reads as the pad gone. Machine commands go from the page to the machine process as for a local pad.

## Fail-safe

- The panel sends a state at least every 20 ms. When no state has been accepted for **150 ms** (the same bound as a local pad's delayed input and the machine process's direct-input expiry), the pad is gone: its sticks read as centred and its buttons as released, it leaves the controller list, and the Jog card disarms exactly as for a disconnected local pad (Direct motion stops; a physical step interrupted by disarming halts as described in [gamepad-prototype.md](gamepad-prototype.md)). It comes back only by arming again.
- A state that arrives more than 150 ms later than the quickest one of its session, measured against the panel's own clock, is refused as delayed.
- A state reporting the pad disconnected from the panel (`connected: false`), a `bye`, a new hello, a changed pairing or turning the listener off all release the pad the same way.
- Refused datagrams never move anything; they are counted (shown as link quality) and the first of each hundred is logged.

The panel's Bluetooth link must fail the same way: on losing the pad it must send `connected: false` at once, and its Bluetooth supervision timeout should be short (500 ms or less), since a held LB reported by a pad that silently went away would last until then.

## Wire protocol, version 1

UDP over IPv4. The panel sends to Spinnvill's address and port; Spinnvill answers to the address and port each datagram came from. Datagrams come only from private, link-local or loopback addresses and are at most 1024 bytes.

### Framing

```
datagram = tag body
tag      = 64 lowercase hex characters: HMAC-SHA256(key, body)
body     = one UTF-8 JSON object
key      = the 16-byte pairing key (written as 32 hex characters)
```

The receiver checks the tag over the body's exact bytes (constant-time compare) before parsing the JSON. Objects have exactly the fields listed; unknown fields are refused.

### Panel to Spinnvill

`hello` asks for a session. Send it at start, every 500 ms until a `welcome` arrives, on a `rehello`, and when no `ack` has arrived for 1 s. Each hello opens a new session.

```json
{ "v": 1, "type": "hello", "panel": "fillapanel-z1p-014433", "boot": "9f2c4b1a0d3e5f67", "t": 123456 }
```

`state` is the pad, every 20 ms and at once on a change (at most every 10 ms):

```json
{
  "v": 1, "type": "state", "panel": "fillapanel-z1p-014433",
  "boot": "9f2c4b1a0d3e5f67", "session": "3a1b9c2d4e5f6071",
  "seq": 42, "t": 124321,
  "pad": {
    "connected": true, "name": "Xbox Wireless Controller", "battery": 80,
    "axes": [0.0, 0.0, 0.0, 0.0],
    "buttons": 16
  },
  "link": { "wifiRssi": null, "padRssi": -61 }
}
```

`bye` ends the session (the panel stops sending, or its pad is released on purpose):

```json
{ "v": 1, "type": "bye", "panel": "fillapanel-z1p-014433", "boot": "9f2c4b1a0d3e5f67", "session": "3a1b9c2d4e5f6071", "seq": 43, "t": 124400 }
```

| Field | Rule |
| --- | --- |
| `v` | 1 |
| `panel` | the panel ID: 1–63 of `a-z`, `0-9`, `-`, starting with a letter or digit (the panel's hostname) |
| `boot` | 16 lowercase hex characters, random at each start of the panel's link |
| `session` | the `session` of the last `welcome` |
| `seq` | 1 for the first state of a session, then one more per state or bye; at most 2³²−1. A sequence not above the last accepted is refused |
| `t` | the panel's monotonic clock in ms when the pad was read; never decreases within a session |
| `pad.connected` | a pad is paired to the panel and connected now; `false` releases it |
| `pad.name` | up to 64 characters |
| `pad.battery` | 0–100, or `null` |
| `pad.axes` | Standard Gamepad API axes in −1…1: left stick x, left stick y, right stick x, right stick y; y is positive **down** |
| `pad.buttons` | bit *n* set while Standard Gamepad API button *n* is pressed, *n* = 0–16 (0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Menu, 10 L3, 11 R3, 12–15 D-pad up, down, left, right, 16 Home) |
| `link.wifiRssi`, `link.padRssi` | dBm (−127…0), or `null` |

The panel maps its controller onto the standard layout itself; Spinnvill takes every remote pad as standard-mapped.

### Spinnvill to panel

`welcome` answers a hello:

```json
{ "v": 1, "type": "welcome", "panel": "fillapanel-z1p-014433", "boot": "9f2c4b1a0d3e5f67", "session": "3a1b9c2d4e5f6071", "t": 1765200000000, "periodMs": 20, "staleMs": 150 }
```

Ignore a welcome whose `boot` is not the current one. Start the session's `seq` at 1.

`ack` follows accepted states at most every 200 ms, and at once when arming changes:

```json
{ "v": 1, "type": "ack", "panel": "fillapanel-z1p-014433", "session": "3a1b9c2d4e5f6071", "seq": 42, "armed": true, "t": 1765200000123 }
```

`armed` is whether the Jog card has this pad armed; the panel can show it. It is information only: the panel cannot arm.

`rehello` answers a state or bye for a session Spinnvill does not have (it restarted, or a newer hello replaced it), at most once a second: send a hello.

```json
{ "v": 1, "type": "rehello", "panel": "fillapanel-z1p-014433", "boot": "9f2c4b1a0d3e5f67", "t": 1765200000456 }
```

Spinnvill's `t` is its wall clock in ms. Every reply is sealed with the same key; the panel must check the tag and ignore anything else.

### Security

Only the paired panel's key opens a session, and a session takes states only from the address and port that opened it, in increasing sequence, so a captured datagram cannot be replayed into a later session. Someone on the network who can replay an old hello can end the current session (which releases the pad) but cannot move anything. The listener is off by default and on the loopback address until *Local network* is chosen.

## Trying it without a panel

`npm run sim:remote-gamepad -- --help` runs a panel simulator that speaks this protocol with a scripted pad:

```sh
npm run sim:remote-gamepad -- --new-key          # make a pairing key
# Settings › Remote gamepad: turn it on, pair panel "sim-panel" with that key
npm run sim:remote-gamepad -- --key <key> --script idle    # arm in the Jog card
npm run sim:remote-gamepad -- --key <key> --script step    # LB + one push per axis and direction
npm run sim:remote-gamepad -- --key <key> --script drop    # goes silent mid-move: the pad is released
```

The scripts `direct`, `stop`, `unplug`, `replay` and `forged` exercise Direct steering, B, a pad leaving the panel, a replayed state and a wrong key. Connect the app to a simulator (Settings › General › Z1 Simulator device, or `npm run sim:z1`) before arming.
