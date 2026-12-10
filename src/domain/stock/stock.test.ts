import { describe, expect, test } from "vitest"
import { StockSchema } from "./stock"
import type { Stock } from "./stock"
import { stockFootprint } from "./footprint"

const stock: Stock = {
  id: "aluminium",
  name: "Aluminium",
  material: "Metal",
  width: 150,
  depth: 100,
  height: 5,
  color: "#888888",
}
const cut = { x: 30, y: 20, width: 120, depth: 80 }

describe("stock cut-outs", () => {
  test("old stock is unchanged, with the original footprint", () => {
    expect(StockSchema.parse(stock)).toEqual(stock)
    expect(stockFootprint(stock)).toEqual([
      { x: 0, y: 0, width: 150, depth: 100 },
    ])
  })

  test("a corner cut leaves an L, without filling the missing corner", () => {
    const shaped = { ...stock, cutouts: [cut] }
    expect(StockSchema.parse(shaped)).toEqual(shaped)
    expect(stockFootprint(shaped)).toEqual([
      { x: 0, y: 0, width: 30, depth: 20 },
      { x: 0, y: 20, width: 30, depth: 80 },
      { x: 30, y: 0, width: 120, depth: 20 },
    ])
  })

  test.each([
    { ...cut, x: -1 },
    { ...cut, y: -1 },
    { ...cut, width: 0 },
    { ...cut, depth: 0 },
    { ...cut, width: 121 },
    { ...cut, depth: 81 },
  ])("rejects an invalid cut %j", (cutout) => {
    expect(StockSchema.safeParse({ ...stock, cutouts: [cutout] }).success).toBe(
      false
    )
  })

  test("rejects the union of cuts covering the stock, including overlap", () => {
    const cutouts = [
      { x: 0, y: 0, width: 80, depth: 100 },
      { x: 70, y: 0, width: 80, depth: 100 },
    ]
    const result = StockSchema.safeParse({ ...stock, cutouts })
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.issues[0].message).toContain("leave some material")
  })

  test("overlapping holes are subtracted only once", () => {
    const cutouts = [
      { x: 10, y: 10, width: 20, depth: 20 },
      { x: 20, y: 20, width: 20, depth: 20 },
    ]
    const shaped = StockSchema.parse({ ...stock, cutouts })
    const area = stockFootprint(shaped).reduce(
      (sum, cell) => sum + cell.width * cell.depth,
      0
    )
    expect(area).toBe(14300)
  })
})
