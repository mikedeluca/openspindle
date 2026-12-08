# FillaPanel

A FillaPanel is a panel mounted on the machine that bridges it onto wired Ethernet: it serves the Makera protocol on TCP 2222 as a Z1 does and relays to the Z1 over USB (or the Z1's Wi-Fi), so Spinnvill connects to it as to a machine. It can also hold a Bluetooth gamepad that drives the Jog card ([remote gamepad](remote-gamepad.md)). Spinnvill talks to the panel's own HTTP API for its information and settings; nothing in this page sends anything to the machine.

## Finding it

A panel announces itself on UDP 3333 as the Z1 does, named after the Z1 it is attached to with `_panel` appended (`Makera_Z1P_014433_panel,192.168.162.52,2222,0`). The Makera firmware adapter reads that as a route to the machine `Makera_Z1P_014433` through a FillaPanel (`NetworkDevice.bridge`), so the panel and the Z1's own announcement are one machine with two routes. **Connect device** lists the machine once, with a button per route: **via FillaPanel** and **Wi-Fi** (the Z1's own address). Either way the machine keeps its name, so its profile, anchors and height maps are the same.

The connection remembers the route (`ConnectedDevice.bridge`): the Device tab, the Prepare sidebar and Connect device show "via FillaPanel · 192.168.162.52:2222" while the connection goes through the panel. Reconnecting after a lost connection or a Reset keeps the route. Connect to one route at a time: the Z1 may not arbitrate two clients.

## FillaPanel card

The Device tab shows a **FillaPanel** card while the connected machine has a panel: the one the connection goes through, or one announcing itself for the same machine while the connection goes to the machine's own address. It reads the panel every 3 seconds and shows:

- its ID, firmware version, uptime and the route the connection takes;
- the machine attached to it, its model, its link (USB or the network) and its own Wi-Fi address; a warning when the panel is attached to a machine other than the one it is paired with, or other than the one Spinnvill is connected to, or to none;
- its Ethernet and Wi-Fi addresses and Wi-Fi signal;
- its gamepad: paired pad, connected or not, battery, and whether it drives this Spinnvill, sends elsewhere, or is not linked;
- a firmware update or restart in progress.

Changes need the panel's admin token, entered once on the card; Spinnvill checks it against the panel, then keeps it encrypted per panel ID (`fillapanel-tokens` in the app's data folder) and never logs or shows it. Every change is a button the user presses:

- **Wi-Fi…** sets the panel's own Wi-Fi network (never the machine's);
- **Restart panel**, after a confirmation; a connection through the panel ends, the machine is not touched;
- **Update firmware…** sends a chosen `.bin` image (an ESP32 application image, at most 8 MB);
- **Pair gamepad** opens the panel's Bluetooth pairing; **Forget gamepad** forgets its pad;
- **Link to this Spinnvill** pairs the panel's remote gamepad with this Spinnvill ([remote gamepad](remote-gamepad.md#settings-and-pairing)); it needs Settings › Remote gamepad on and listening on the local network;
- **Forget token**.

The panel decides. Wi-Fi and restart wait for its idle gate, and the card shows the panel's reason while it is not idle; any refusal the panel answers is shown as it says it. The main process makes these requests (`electron/main/fillapanel`): plain HTTP on port 80 to a private, link-local or loopback IPv4 address, no redirects, a time limit, a bounded answer read with Zod; a device that does not answer as a FillaPanel of API version 1 gets no request but `/info`.

## Panel API, version 1 (proposed)

What Spinnvill relies on; the panel firmware is to implement it. Paths are under `http://<panel>/api/v1`. Requests that change anything carry `Authorization: Bearer <admin token>` (16–64 printable ASCII characters, set on the panel); without a token configured the panel refuses them all. Answers are JSON. Spinnvill ignores fields it does not know, so a later panel can add some.

A refusal is any non-2xx status with:

```json
{ "error": "busy", "reason": "The machine is running a job." }
```

`error` is one of `unauthorized` (401), `busy` (409, the idle gate or an update in progress), `invalid` (400), `unsupported` (404/501), `failed` (500). `reason` is shown to the user as written (at most 200 characters). A success may carry `{ "message": "…" }` (at most 300 characters), also shown.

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
    "wifi": { "configured": true, "up": false, "ssid": "Shop", "ip": null, "rssi": null }
  },
  "system": { "state": "normal", "progress": -1, "message": "" },
  "idle": { "ok": true, "reason": null },
  "adminConfigured": true,
  "gamepad": {
    "supported": true,
    "pairing": false,
    "paired": { "name": "Xbox Wireless Controller", "address": "a4:c1:38:00:00:01" },
    "connected": true,
    "battery": 80,
    "rssi": -61,
    "spinnvill": { "host": "192.168.162.10", "port": 7731, "linked": true, "armed": false }
  }
}
```

| Field | Rule |
| --- | --- |
| `id` | the panel's hostname, its ID for the remote gamepad: 1–63 of `a-z`, `0-9`, `-` |
| `version` | up to 40 characters |
| `machine.name`, `pairedName` | up to 128 characters, `""` when unknown or none |
| `machine.model` | up to 32 characters, `""` when unknown |
| `machine.wifiIp`, `network.*.ip` | a private, link-local or loopback IPv4, or `null` |
| `machine.link` | `usb` or `tcp` |
| `machine.pair` | `none`, `ok`, `new` or `mismatch` (`PM_PAIR_*`) |
| `network.wifi.ssid` | up to 32 characters, `""` when not set; never the password |
| `rssi` | dBm, −127…0, or `null` |
| `system.state` | `normal`, `updating`, `update-pending`, `restarting`; `progress` 0–100 or −1 |
| `idle` | whether the panel will restart or change its network now, and if not why |
| `gamepad.paired` | the pad paired over Bluetooth, or `null`; `name` up to 64, `address` up to 32 characters |
| `gamepad.spinnvill` | where the panel sends its pad ([remote gamepad](remote-gamepad.md)), whether a session is open and whether the last ack said armed; `null` when not set |

The pairing key is never in `/info`.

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

Body: the firmware image (`Content-Type: application/octet-stream`, at most 8 MB). 200 once it is stored and verified; the panel restarts into it when idle (`system.state` `update-pending`). 409 while another update runs.

### `POST /gamepad/pair` — token

Opens Bluetooth pairing for a gamepad (about 60 s); `gamepad.pairing` is `true` meanwhile. A newly paired pad replaces the old one.

### `DELETE /gamepad` — token

Forgets the paired pad and disconnects it.

### `PUT /gamepad/spinnvill` — token

```json
{ "host": "192.168.162.10", "port": 7731, "key": "c1d3b2fc038753a0374fbfd8adcfa12d" }
```

Where to send the pad, and the pairing key (32 hex characters) to seal the [remote gamepad protocol](remote-gamepad.md#wire-protocol-version-1) with. The panel keeps the key secret (never in `/info` or logs) and starts a session at once. `DELETE /gamepad/spinnvill` stops sending and forgets it.
