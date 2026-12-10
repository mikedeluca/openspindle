import * as THREE from "three"
import { stockFootprint } from "@/domain/stock/footprint"
import type { Stock } from "@/domain/stock/stock"

type Vertex = [number, number, number]

/**
 * A centred solid of the actual stock, in millimetres. Cells share their
 * coplanar top and bottom; only exposed cell sides become vertical faces.
 * Like BoxGeometry, material slot four is the top, zero is a body face.
 */
export function stockGeometry(
  stock: Pick<Stock, "width" | "depth" | "height" | "cutouts">
): THREE.BufferGeometry {
  const { width, depth, height } = stock
  if (!stock.cutouts?.length) return new THREE.BoxGeometry(width, depth, height)

  const cells = stockFootprint(stock)
  const body: number[] = []
  const top: number[] = []
  const vertex = (x: number, y: number, z: number): Vertex => [
    x - width / 2,
    y - depth / 2,
    z - height / 2,
  ]
  const quad = (
    positions: number[],
    a: Vertex,
    b: Vertex,
    c: Vertex,
    d: Vertex
  ) => positions.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (const cell of cells) {
    const { x, y } = cell
    const right = x + cell.width
    const back = y + cell.depth
    const a = vertex(x, y, 0)
    const b = vertex(right, y, 0)
    const c = vertex(right, back, 0)
    const d = vertex(x, back, 0)
    const A = vertex(x, y, height)
    const B = vertex(right, y, height)
    const C = vertex(right, back, height)
    const D = vertex(x, back, height)
    quad(top, A, B, C, D)
    quad(body, a, d, c, b)
    if (
      !cells.some(
        (other) =>
          other.x === x &&
          other.width === cell.width &&
          other.y + other.depth === y
      )
    )
      quad(body, a, b, B, A)
    if (
      !cells.some(
        (other) =>
          other.y === y && other.depth === cell.depth && other.x === right
      )
    )
      quad(body, b, c, C, B)
    if (
      !cells.some(
        (other) =>
          other.x === x && other.width === cell.width && other.y === back
      )
    )
      quad(body, c, d, D, C)
    if (
      !cells.some(
        (other) =>
          other.y === y &&
          other.depth === cell.depth &&
          other.x + other.width === x
      )
    )
      quad(body, d, a, A, D)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([...body, ...top], 3)
  )
  geometry.addGroup(0, body.length / 3, 0)
  geometry.addGroup(body.length / 3, top.length / 3, 4)
  geometry.computeVertexNormals()
  return geometry
}
