import { z } from "zod"
import { MaterialAppearanceSchema } from "../materials/appearance"
import { COORDINATE_LIMIT } from "@/domain/primitives"
import { stockFootprint } from "./footprint"

/** Persisted library shapes shared by the UI and its runtime validators. */
export const STOCK_MATERIALS = ["Wood", "Metal", "Plastic", "PCB"] as const

/** What stock a program describes is called while its material is not known. */
export const UNSPECIFIED_STOCK_NAME = "Unspecified material"

/** Stored stock is bounded like bed coordinates; the machine's work area bounds it where it is edited. */
const dimension = (label: string) =>
  z
    .number({ error: `${label} is required.` })
    .positive(`${label} must be greater than 0 mm.`)
    .max(COORDINATE_LIMIT, `${label} must be at most ${COORDINATE_LIMIT} mm.`)

/** Bound the number of cuts so validation and rendering stay bounded. */
export const STOCK_CUTOUT_LIMIT = 32

export const StockCutoutSchema = z.object({
  x: z.number().min(0, "Cut-out X must not be negative."),
  y: z.number().min(0, "Cut-out Y must not be negative."),
  width: dimension("Cut-out width"),
  depth: dimension("Cut-out depth"),
})
export type StockCutout = z.infer<typeof StockCutoutSchema>

/** The material machined, its bounding size, through-cutouts and display colour. */
export const StockSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1, "Enter a stock name."),
    material: z.string().trim().min(1),
    width: dimension("Width"),
    depth: dimension("Depth"),
    height: dimension("Height"),
    appearance: MaterialAppearanceSchema.optional(),
    color: z.string().regex(/^#(?:[\da-f]{3}|[\da-f]{6})$/i),
    cutouts: z.array(StockCutoutSchema).max(STOCK_CUTOUT_LIMIT).optional(),
  })
  .superRefine((stock, context) => {
    const cuts = stock.cutouts ?? []
    if (!cuts.length || cuts.length > STOCK_CUTOUT_LIMIT) return
    for (const [index, cut] of cuts.entries()) {
      if (cut.x + cut.width > stock.width || cut.y + cut.depth > stock.depth) {
        context.addIssue({
          code: "custom",
          path: ["cutouts", index],
          message: "The cut-out must stay inside the stock.",
        })
        return
      }
    }
    if (!stockFootprint(stock).length)
      context.addIssue({
        code: "custom",
        path: ["cutouts"],
        message: "The cut-outs must leave some material.",
      })
  })
export type Stock = z.infer<typeof StockSchema>

/** Validate every field read by React or Three.js before restoring local data. */
export const isStock = (value: unknown): value is Stock =>
  StockSchema.safeParse(value).success
