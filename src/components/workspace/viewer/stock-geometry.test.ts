import * as THREE from "three"
import { expect, test } from "vitest"
import { stockGeometry } from "./stock-geometry"

const dimensions = { width: 150, depth: 100, height: 5 }

test("rectangular stock retains its box and material slots", () => {
  const geometry = stockGeometry(dimensions)
  expect(geometry).toBeInstanceOf(THREE.BoxGeometry)
  expect(geometry.groups.map((group) => group.materialIndex)).toEqual([
    0, 1, 2, 3, 4, 5,
  ])
  geometry.dispose()
})

test("rays hit the L, not its missing corner, including from the side", () => {
  const geometry = stockGeometry({
    ...dimensions,
    cutouts: [{ x: 30, y: 20, width: 120, depth: 80 }],
  })
  const material = new THREE.MeshBasicMaterial()
  const mesh = new THREE.Mesh(geometry, Array(6).fill(material))
  const hit = (x: number, y: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(x, y, 10),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(mesh)
  expect(hit(-60, 0)[0].point.z).toBe(2.5)
  expect(hit(0, -40)[0].point.z).toBe(2.5)
  expect(hit(0, 0)).toEqual([])
  const side = new THREE.Raycaster(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-1, 0, 0)
  ).intersectObject(mesh)
  expect(side[0].point.x).toBe(-45)
  expect(geometry.groups.map((group) => group.materialIndex)).toEqual([0, 4])
  geometry.dispose()
  material.dispose()
})
