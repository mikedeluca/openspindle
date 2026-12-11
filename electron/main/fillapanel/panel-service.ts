import { createSocket } from "node:dgram"
import { readFile, stat } from "node:fs/promises"
import path from "node:path"
import { dialog } from "electron"
import type { BrowserWindow, OpenDialogOptions } from "electron"
import { RpcError } from "@spinnvill/rpc"
import { z } from "zod"
import {
  FILLAPANEL_HTTP_PORT,
  FILLAPANEL_MAX_IMAGE_BYTES,
  FILLAPANEL_MAX_LOG_BYTES,
  FILLAPANEL_MAX_SCREEN_BYTES,
  PanelErrorSchema,
  PanelInfoSchema,
  PanelTokenSchema,
} from "../../../src/platform/contract/fillapanel"
import type {
  PanelActionResult,
  PanelInfo,
  PanelJob,
  PanelLog,
  PanelScreen,
  PanelStatus,
  PanelWifi,
} from "../../../src/platform/contract/fillapanel"
import { RemotePanelIdSchema } from "../../../src/platform/contract/remote-gamepad-wire"
import { log } from "../diagnostics/log"
import { newPairingKey } from "../remote-gamepad/frame"
import type { RemoteGamepadService } from "../remote-gamepad/remote-gamepad-service"
import { secretFile } from "../services/secret-file"
import type { SecretFile } from "../services/secret-file"

const MAX_RESPONSE_BYTES = 64 * 1024
const READ_MS = 4000
const WRITE_MS = 8000
const IMAGE_MS = 180_000
/** An ESP32 application image starts with this byte. */
const ESP_IMAGE_MAGIC = 0xe9

const StoredTokensSchema = z.record(RemotePanelIdSchema, PanelTokenSchema)
const MessageSchema = z.object({ message: z.string().max(300) })

type Response = { readonly status: number; readonly body: unknown }
type Request = {
  readonly method?: "GET" | "POST" | "PUT" | "DELETE"
  readonly token?: string
  readonly json?: object
  readonly bytes?: Uint8Array<ArrayBuffer>
  readonly timeoutMs?: number
}

const refused = (message: string): PanelActionResult => ({
  ok: false,
  message,
})

function failure(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError")
    return "The panel did not answer in time."
  if (error instanceof Error)
    return `The panel could not be reached: ${error.message}`
  return "The panel could not be reached."
}

/** The body, or null once it is longer than `max` bytes (reading stops there). */
async function readCapped(
  response: globalThis.Response,
  max: number
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(response.headers.get("Content-Length") ?? "0")
  if (declared > max || !response.body) {
    await response.body?.cancel()
    return declared > max ? null : new Uint8Array(0)
  }
  const reader = response.body.getReader()
  const parts: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > max) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.byteLength
  }
  return bytes
}

/** A GET of something other than JSON: the status, the headers and the bounded body. */
async function fetchBytes(
  host: string,
  pathname: string,
  max: number,
  timeoutMs = READ_MS
) {
  const response = await fetch(
    `http://${host}:${FILLAPANEL_HTTP_PORT}/api/v1${pathname}`,
    { redirect: "error", signal: AbortSignal.timeout(timeoutMs) }
  )
  return {
    status: response.status,
    headers: response.headers,
    bytes: await readCapped(response, max),
  }
}

const OffsetSchema = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number)

/** HTTP to the panel's API only: no redirects, a time limit, a bounded answer. */
async function request(
  host: string,
  pathname: string,
  options: Request = {}
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" }
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  let body: BodyInit | undefined
  if (options.json) {
    headers["Content-Type"] = "application/json"
    body = JSON.stringify(options.json)
  } else if (options.bytes) {
    headers["Content-Type"] = "application/octet-stream"
    body = options.bytes
  }
  const response = await fetch(
    `http://${host}:${FILLAPANEL_HTTP_PORT}/api/v1${pathname}`,
    {
      method: options.method ?? "GET",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? READ_MS),
    }
  )
  const buffer = await readCapped(response, MAX_RESPONSE_BYTES)
  if (!buffer) return { status: response.status, body: null }
  const text = new TextDecoder().decode(buffer)
  try {
    return { status: response.status, body: JSON.parse(text) as unknown }
  } catch {
    return { status: response.status, body: null }
  }
}

