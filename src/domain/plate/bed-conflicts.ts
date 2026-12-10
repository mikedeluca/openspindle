import type { Point3 } from "@/domain/primitives"
import { stockFootprint } from "@/domain/stock/footprint"
import type { Stock } from "@/domain/stock/stock"
import { plateLabel } from "./plate"
import type { Plate, PlateSetup } from "./plate"

/** A plate as the bed reads it: what it is called, and where its stock sits on the bed. */
export type BedPlate = Pick<Plate, "id" | "name"> & {
  readonly setup: Pick<PlateSetup, "stock" | "stockAnchor">
}

/** A closed box in bed coordinates; parts, when present, tile the actual stock. */
type Bounds = { readonly min: Point3; readonly max: Point3 }
export type StockBox = Bounds & { readonly parts?: readonly Bounds[] }

/** The conservative bounding box, also used by probing; null without stock. */
export function stockBox(plate: BedPlate): StockBox | null {
  const { stock, stockAnchor } = plate.setup
  if (!stock) return null
  return {
    min: stockAnchor,
    max: [
      stockAnchor[0] + stock.width,
      stockAnchor[1] + stock.depth,
      stockAnchor[2] + stock.height,
    ],
  }
}

/** Stock occupancy in bed coordinates, without changing the probing bounding box. */
export function stockShape(
  stock: Pick<Stock, "width" | "depth" | "height" | "cutouts">,
  anchor: Point3
): StockBox {
  const [x, y, z] = anchor
  const top = z + stock.height
  const box: StockBox = {
    min: anchor,
    max: [x + stock.width, y + stock.depth, top],
  }
  if (!stock.cutouts?.length) return box
  return {
    ...box,
    parts: stockFootprint(stock).map((cell): Bounds => ({
      min: [x + cell.x, y + cell.y, z],
      max: [x + cell.x + cell.width, y + cell.y + cell.depth, top],
    })),
  }
}

export function plateStockShape(plate: BedPlate): StockBox | null {
  const { stock, stockAnchor } = plate.setup
  return stock ? stockShape(stock, stockAnchor) : null
}

/**
 * Whether two stocks are on each other: they share a point, so a gap of nothing already counts
 * as touching, on every axis.
 */
export function stocksTouch(a: StockBox, b: StockBox): boolean {
  if (!boxesTouch(a, b)) return false
  if (!a.parts && !b.parts) return true
  return (a.parts ?? [a]).some((left) =>
    (b.parts ?? [b]).some((right) => boxesTouch(left, right))
  )
}

function boxesTouch(a: Bounds, b: Bounds): boolean {
  return ([0, 1, 2] as const).every(
    (axis) => a.min[axis] <= b.max[axis] && b.min[axis] <= a.max[axis]
  )
}

/**
 * The plates whose stock touches this plate's, named as the Plates list names them. Two plates
 * on one bed may hold different work, but their stock cannot overlap: the machine would cut
 * one into the other.
 */
export function touchingStocks(
  plate: BedPlate,
  plates: readonly BedPlate[]
): readonly string[] {
  const own = plateStockShape(plate)
  if (!own) return []
  const touching: string[] = []
  plates.forEach((other, index) => {
    if (other.id === plate.id) return
    const box = plateStockShape(other)
    if (box && stocksTouch(own, box)) touching.push(plateLabel(other, index))
  })
  return touching
}
