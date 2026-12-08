import { readFileSync } from "node:fs"
import path from "node:path"
import { z } from "zod"
import type { BridgeRoutes } from "../../src/machine/core/ports.ts"
import {
  FILLAPANEL_HTTP_PORT,
  PanelInfoSchema,
} from "../../src/platform/contract/fillapanel.ts"
import { writeFileAtomic } from "../main/services/atomic-write.ts"
import { log } from "./log.ts"

/** How long the panel's /info may take before it counts as not answering. */
const INFO_TIMEOUT_MS = 2500
/** /info is a few hundred bytes; a larger answer is not the panel's. */
const INFO_MAX_BYTES = 16 * 1024

/** Read whatever version wrote the file; a machine without an entry prefers its bridge. */
const StoredSchema = z.object({
  preferBridge: z.record(z.string().min(1).max(128), z.boolean()),
})

/** Reads at most `limit` bytes of a response, or null when it is longer. */
async function readCapped(response: Response, limit: number) {
  const reader = response.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString("utf8")
}

/**
 * The machine process's view of bridges (FillaPanels): the panel's /info, read without a token
 * (it needs none), and the user's choice, per machine, of connecting through one, kept in the
 * app's data folder (docs/fillapanel.md#choosing-the-route).
 */
export class BridgeRoutesFile implements BridgeRoutes {
  private readonly file: string
  private readonly prefer = new Map<string, boolean>()
  private writes: Promise<void> = Promise.resolve()

  constructor(userData: string) {
    this.file = path.join(userData, "bridge-routes.json")
    try {
      const stored = StoredSchema.safeParse(
        JSON.parse(readFileSync(this.file, "utf8"))
      )
      if (stored.success)
        for (const [name, prefer] of Object.entries(stored.data.preferBridge))
          this.prefer.set(name, prefer)
    } catch {
      // No file yet: every machine prefers its bridge.
    }
  }

  async bridgeStatus(host: string) {
    try {
      const response = await fetch(
        `http://${host}:${FILLAPANEL_HTTP_PORT}/api/v1/info`,
        {
          redirect: "error",
          signal: AbortSignal.timeout(INFO_TIMEOUT_MS),
        }
      )
      if (!response.ok) return null
      const text = await readCapped(response, INFO_MAX_BYTES)
      if (text === null) return null
      const info = PanelInfoSchema.safeParse(JSON.parse(text))
      if (!info.success) return null
      const { machine, idle } = info.data
      const relays =
        machine.attached && machine.name !== "" && machine.pair !== "mismatch"
      return { machine: relays ? machine.name : null, idle: idle.ok }
    } catch {
      return null
    }
  }

  preferBridge(machine: string) {
    return this.prefer.get(machine) ?? true
  }

  async setPreferBridge(machine: string, prefer: boolean) {
    this.prefer.set(machine, prefer)
    const content = JSON.stringify(
      { preferBridge: Object.fromEntries(this.prefer) },
      null,
      2
    )
    const write = this.writes.then(() => writeFileAtomic(this.file, content))
    this.writes = write.catch((error: unknown) => {
      log.warn("The route preference could not be saved", error)
    })
    await write
  }
}