/** The panel's answer to a change, in words. */
function resultOf(response: Response, done: string): PanelActionResult {
  if (response.status >= 200 && response.status < 300) {
    const said = MessageSchema.safeParse(response.body)
    return { ok: true, message: said.success ? said.data.message : done }
  }
  if (response.status === 401)
    return refused("The panel did not accept the admin token. Enter it again.")
  const error = PanelErrorSchema.safeParse(response.body)
  if (error.success) return refused(error.data.reason)
  return refused(`The panel refused the request (HTTP ${response.status}).`)
}

/** The address of this computer the panel reaches it at: the one its route leaves from. */
function localAddressFacing(host: string): Promise<string> {
  const socket = createSocket("udp4")
  return new Promise<string>((resolve, reject) => {
    socket.once("error", reject)
    socket.connect(9, host, () => resolve(socket.address().address))
  }).finally(() => socket.close())
}

/**
 * A FillaPanel's HTTP API (docs/fillapanel.md), from the main process: the page's content
 * security policy keeps it off the network. It talks only to the panel, never to the machine.
 * Each panel's admin token is kept encrypted (fillapanel-tokens) and is never logged or
 * returned; every change is the user's explicit request and the panel's own idle gate decides.
 */
export class FillaPanelService {
  private readonly secret: SecretFile
  private tokens: Record<string, string> | null = null

  constructor(
    userData: string,
    private readonly window: () => BrowserWindow | null,
    private readonly remoteGamepad: RemoteGamepadService
  ) {
    this.secret = secretFile(path.join(userData, "fillapanel-tokens"))
  }

  async status(host: string): Promise<PanelStatus> {
    const read = await this.info(host)
    const tokens = await this.loadTokens()
    if ("error" in read)
      return { host, info: null, error: read.error, hasToken: false }
    return {
      host,
      info: read.info,
      error: null,
      hasToken: Object.hasOwn(tokens, read.info.id),
    }
  }

  /** Checks the token against the panel, then keeps it for the panel's ID. */
  async setToken(host: string, token: string): Promise<PanelActionResult> {
    const read = await this.info(host)
    if ("error" in read) return refused(read.error)
    let response: Response
    try {
      response = await request(host, "/auth", { token })
    } catch (error) {
      return refused(failure(error))
    }
    const result = resultOf(response, "The panel accepted the admin token.")
    if (!result.ok) return result
    const tokens = { ...(await this.loadTokens()), [read.info.id]: token }
    this.tokens = tokens
    const kept = await this.secret.save(JSON.stringify(tokens))
    log.info(
      `FillaPanel ${read.info.id}: admin token ${kept ? "kept" : "kept for this session"}`
    )
    return {
      ok: true,
      message: kept
        ? result.message
        : `${result.message} It is kept until NuVoxel Machines quits: this computer cannot encrypt it.`,
    }
  }

  async forgetToken(host: string): Promise<PanelActionResult> {
    const read = await this.info(host)
    if ("error" in read) return refused(read.error)
    const tokens = { ...(await this.loadTokens()) }
    delete tokens[read.info.id]
    this.tokens = tokens
    await this.secret.save(JSON.stringify(tokens))
    log.info(`FillaPanel ${read.info.id}: admin token forgotten`)
    return { ok: true, message: "The admin token is forgotten." }
  }

  setWifi(host: string, wifi: PanelWifi): Promise<PanelActionResult> {
    return this.change(host, "Wi-Fi settings", true, (token) =>
      request(host, "/wifi", {
        method: "POST",
        token,
        json: wifi,
        timeoutMs: WRITE_MS,
      })
    )
  }

  reboot(host: string): Promise<PanelActionResult> {
    return this.change(host, "restart", true, (token) =>
      request(host, "/reboot", { method: "POST", token, timeoutMs: WRITE_MS })
    )
  }

