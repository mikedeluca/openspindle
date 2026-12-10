import { cornerInward } from "../probing/tasks/origin/params"
import type { Probe3dCorner } from "../probing/tasks/origin/params"
import { fail, ok, toMicrometre } from "../primitives"
import type { Result } from "../primitives"
import { withStockChange } from "./plate"
import type { PlateSetup } from "./plate"
import { moveSetupItem } from "./setup-items"

/**
 * The setup with its stock where a 3D probing routine found its `corner`, at bed X and Y `at`,
 * moved with the design on it, and `height` tall when the routine measured one above what the
 * stock rests on: a work origin on the stock's top stays on it. The stock keeps its width and depth.
 */
export function withProbedStock(
  setup: PlateSetup,
  corner: Probe3dCorner,
  at: readonly [number, number],
  height: number | null
): Result<PlateSetup> {
  const { stock, stockAnchor } = setup
  if (!stock) return fail("The plate has no stock to place.")
  const [inX, inY] = cornerInward(corner)
  // The corner is the stock's minimum where the stock lies towards plus from it.
  const minX = inX === 1 ? at[0] : at[0] - stock.width
  const minY = inY === 1 ? at[1] : at[1] - stock.depth
  const moved = moveSetupItem(setup, { kind: "stock" }, [
    toMicrometre(minX - stockAnchor[0]),
    toMicrometre(minY - stockAnchor[1]),
    0,
  ])
  // A thickness at or under what the stock rests on is no measurement of it: the place stays.
  // Stryker disable next-line ConditionalExpression -- a stock is never fixed, so it always moves
  if (!moved.ok) return moved
  const thickness = height ?? 0
  if (!(thickness > 0)) return moved
  return ok(
    withStockChange(moved.value, {
      ...moved.value,
      stock: { ...stock, height: toMicrometre(thickness) },
    })
  )
}
