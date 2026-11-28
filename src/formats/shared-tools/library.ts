import { z } from "zod"
import { createPreset, createTool, toolKindKey } from "@/domain/tools/tool"
import type { Tool } from "@/domain/tools/tool"
import { webCryptoSha256 } from "@/lib/sha256"

export const SharedPresetSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
  material: z.string().min(1).max(200),
  rpm: z.number().positive().max(100000),
  feedRate: z.number().positive().max(100000),
  plungeFeed: z.number().positive().max(100000),
  stepdown: z.number().positive().max(1000).nullable(),
  stepover: z.number().positive().max(1000).nullable(),
})
export type SharedPreset = z.infer<typeof SharedPresetSchema>

export const SharedToolSchema = z
  .object({
    id: z.uuid(),
    revision: z.string().regex(/^[a-f\d]{64}$/),
    name: z.string().min(1).max(200),
    kind: z.enum(["flat", "ball", "v-bit", "drill"]),
    diameter: z.number().positive().max(1000),
    shankDiameter: z.number().positive().max(1000),
    fluteLength: z.number().positive().max(10000),
    overallLength: z.number().positive().max(10000),
    flutes: z.int().min(1).max(100),
    tipDiameter: z.number().min(0).max(1000).nullable(),
    pointAngle: z.number().positive().max(180).nullable(),
    manufacturer: z.string().max(200).nullable(),
    productId: z.string().max(200).nullable(),
    presets: z.array(SharedPresetSchema).max(1000).optional(),
  })
  .superRefine((tool, ctx) => {
    const presets = tool.presets ?? []
    if (
      new Set(presets.map((p) => p.id)).size !== presets.length ||
      presets.some(
        (p) =>
          (p.stepdown !== null && p.stepdown > tool.fluteLength) ||
          (p.stepover !== null && p.stepover > tool.diameter)
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Inconsistent shared cutting presets.",
      })
    if (
      tool.fluteLength > tool.overallLength ||
      (tool.tipDiameter !== null && tool.tipDiameter > tool.diameter) ||
      (tool.kind === "v-bit" &&
        (tool.tipDiameter === null || tool.pointAngle === null))
    )
      ctx.addIssue({
        code: "custom",
        message: "Inconsistent shared cutter geometry.",
      })
  })
export type SharedTool = z.infer<typeof SharedToolSchema>
export const SharedLibrarySchema = z
  .object({
    schema: z.literal("openspindle-shared-tools/1"),
    units: z.literal("mm"),
    tools: z.array(SharedToolSchema).max(10000),
  })
  .superRefine((library, ctx) => {
    if (new Set(library.tools.map((t) => t.id)).size !== library.tools.length)
      ctx.addIssue({
        code: "custom",
        message: "Shared tool IDs must be unique.",
      })
  })

function kindOf(tool: Tool): SharedTool["kind"] | null {
  const kind = toolKindKey(tool.kind)
  if (kind === "flat end mill") return "flat"
  if (kind === "ball end mill") return "ball"
  if (
    ["chamfer mill", "engraving", "engraving bit", "countersink"].includes(kind)
  )
    return "v-bit"
  if (kind === "drill") return "drill"
  return null
}
function entryFields(tool: Tool) {
  const kind = kindOf(tool)
  if (!kind)
    throw new Error(`${tool.name}: unsupported cutter kind ${tool.kind}.`)
  const presets = tool.presets.flatMap((p) => {
    const parsed = SharedPresetSchema.safeParse({
      id: p.id,
      name: p.name,
      material: p.material,
      rpm: p.rpm,
      feedRate: p.feedRate,
      plungeFeed: p.plungeFeed,
      stepdown: p.stepdown,
      stepover: p.stepover,
    })
    if (
      !parsed.success ||
      (parsed.data.stepdown !== null &&
        (tool.geometry.fluteLength === null ||
          parsed.data.stepdown > tool.geometry.fluteLength)) ||
      (parsed.data.stepover !== null &&
        (tool.diameter === null || parsed.data.stepover > tool.diameter))
    )
      return []
    return [parsed.data]
  })
  return {
    id: tool.shared?.id ?? crypto.randomUUID(),
    name: tool.name,
    kind,
    diameter: tool.diameter,
    shankDiameter: tool.geometry.shankDiameter,
    fluteLength: tool.geometry.fluteLength,
    overallLength: tool.geometry.overallLength,
    flutes: tool.flutes ?? tool.geometry.numberOfTeeth,
    tipDiameter: kind === "v-bit" ? tool.geometry.tipDiameter : null,
    pointAngle:
      tool.geometry.pointAngle ??
      (tool.geometry.taperAngle ? tool.geometry.taperAngle * 2 : null),
    manufacturer: tool.vendor,
    productId: tool.productId,
    ...(presets.length ? { presets } : {}),
  }
}
export function sharedGeometryMatches(tool: Tool, entry: SharedTool) {
  try {
    const local = entryFields(tool)
    const geometry = Object.entries(local).filter(([key]) => key !== "presets")
    if (
      !geometry.every(
        ([key, value]) =>
          JSON.stringify(value) ===
          JSON.stringify(entry[key as keyof SharedTool])
      )
    )
      return false
    // Legacy files never clear local presets. New files compare incoming IDs
    // independently so unrelated local presets remain untouched.
    if (!entry.presets) return true
    return entry.presets.every((p) => {
      const match = local.presets?.find((q) => q.id === p.id)
      return (
        match !== undefined &&
        Object.keys(p).every(
          (key) =>
            p[key as keyof SharedPreset] === match[key as keyof SharedPreset]
        )
      )
    })
  } catch {
    return false
  }
}
export async function sharedEntry(tool: Tool): Promise<SharedTool> {
  const entry = entryFields(tool)
  const revision = await webCryptoSha256(
    new TextEncoder().encode(JSON.stringify(entry))
  )
  return SharedToolSchema.parse({ ...entry, revision })
}
export function fromShared(entry: SharedTool, existing: readonly Tool[]): Tool {
  const tool = createTool(existing)
  const kinds = {
    flat: "flat end mill",
    ball: "ball end mill",
    "v-bit": "chamfer mill",
    drill: "drill",
  }
  return {
    ...tool,
    id: crypto.randomUUID(),
    shared: { id: entry.id, revision: entry.revision },
    name: entry.name,
    kind: kinds[entry.kind],
    diameter: entry.diameter,
    flutes: entry.flutes,
    vendor: entry.manufacturer,
    productId: entry.productId,
    presets: (entry.presets ?? []).map((p) => ({
      ...createPreset(),
      ...p,
      feedPerTooth: p.feedRate / (p.rpm * entry.flutes),
      cuttingSpeed: (Math.PI * entry.diameter * p.rpm) / 1000,
      useStepdown: p.stepdown !== null,
      useStepover: p.stepover !== null,
      description:
        "Imported shared cutting preset; verify material and machine setup.",
    })),
    geometry: {
      ...tool.geometry,
      shankDiameter: entry.shankDiameter,
      fluteLength: entry.fluteLength,
      overallLength: entry.overallLength,
      tipDiameter: entry.tipDiameter,
      pointAngle: entry.pointAngle,
      numberOfTeeth: entry.flutes,
    },
  }
}