  /** The job's title and tools, for the panel's screen; any state, a running job included. */
  describeJob(host: string, job: PanelJob): Promise<PanelActionResult> {
    return this.change(host, "the job's tools", false, (token) =>
      request(host, "/job", {
        method: "PUT",
        token,
        json: job,
        timeoutMs: WRITE_MS,
      })
    )
  }

  pairGamepad(host: string): Promise<PanelActionResult> {
    return this.change(host, "gamepad pairing", false, (token) =>
      request(host, "/gamepad/pair", {
        method: "POST",
        token,
        timeoutMs: WRITE_MS,
      })
    )
  }

  forgetGamepad(host: string): Promise<PanelActionResult> {
    return this.change(host, "forgetting the gamepad", false, (token) =>
      request(host, "/gamepad", {
        method: "DELETE",
        token,
        timeoutMs: WRITE_MS,
      })
    )
  }

  /**
   * Pairs this Spinnvill with the panel's remote gamepad: a new key goes to the panel with the
   * address it is to send to, and only once the panel accepts it does Spinnvill pair with it.
   */
  async linkGamepad(host: string): Promise<PanelActionResult> {
    const { enabled, network, port } = this.remoteGamepad.settings
    if (!enabled || network !== "lan")
      return refused(
        "Turn on Remote gamepad in Settings and have it listen on the local network first."
      )
    let address: string
    try {
      address = await localAddressFacing(host)
    } catch (error) {
      return refused(failure(error))
    }
    const key = newPairingKey()
    const linked: { panelId: string | null } = { panelId: null }
    const result = await this.change(
      host,
      "the remote gamepad link",
      false,
      (token, info) => {
        linked.panelId = info.id
        return request(host, "/gamepad/spinnvill", {
          method: "PUT",
          token,
          json: { host: address, port, key },
          timeoutMs: WRITE_MS,
        })
      }
    )
    if (!result.ok || !linked.panelId) return result
    await this.remoteGamepad.pair({ panelId: linked.panelId, key })
    return {
      ok: true,
      message: `The panel sends its gamepad to ${address}:${port}.`,
    }
  }

  async updateFirmware(host: string): Promise<PanelActionResult> {
    const window = this.window()
    const options: OpenDialogOptions = {
      title: "Choose the FillaPanel firmware image",
      properties: ["openFile"],
      filters: [{ name: "Firmware image", extensions: ["bin"] }],
    }
    const chosen = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    const file = chosen.filePaths.at(0)
    if (chosen.canceled || !file) return refused("No image was chosen.")
    const size = (await stat(file)).size
    if (size > FILLAPANEL_MAX_IMAGE_BYTES)
      return refused("The image is larger than a FillaPanel image can be.")
    const bytes = new Uint8Array(await readFile(file)).slice()
    if (bytes[0] !== ESP_IMAGE_MAGIC)
      return refused("The file is not an ESP32 firmware image.")
    // As the panel's /ota refuses (409) while its machine works, and as Wi-Fi and restart do.
    return this.change(host, "firmware update", true, (token) =>
      request(host, "/ota", {
        method: "POST",
        token,
        bytes,
        timeoutMs: IMAGE_MS,
      })
    )
  }

  /**
   * A change the user asked for: read the panel first (it is a FillaPanel, which one, and
   * whether it is idle where that matters), then send it with that panel's token.
   */
  private async change(
    host: string,
    what: string,
    idleOnly: boolean,
    send: (token: string | undefined, info: PanelInfo) => Promise<Response>
  ): Promise<PanelActionResult> {
    const read = await this.info(host)
    if ("error" in read) return refused(read.error)
    const { info } = read
    // A panel without an admin token is open, as the Z1 itself is: no token is sent.
    let token: string | undefined
    if (info.adminConfigured) {
      token = (await this.loadTokens())[info.id]
      if (!token) return refused("Enter the panel's admin token first.")
    }
    if (idleOnly && !info.idle.ok)
      return refused(info.idle.reason ?? "The panel is busy.")
    log.info(`FillaPanel ${info.id}: ${what} requested`)
    try {
      const result = resultOf(await send(token, info), "Done.")
      log.info(
        `FillaPanel ${info.id}: ${what} ${result.ok ? "accepted" : "refused"}`,
        {
          message: result.message,
        }
      )
      return result
    } catch (error) {
      log.warn(`FillaPanel ${info.id}: ${what} failed`, failure(error))
      return refused(failure(error))
    }
  }

