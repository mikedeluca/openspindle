/** A rectangle in millimetres, relative to the minimum corner of a stock. */
export type StockRectangle = {
  x: number
  y: number
  width: number
  depth: number
}

export type StockOutline = Pick<StockRectangle, "width" | "depth"> & {
  readonly cutouts?: readonly StockRectangle[]
}

/**
 * The material left after subtracting the union of the through-cutouts.
 * The disjoint cell interiors tile the material exactly; their closed edges
 * count as material for contact checks. Both holes and notches are supported.
 */
export function stockFootprint({
  width,
  depth,
  cutouts = [],
}: StockOutline): StockRectangle[] {
  const coordinates = (values: number[]) =>
    [...new Set(values)].sort((a, b) => a - b)
  const xs = coordinates([
    0,
    width,
    ...cutouts.flatMap((cut) => [cut.x, cut.x + cut.width]),
  ])
  const ys = coordinates([
    0,
    depth,
    ...cutouts.flatMap((cut) => [cut.y, cut.y + cut.depth]),
  ])
  const cells: StockRectangle[] = []
  for (const [i, x] of xs.slice(0, -1).entries()) {
    for (const [j, y] of ys.slice(0, -1).entries()) {
      const right = xs[i + 1]
      const back = ys[j + 1]
      if (
        cutouts.some(
          (cut) =>
            cut.x <= x &&
            cut.y <= y &&
            cut.x + cut.width >= right &&
            cut.y + cut.depth >= back
        )
      )
        continue
      cells.push({ x, y, width: right - x, depth: back - y })
    }
  }
  return cells
}
