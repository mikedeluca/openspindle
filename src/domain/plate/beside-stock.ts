import { kitForSetup } from "@/domain/fixtures/catalog"
import { plateStockShape, stockShape, stocksTouch } from "./bed-conflicts"
import type { BedPlate, StockBox } from "./bed-conflicts"
import type { WorkAreaXY } from "./placement"
import { createPlate } from "./plate"
import type { Plate } from "./plate"
import { toMicrometre } from "@/domain/primitives"
import type { Point3 } from "@/domain/primitives"
import type { Stock } from "@/domain/stock/stock"

/** The gap left between two pieces of material placed side by side, in millimetres. */
export const MATERIAL_GAP = 10

/**
 * Where another piece of `stock` sits on the bed, beside `own`: to its right, else behind it,
 * to its left or in front of it, else beside another piece already on the bed (`others`) in the
 * same order. The place is inside the machine's work area and touches no piece; null when
 * none of these places is free.
 */
export function besideStock(
  own: StockBox,
  stock: Pick<Stock, "width" | "depth" | "height" | "cutouts">,
  { workArea: [width, depth], workAreaOrigin: [x, y] }: WorkAreaXY,
  others: readonly StockBox[] = []
): Point3 | null {
  const boxes = [own, ...others]
  const z = own.min[2]
  const places = boxes.flatMap((box): Point3[] => [
    [box.max[0] + MATERIAL_GAP, box.min[1], z],
    [box.min[0], box.max[1] + MATERIAL_GAP, z],
    [toMicrometre(box.min[0] - MATERIAL_GAP - stock.width), box.min[1], z],
    [box.min[0], toMicrometre(box.min[1] - MATERIAL_GAP - stock.depth), z],
  ])
  const free = ([px, py]: Point3) => {
    const inside =
      px >= x &&
      py >= y &&
      px + stock.width <= x + width &&
      py + stock.depth <= y + depth
    if (!inside) return false
    const placed = stockShape(stock, [px, py, z])
    return !boxes.some((box) => stocksTouch(placed, box))
  }
  const outside = places.find(free)
  if (outside) return outside
  if (!boxes.some((box) => box.parts) && !stock.cutouts?.length) return null

  // Try alignments inside cut-outs as well. Check each candidate lazily,
  // rather than allocating the Cartesian product for the entire bed.
  const xs = new Set<number>()
  const ys = new Set<number>()
  for (const box of boxes) {
    for (const part of box.parts ?? [box]) {
      xs.add(toMicrometre(part.max[0] + MATERIAL_GAP))
      xs.add(toMicrometre(part.min[0] - MATERIAL_GAP - stock.width))
      ys.add(toMicrometre(part.max[1] + MATERIAL_GAP))
      ys.add(toMicrometre(part.min[1] - MATERIAL_GAP - stock.depth))
    }
  }
  xs.add(x)
  xs.add(x + width - stock.width)
  ys.add(y)
  ys.add(y + depth - stock.depth)
  for (const px of xs) {
    if (px < x || px + stock.width > x + width) continue
    for (const py of ys) {
      const candidate: Point3 = [px, py, z]
      if (free(candidate)) return candidate
    }
  }
  return null
}

/**
 * The plate another piece of the same material makes: the same setup, its stock set beside
 * this plate's on the bed, clear of the stock of the `plates` already there, with its work
 * origin on its own top front-left corner. A plate without stock gives an empty plate on the
 * same setup; null when no place beside a piece on the bed is free.
 */
export function plateWithStockBeside(
  plate: Plate,
  plates: readonly BedPlate[] = []
): Plate | null {
  const { stock } = plate.setup
  const own = plateStockShape(plate)
  if (!stock || !own) return createPlate({ ...plate.setup })
  const others = plates.map(plateStockShape).filter((box) => box !== null)
  const anchor = besideStock(own, stock, kitForSetup(plate.setup), others)
  if (!anchor) return null
  return createPlate({
    ...plate.setup,
    stock,
    stockAnchor: anchor,
    workOrigin: [anchor[0], anchor[1], toMicrometre(anchor[2] + stock.height)],
    stockRelativeTo: null,
    workOriginAnchor: null,
  })
}