  /** The panel's log after an offset; open on every panel. */
  async log(host: string, since: number): Promise<PanelLog> {
    let read: Awaited<ReturnType<typeof fetchBytes>>
    try {
      read = await fetchBytes(
        host,
        `/log?since=${since}`,
        FILLAPANEL_MAX_LOG_BYTES
      )
    } catch (error) {
      throw new RpcError("UNAVAILABLE", failure(error))
    }
    if (read.status !== 200)
      throw new RpcError(
        "UNAVAILABLE",
        `The panel answered HTTP ${read.status} for its log.`
      )
    if (!read.bytes)
      throw new RpcError("UNAVAILABLE", "The panel's log answer is too large.")
    const first = OffsetSchema.safeParse(read.headers.get("X-Log-First"))
    const next = OffsetSchema.safeParse(read.headers.get("X-Log-Next"))
    if (!first.success || !next.success)
      throw new RpcError(
        "UNAVAILABLE",
        "The panel's log answer has no offsets."
      )
    return {
      text: new TextDecoder().decode(read.bytes),
      first: first.data,
      next: next.data,
    }
  }

  /** What the panel's display shows now, as the BMP it serves; open on every panel. */
  async screen(host: string): Promise<PanelScreen> {
    let read: Awaited<ReturnType<typeof fetchBytes>>
    try {
      read = await fetchBytes(
        host,
        "/screen",
        FILLAPANEL_MAX_SCREEN_BYTES,
        WRITE_MS
      )
    } catch (error) {
      throw new RpcError("UNAVAILABLE", failure(error))
    }
    if (read.status !== 200)
      throw new RpcError(
        "UNAVAILABLE",
        `The panel answered HTTP ${read.status} for its screen.`
      )
    const type = read.headers.get("Content-Type") ?? ""
    if (!/^image\/(?:bmp|x-ms-bmp)\b/i.test(type))
      throw new RpcError(
        "UNAVAILABLE",
        "The panel's screen is not a BMP image."
      )
    const bytes = read.bytes
    if (!bytes)
      throw new RpcError(
        "UNAVAILABLE",
        "The panel's screen image is too large."
      )
    // A BMP starts with "BM".
    if (bytes.byteLength < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d)
      throw new RpcError(
        "UNAVAILABLE",
        "The panel's screen is not a BMP image."
      )
    const seq = OffsetSchema.safeParse(read.headers.get("X-Screen-Seq"))
    return { bmp: bytes, seq: seq.success ? seq.data : null }
  }

  private async info(
    host: string
  ): Promise<{ info: PanelInfo } | { error: string }> {
    try {
      const response = await request(host, "/info")
      if (response.status !== 200)
        return { error: `The panel answered HTTP ${response.status}.` }
      const parsed = PanelInfoSchema.safeParse(response.body)
      if (!parsed.success)
        return {
          error: "The device does not answer as a FillaPanel of API version 1.",
        }
      return { info: parsed.data }
    } catch (error) {
      return { error: failure(error) }
    }
  }

  private async loadTokens(): Promise<Record<string, string>> {
    if (this.tokens) return this.tokens
    const stored = await this.secret.load()
    let tokens: Record<string, string> = {}
    if (stored) {
      try {
        const parsed = StoredTokensSchema.safeParse(JSON.parse(stored))
        if (parsed.success) tokens = parsed.data
      } catch {
        // Unreadable: no tokens.
      }
    }
    this.tokens ??= tokens
    return this.tokens
  }
}
