import { describe, expect, test } from "vitest"
import { kitForPlate } from "./catalog"
import { fixtureInstance } from "./definitions"
import { fixtureSolids, holds } from "./solids"
import { createPlate, createPlateSetup } from "@/domain/plate/plate"

const clamp = (turn: number, tilt: [number, number] = [0, 0]) => {
  const plate = createPlate(
    createPlateSetup({ stock: null, stockSource: "unspecified" })
  )
  const definition = kitForPlate(plate)
    .definitions()
    .find(({ name }) => /top clamp/i.test(name))!
  const instance = fixtureInstance(definition)
  const [bar] = fixtureSolids([
    { ...instance, position: [60, 160, 0], rotation: [...tilt, turn] },
  ])
  return bar
}

describe("holds", () => {
  test("a turned clamp stands only under its bars, not the whole box around them", () => {
    const corner = (bar: ReturnType<typeof clamp>): [number, number] => [
      bar.min[0] + 0.5,
      bar.min[1] + 0.5,
    ]
    const center = (bar: ReturnType<typeof clamp>): [number, number] => [
      (bar.min[0] + bar.max[0]) / 2,
      (bar.min[1] + bar.max[1]) / 2,
    ]
    expect(holds(clamp(0), corner(clamp(0)))).toBe(true)
    expect(holds(clamp(0), [clamp(0).min[0], clamp(0).min[1]])).toBe(true)
    expect(holds(clamp(0), [clamp(0).min[0] - 0.1, clamp(0).min[1]])).toBe(
      false
    )
    expect(holds(clamp(45), corner(clamp(45)))).toBe(false)
    expect(holds(clamp(45), center(clamp(45)))).toBe(true)
  })

  test("upside down, a clamp still stands only under its bars", () => {
    for (const flip of [
      [180, 0],
      [0, 180],
    ] as const) {
      const flipped = clamp(0, [...flip])
      expect(holds(flipped, [flipped.min[0], flipped.min[1]])).toBe(true)
      const turned = clamp(45, [...flip])
      expect(holds(turned, [turned.min[0] + 0.5, turned.min[1] + 0.5])).toBe(
        false
      )
      expect(
        holds(turned, [
          (turned.min[0] + turned.max[0]) / 2,
          (turned.min[1] + turned.max[1]) / 2,
        ])
      ).toBe(true)
    }
  })

  test("a tilted clamp stands under its whole box, the safe side", () => {
    for (const tilt of [
      [20, 0],
      [0, 20],
    ] as const) {
      const bar = clamp(45, [...tilt])
      expect(holds(bar, [bar.min[0] + 0.5, bar.min[1] + 0.5])).toBe(true)
    }
  })
})
