# FillaPanel

A FillaPanel is a panel mounted on the machine that bridges it onto wired Ethernet: it serves the Makera protocol on TCP 2222 as a Z1 does and relays to the Z1 over USB (or the Z1's Wi-Fi), so Spinnvill connects to it as to a machine. It can also hold a Bluetooth gamepad that drives the Jog card ([remote gamepad](remote-gamepad.md)). Spinnvill talks to the panel's own HTTP API for its information and settings; nothing in this page sends anything to the machine.

## Finding it

A panel announces itself on UDP 3333 as the Z1 does, exactly `Name,IP,2222,busy,State`, where Name is the name of the Z1 it is attached to with `_panel` appended (`Makera_Z1P_014433_panel,192.168.162.52,2222,0,Idle`); until it knows the Z1's name its own hostname stands in (`fillapanel-a1b2c3_panel`). The Makera firmware adapter reads that as a route to the machine `Makera_Z1P_014433` through a FillaPanel (`NetworkDevice.bridge`), so the panel and the Z1's own announcement are one machine with two routes. **Connect device** lists the machine once, with a button per route: **via FillaPanel** and **Wi-Fi** (the Z1's own address). Either way the machine keeps its name, so its profile, anchors and height maps are the same.

The connection remembers the route (`ConnectedDevice.bridge`): the Device tab, the Prepare sidebar and Connect device show "via FillaPanel · 192.168.162.52:2222" while the connection goes through the panel. Connect to one route at a time: the Z1 may not arbitrate two clients.

### Choosing the route

When Spinnvill connects on its own (at launch, to the machine it last connected to, and after a connection drops), it prefers the panel. The machine process (`MachineController.chooseRoute`, with `electron/machine/bridge-routes.ts`) listens for announcements, and when one for the same machine name comes from a panel it reads the panel's `GET /info` (no token): when `machine.attached` is true, `machine.name` is that machine and `machine.pair` is not `mismatch`, it connects **via FillaPanel**; otherwise over the machine's own Wi-Fi address.

The route changes only while nothing works, and only on a reconnection: never while this app's job is active (running, paused or waiting at a tool change), and never unless the machine last reported Idle (or was not connected), no announcement for it says another state, and the panel's `idle` gate says idle. Otherwise the connection stays on the route it had and changes, if it should, at the next idle reconnection. Reading the panel and the announcements sends nothing to the machine.

If the panel does not answer, its route fails to connect, or it drops while idle, Spinnvill connects over the machine's own Wi-Fi and the Device tab and the FillaPanel card show **Panel not answering — connected over Wi-Fi**; a panel attached to another machine shows **Panel is not attached to <name> — connected over Wi-Fi**. The next automatic connection tries the panel again.

**Connect through the FillaPanel when available** (on the FillaPanel card, per machine name, on by default, kept in `bridge-routes.json` in the app's data folder) turns this off: Spinnvill's own connections then go to the machine's Wi-Fi address. A route chosen in **Connect device** wins for that session: reconnections keep it until you disconnect or connect again. A Reset's reconnection always keeps its route.

## FillaPanel card

The Device tab shows a **FillaPanel** card while the connected machine has a panel: the one the connection goes through, or one announcing itself for the same machine while the connection goes to the machine's own address. It reads the panel every 3 seconds and shows:

- its ID, firmware version, uptime and the route the connection takes, and beside its version a small drawing of its LED ring, animated as the ring is;
- the machine attached to it, its model, its link (USB or the network) and its own Wi-Fi address; a warning when the panel is attached to a machine other than the one it is paired with, or other than the one Spinnvill is connected to, or to none;
- its Ethernet and Wi-Fi addresses and Wi-Fi signal;
- its gamepad: paired pad, connected or not, battery, and whether it drives this Spinnvill, sends elsewhere, or is not linked;
- a firmware update or restart in progress.

A panel's admin token is optional, as the Z1 asks nothing of anyone on its network. A panel without one (`adminConfigured: false`) takes every change without a token, and the card sends none. A panel with one takes changes only with it: the card asks for it once, checks it against the panel, then keeps it encrypted per panel ID (`fillapanel-tokens` in the app's data folder) and never logs or shows it. **Screen** and **Log** never need it. Every change is a button the user presses:

- **Wi-Fi…** sets the panel's own Wi-Fi network (never the machine's);
- **Restart panel**, after a confirmation; a connection through the panel ends, the machine is not touched;
- **Update firmware…** sends a chosen `.bin` image (an ESP32 application image, at most 4 MB, the panel's update slot); like Wi-Fi… and Restart panel it is disabled, with the panel's reason, while `/info` says the machine is not idle, and the panel refuses it then too;
- **Pair gamepad** opens the panel's Bluetooth pairing; **Forget gamepad** forgets its pad;
- **Link to this Spinnvill** pairs the panel's remote gamepad with this Spinnvill ([remote gamepad](remote-gamepad.md#settings-and-pairing)); it needs Settings › Remote gamepad on and listening on the local network;
- **Forget token**, for a panel with one.

Two views need nothing and change nothing:

- **Screen** shows what the panel's display shows, scaled to fit, inside a drawing of its LED ring animated as the panel animates it (still where the system asks for reduced motion; LED 0 is drawn at the top, going clockwise, as its place on the real ring is not yet confirmed). It reads the screen again about every 2 seconds while open, one read at a time, and the ring's pattern with it; **Refresh** reads it now and **Save PNG…** saves it.
- **Log** shows the panel's recent log, read about once a second while open. It follows the end until scrolled up, marks text the panel overwrote before it was read ("[… N bytes overwritten …]") and a panel restart, keeps the last 512 KB, and offers **Copy** and **Save…**.

The panel decides. Wi-Fi, restart and firmware update wait for its idle gate, and the card shows the panel's reason while it is not idle; any refusal the panel answers is shown as it says it. The main process makes these requests (`electron/main/fillapanel`): plain HTTP on port 80 to a private, link-local or loopback IPv4 address, no redirects, a time limit, a bounded answer read with Zod; a device that does not answer as a FillaPanel of API version 1 gets no request but `/info`.

## Panel API, version 1

What Spinnvill relies on, as the panel firmware builds it (its own reference, with the panel's extensions, is FILLA-PANEL.md §12 in the Filla IQ repository; change both together). Plain HTTP on port 80, paths under `http://<panel>/api/v1`, JSON answers unless said otherwise. The admin token (16–64 printable ASCII characters without spaces, set on the panel) is optional: with none set every call is accepted without `Authorization`, and `/info` says `adminConfigured: false`; with one set, calls that change anything need `Authorization: Bearer <admin token>`, and a wrong one is refused after 500 ms. Spinnvill ignores fields it does not know, so a later panel can add some.

A refusal is any non-2xx status with:

```json
{
  "error": "busy",
  "reason": "The machine is running a job.",
  "detail": "machine_running"
}
```

`error` is one of `unauthorized` (401), `busy` (409: the idle gate, an update or restart in progress, or no machine), `invalid` (400/411), `unsupported` (404/405/501), `failed` (500). `detail` is a stable finer code (`machine_running`, `bad_size`, `gamepad_unsupported`…), which Spinnvill reads but does not show. `reason` is shown to the user as written (at most 200 characters). A success may carry `{ "message": "…" }` (at most 300 characters), also shown.

### `GET /log` — never a token

The panel's recent log (64 KB by default) as plain text, the lines its serial console prints. `?since=N` returns only text after byte offset N. Headers: `X-Log-Next`, the N for the next call, and `X-Log-First`, the oldest offset still held; `since` below `X-Log-First` means text was overwritten. Spinnvill reads at most 512 KB per answer.

### `GET /screen` — never a token

What the display shows now: a 24-bit BMP (`image/bmp`, 800 × 480 landscape as a person facing the panel sees it, about 1.15 MB), with `X-Screen-Seq` counting captures. Rendering it takes the panel's display lock for tens of milliseconds, so Spinnvill reads it no faster than every 2 seconds, one read at a time, and refuses an answer that is not a BMP or is over 2 MB.

### `GET /info` — no token

```json
{
  "product": "FillaPanel",
  "api": 1,
  "id": "fillapanel-z1p-014433",
  "version": "0.3.0",
  "uptimeS": 5321,
  "machine": {
    "adapter": "makera-z1",
    "attached": true,
    "name": "Makera_Z1P_014433",
    "model": "Z1 Pro",
    "wifiIp": "192.168.86.22",
    "link": "usb",
    "pair": "ok",
    "pairedName": "Makera_Z1P_014433"
  },
  "network": {
    "ethernet": { "up": true, "ip": "192.168.162.52" },
    "wifi": {
      "configured": true,
      "up": false,
      "ssid": "Shop",
      "ip": null,
      "rssi": null
    }
  },
  "system": { "state": "normal", "progress": -1, "message": "" },
  "idle": { "ok": true, "reason": null },
  "adminConfigured": true,
  "halo": {
    "pattern": "breathe",
    "color": "#33aaff",
    "color2": "#ff8800",
    "brightness": 50,
    "leds": 24
  },
  "gamepad": {
    "supported": true,
    "checked": true,
    "pairing": false,
    "paired": {
      "name": "Xbox Wireless Controller",
      "address": "a4:c1:38:00:00:01"
    },
    "connected": true,
    "battery": 80,
    "rssi": -61,
    "spinnvill": {
      "host": "192.168.162.10",
      "port": 7731,
      "linked": true,
      "armed": false
    }
  }
}
```

| Field                            | Rule                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                             | the panel's hostname, its ID for the remote gamepad: 1–63 of `a-z`, `0-9`, `-`                                                                          |
| `version`                        | up to 40 characters                                                                                                                                     |
| `machine.name`, `pairedName`     | up to 128 characters, `""` when unknown or none                                                                                                         |
| `machine.model`                  | up to 32 characters, `""` when unknown                                                                                                                  |
| `machine.wifiIp`, `network.*.ip` | a private, link-local or loopback IPv4, or `null`                                                                                                       |
| `machine.link`                   | `usb` or `tcp`                                                                                                                                          |
| `machine.pair`                   | `none`, `ok`, `new` or `mismatch` (`PM_PAIR_*`)                                                                                                         |
| `network.wifi.ssid`              | up to 32 characters, `""` when not set; never the password                                                                                              |
| `rssi`                           | dBm, −127…0, or `null`                                                                                                                                  |
| `system.state`                   | `normal`, `updating`, `update-pending`, `restarting`; `progress` 0–100 or −1                                                                            |
| `idle`                           | whether the panel will restart or change its network now, and if not why                                                                                |
| `gamepad.paired`                 | the pad paired over Bluetooth, or `null`; `name` up to 64, `address` up to 32 characters                                                                |
| `gamepad.spinnvill`              | where the panel sends its pad ([remote gamepad](remote-gamepad.md)), whether a session is open and whether the last ack said armed; `null` when not set |

`halo` is what the LED ring shows now, so a client can draw it alike, as the panel renders it on a 25 ms tick: `off` dark; `solid` every LED `color`; `breathe` the ring in `color` at level 0.15 + 0.85 · ½(1 − cos(2πt / 2.5 s)); `chase` a comet in `color` whose head moves one LED per 50 ms (1.2 s a lap) with a 6-LED tail weighted (6 − d) / 6; `blink` `color` 250 ms on, 250 ms off; `split` LEDs 0–11 `color` (the bit to load), 12–23 `color2` (the bit coming out). `brightness` scales it (0–100). Where LED 0 sits on the ring is not confirmed yet.

The pairing key is never in `/info`; nor is any secret. The panel adds fields of its own (`panel`, `bridge`, `fillaiq`, `machine.firmware`…), which Spinnvill ignores.

### `GET /auth` — token

200 when the token is the panel's, 401 otherwise. Spinnvill checks a token with it before keeping it.

### `POST /wifi` — token, idle gate

```json
{ "ssid": "Shop", "password": "correct horse" }
```

`ssid` 0–32 characters (`""` forgets the network); `password` 8–63 characters, or `""` for an open network or to keep the stored password of the same SSID. 200, or 409 while not idle.

### `POST /reboot` — token, idle gate

202 when the panel restarts, or 409 while not idle or updating.

### `POST /ota` — token

Body: the firmware image (`Content-Type: application/octet-stream`, `Content-Length` required, at most 4 MB: larger is 400 `bad_size`). 200 `{message, restart, waitingFor}` once it is stored and verified; the panel restarts into it when idle (`system.state` `update-pending`). 409 while another update runs, and while the machine is not idle: writing flash stalls the panel's relay, which a file streaming through it must not see.

### `POST /gamepad/pair` — token

Firmware without Bluetooth reports `gamepad.supported: false`, and this and `DELETE /gamepad` answer 501 `unsupported`; the card then offers neither and shows the panel's `detail`. The panel only wakes its Bluetooth radio (the ws43's C6) to pair or to reach a bonded pad, so until then it reports `supported: true` with `checked: false` ("not ruled out"); the card says "Bluetooth not checked yet — pair a gamepad to test it" and offers Pair gamepad, whose outcome settles it.

Opens Bluetooth pairing for a gamepad (about 60 s); `gamepad.pairing` is `true` meanwhile. A newly paired pad replaces the old one.

### `DELETE /gamepad` — token

Forgets the paired pad and disconnects it.

### `PUT /gamepad/spinnvill` — token

```json
{
  "host": "192.168.162.10",
  "port": 7731,
  "key": "00112233445566778899aabbccddeeff"
}
```

Where to send the pad, and the pairing key (32 hex characters) to seal the [remote gamepad protocol](remote-gamepad.md#wire-protocol-version-1) with. The panel keeps the key secret (never in `/info` or logs) and starts a session at once. `DELETE /gamepad/spinnvill` stops sending and forgets it.

### `PUT /job` — token

```json
{
  "title": "monitor-v1-board · Plate 1",
  "tools": [
    {
      "number": 4,
      "name": "Corn bit Ø0.6 × 3 mm",
      "kind": "flat end mill",
      "diameter": 0.6,
      "fluteLength": 3,
      "shankDiameter": 3.175
    }
  ]
}
```

What the job is called and what its tool numbers are, as the panel shows them: the machine only reports a number, so the panel's screens would otherwise say "T4". Each **Run** sends it, when the connection goes through a panel or a panel announces itself for the same machine: the title is the project's file name and the plate's label, and the tools are the plate's numbered tools from the tool library (name, kind, diameter, and where the library has them flute length, shank diameter, the point's included angle, tip diameter, flute count and coating, in millimeters and degrees). The panel names the bit in the spindle and draws it from these sizes. The run never waits for it, and a panel that cannot be reached only keeps showing numbers. `tools` replaces what the panel knew; `DELETE /job` forgets it.

### Panel extensions

The panel also serves `GET /wifi` (the `network.wifi` object), `POST /machine/pair` (`{"action": "accept" | "forget"}`, or `{"name", "wifiIp"}` to set the attached machine by hand) and `POST /hostname` (`{"hostname": "shop-z1"}`, or `null` to derive it again). Spinnvill does not use them yet.
