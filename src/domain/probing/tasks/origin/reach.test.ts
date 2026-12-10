import { describe, expect, test } from "vitest"
import { kitForPlate } from "../../../fixtures/catalog"
import { cornerDescents } from "../../../fixtures/makera-z1/3d-probe/blocks"
import { fixtureSolids } from "../../../fixtures/solids"
import type { Solid } from "../../../fixtures/solids"
import { fixtureInstance } from "../../../fixtures/definitions"
import { createPlate, createPlateSetup } from "../../../plate/plate"
import type { Plate } from "../../../plate/plate"
import type { Stock } from "../../../stock/stock"
import { createTool } from "../../../tools/tool"
import type { Tool } from "../../../tools/tool"
import { newProbingOperation, PROBING_STRATEGIES } from "../../strategies"
import type { Probe3dCorner } from "./params"
import {
  cornerHazards,
  outOfTravel,
  PLACEMENT_MARGIN,
  plateReach,
  STOCK,
} from "./reach"
import type { BedTravel, CornerRun } from "./reach"

/** Aluminium 150 × 100 × 5 on the bed, its front-left corner at X 20 Y 30. */
const stock: Solid = { name: STOCK, min: [20, 30, 0], max: [170, 130, 5] }

/** A back-left corner from 15 mm inside each side, as the Z1 comes down, with a 2 mm ball. */
const run = (
  distance: [number, number] = [30, 30],
  fields: Partial<CornerRun> = {},
  start: [number, number] = [35, 115],
  corner: Probe3dCorner = "back-left"
): CornerRun => ({
  start,
  descents: cornerDescents(start, corner, distance),
  depth: 2,
  ball: 2,
  ...fields,
})

const kinds = (hazards: { kind: string; blocking: boolean }[]) =>
  hazards.map(({ kind, blocking }) => `${kind}${blocking ? "!" : ""}`)

describe("the Z1's corner descents", () => {
  test("come down out from the two sides of the corner probed", () => {
    expect(cornerDescents([35, 115], "back-left", [30, 20])).toEqual([
      [5, 115],
      [35, 135],
    ])
    expect(cornerDescents([35, 115], "front-right", [30, 20])).toEqual([
      [65, 115],
      [35, 95],
    ])
  })
})

describe("cornerHazards", () => {
  test("a start well inside, coming down well clear, is safe", () => {
    expect(cornerHazards(run(), stock, [], [])).toEqual([])
  })

  test("a start off the top blocks; one near a side it probes warns", () => {
    const off = run([30, 30], {}, [15, 115])
    expect(kinds(cornerHazards(off, stock, [], []))).toContain("start-off!")
    const near = (start: [number, number]) =>
      kinds(cornerHazards(run([40, 40], {}, start), stock, [], []))
    expect(near([20 + PLACEMENT_MARGIN - 1, 115])).toEqual(["start-off"])
    expect(near([35, 130 - PLACEMENT_MARGIN + 1])).toEqual(["start-off"])
    expect(near([20 + PLACEMENT_MARGIN, 130 - PLACEMENT_MARGIN])).toEqual([])
    // The sides it does not probe need only be under it.
    const far = run([30, 110], {}, [35, 35])
    expect(cornerHazards(far, stock, [], [])).toEqual([])
  })

  test("a short distance brings the probe down on the side, a longer one near it", () => {
    // 15 mm in, 10 mm out: it comes down 5 mm inside the side (the alarm of 28 November).
    expect(cornerHazards(run([10, 30]), stock, [], [])).toEqual([
      {
        kind: "lands-on-piece",
        blocking: true,
        at: [25, 115, 3],
        distance: 15 + 1 + PLACEMENT_MARGIN,
      },
    ])
    expect(kinds(cornerHazards(run([16.5, 30]), stock, [], []))).toEqual([
      "lands-on-piece",
    ])
    expect(kinds(cornerHazards(run([15.5, 30]), stock, [], []))).toEqual([
      "lands-on-piece!",
    ])
    expect(cornerHazards(run([26.5, 30]), stock, [], [])).toEqual([])
    expect(kinds(cornerHazards(run([25.5, 30]), stock, [], []))).toEqual([
      "lands-on-piece",
    ])
    expect(kinds(cornerHazards(run([30, 25.5]), stock, [], []))).toEqual([
      "lands-on-piece",
    ])
  })

  test("the distance it asks for clears the side from this start and from one picked again", () => {
    // 5 mm in, 10 mm out: 5 mm beside the side, inside the 11 mm the ball and the margin need.
    const landings = (distance: [number, number], start: [number, number]) =>
      cornerHazards(run(distance, {}, start), stock, [], []).filter(
        ({ kind }) => kind === "lands-on-piece"
      )
    expect(landings([10, 30], [25, 115])).toEqual([
      expect.objectContaining({ blocking: false, distance: 22 }),
    ])
    // Picked again, the start is half of it inside, and the probe comes down as far outside.
    expect(landings([22, 30], [31, 115])).toEqual([])
    expect(landings([22, 30], [25, 115])).toEqual([])
  })

  test("a start off the top is where the probe comes down on nothing", () => {
    expect(cornerHazards(run([30, 30], {}, [10, 115]), stock, [], [])).toEqual([
      { kind: "start-off", blocking: true, at: [10, 115, 5] },
    ])
  })

  test("a piece standing raised gives its own thickness", () => {
    const raised: Solid = {
      name: "Brass",
      min: [20, 30, 1],
      max: [170, 130, 2.5],
    }
    expect(
      cornerHazards(run([30, 30], { depth: 2 }), raised, [], []).map(
        (hazard) => hazard.kind === "below-piece" && hazard.thickness
      )
    ).toEqual([1.5, 1.5])
  })

  test("a descent just the ball and the margin before the front side is clear", () => {
    const front = (distance: [number, number]) =>
      cornerHazards(run(distance, {}, [35, 45], "front-left"), stock, [], [])
    expect(front([30, 26])).toEqual([])
    expect(kinds(front([30, 25.9]))).toEqual(["lands-on-piece"])
  })

  test("a descent just the ball and the margin beyond the back side is clear", () => {
    expect(cornerHazards(run([30, 22], {}, [35, 119]), stock, [], [])).toEqual(
      []
    )
  })

  test("a depth to the piece's underside comes down onto what it rests on", () => {
    const brass: Solid = {
      name: "Brass",
      min: [20, 30, 0],
      max: [170, 130, 1.5],
    }
    expect(cornerHazards(run([30, 30], { depth: 2 }), brass, [], [])).toEqual([
      {
        kind: "below-piece",
        blocking: true,
        at: [5, 115, -0.5],
        thickness: 1.5,
      },
      {
        kind: "below-piece",
        blocking: true,
        at: [35, 145, -0.5],
        thickness: 1.5,
      },
    ])
    expect(
      cornerHazards(run([30, 30], { depth: 1.5 }), brass, [], [])
    ).toHaveLength(2)
    expect(cornerHazards(run([30, 30], { depth: 1.4 }), brass, [], [])).toEqual(
      []
    )
  })

  test("a descent on a taller piece blocks, near one warns, and a lower one is clear", () => {
    const clamp = (x: number, top: number): Solid => ({
      name: "Top clamp",
      min: [x - 10, 100, 0],
      max: [x, 130, top],
    })
    const hit = cornerHazards(run(), stock, [clamp(5, 3.5)], [])
    expect(hit).toEqual([
      { kind: "lands-on", blocking: true, at: [5, 115, 3], name: "Top clamp" },
    ])
    expect(kinds(cornerHazards(run(), stock, [clamp(4.5, 3.5)], []))).toEqual([
      "lands-on!",
    ])
    expect(kinds(cornerHazards(run(), stock, [clamp(-5.5, 3.5)], []))).toEqual([
      "lands-on",
    ])
    expect(cornerHazards(run(), stock, [clamp(-6, 3.5)], [])).toEqual([])
    expect(cornerHazards(run(), stock, [clamp(5, 3)], [])).toEqual([])
  })

  test("another plate's piece blocks within the margin, as its place is as uncertain", () => {
    const brass: Solid = {
      name: "Plate 2",
      min: [-40, 100, 0],
      max: [-5.5, 130, 3.5],
    }
    expect(kinds(cornerHazards(run(), stock, [], [brass]))).toEqual([
      "lands-on!",
    ])
    expect(
      cornerHazards(run(), stock, [], [{ ...brass, max: [-6, 130, 3.5] }])
    ).toEqual([])
  })
})

describe("outOfTravel", () => {
  const travel: BedTravel = { origin: [-12, -12], size: [200, 200] }

  test("warns for a descent beyond the kit's working area, on any side", () => {
    expect(outOfTravel(run(), 3, travel)).toEqual([])
    expect(outOfTravel(run([30, 90]), 3, travel)).toEqual([
      { kind: "out-of-travel", blocking: false, at: [35, 205, 3] },
    ])
    expect(outOfTravel(run([48, 30]), 3, travel)).toHaveLength(1)
    expect(outOfTravel(run([47, 30]), 3, travel)).toEqual([])
    expect(outOfTravel(run([30, 73]), 3, travel)).toEqual([])
    const frontRight = (start: [number, number], distance: [number, number]) =>
      outOfTravel(run(distance, {}, start, "front-right"), 3, travel)
    expect(frontRight([160, 20], [28, 32])).toEqual([])
    expect(frontRight([160, 20], [28.1, 32])).toHaveLength(1)
    expect(frontRight([160, 20], [28, 32.1])).toHaveLength(1)
  })
})

/** A 2 mm 3D probe of the library. */
const probe: Tool = {
  ...createTool(),
  id: "probe",
  name: "3D probe",
  kind: "probe",
  diameter: 2,
  probe: { touch: "xyz", pointer: false },
}

const aluminium: Stock = {
  id: "alu",
  name: "Aluminium",
  material: "aluminium",
  width: 150,
  depth: 100,
  height: 5,
  color: "#888888",
}

/** A Z1 plate with its stock at bed X 20 Y 30, the factory anchors, and an Outside corner. */
function cornerPlate(
  offset: [number, number],
  distance: [number, number],
  name = "Aluminium"
): Plate {
  const setup = createPlateSetup({ stock: aluminium, stockSource: "assigned" })
  const bare = createPlate({
    ...setup,
    stockAnchor: [20, 30, setup.stockAnchor[2]],
    fixtures: [],
  })
  const kit = kitForPlate(bare)
  const plate: Plate = {
    ...bare,
    name,
    setup: { ...bare.setup, anchors: kit.factoryAnchors(null) },
  }
  const strategy = PROBING_STRATEGIES.find(({ id }) => id === "outside-corner")!
  const { operation } = newProbingOperation(
    plate,
    probe,
    strategy,
    kit.probing!
  )
  const source = operation.source
  if (source.kind !== "probing" || source.task !== "origin") throw new Error()
  const corner = {
    ...operation,
    id: "corner",
    name: "Outside corner",
    source: {
      ...source,
      params: {
        ...source.params,
        corner: "back-left" as const,
        distance,
        placement: {
          kind: "anchor" as const,
          anchorId: "anchor-1",
          offset,
          height: undefined,
        },
      },
    },
  }
  return {
    ...plate,
    tools: [{ number: source.probe, toolId: probe.id }],
    operations: [
      { ...corner, tools: [{ local: source.probe, plate: source.probe }] },
    ],
  }
}

describe("plateReach", () => {
  test("follows an anchored Outside corner over the plate's stock, with its probe's ball", () => {
    const plate = cornerPlate([35, 115], [10, 30])
    const [reach] = plateReach(plate, [plate], [probe])
    expect(reach.operationId).toBe("corner")
    expect(reach.piece).toBe(STOCK)
    expect(reach.hazards.at(0)).toMatchObject({
      kind: "lands-on-piece",
      blocking: true,
      distance: 26,
    })
    expect(plateReach(cornerPlate([35, 115], [30, 30]), [], [probe])).toEqual(
      []
    )
  })

  test("names another plate's stock it comes down near, but not its own", () => {
    const plate = cornerPlate([35, 115], [30, 30])
    const other = { ...cornerPlate([0, 0], [30, 30], ""), id: "other" }
    const moved = {
      ...other,
      setup: {
        ...other.setup,
        stockAnchor: [-150, 100, 0] as [number, number, number],
      },
    }
    const [reach] = plateReach(plate, [plate, moved], [probe])
    expect(reach.hazards).toEqual([
      expect.objectContaining({
        kind: "lands-on",
        blocking: true,
        name: "Plate 2",
      }),
    ])
  })

  test("a corner started on a clamp probes the clamp, the tallest piece under its start", () => {
    const plate = cornerPlate([0, 0], [2, 2])
    const definition = kitForPlate(plate)
      .definitions()
      .find(({ name }) => /top clamp/i.test(name))!
    const clamp = {
      ...fixtureInstance(definition),
      position: [60, 160, 0] as [number, number, number],
    }
    const [solid] = fixtureSolids([clamp])
    const center: [number, number] = [
      (solid.min[0] + solid.max[0]) / 2,
      (solid.min[1] + solid.max[1]) / 2,
    ]
    const [operation] = plate.operations
    const source = operation.source
    if (source.kind !== "probing" || source.task !== "origin") throw new Error()
    const onClamp: Plate = {
      ...plate,
      setup: { ...plate.setup, fixtures: [clamp] },
      operations: [
        {
          ...operation,
          source: {
            ...source,
            params: {
              ...source.params,
              placement: {
                kind: "anchor",
                anchorId: "anchor-1",
                offset: center,
                height: undefined,
              },
            },
          },
        },
      ],
    }
    const [reach] = plateReach(onClamp, [onClamp], [probe])
    expect(reach.piece).toBe(solid.name)
    expect(reach.hazards).toContainEqual(
      expect.objectContaining({ kind: "lands-on-piece", blocking: true })
    )
  })

  /** The plate with top clamps at these bed positions, in this order. */
  const withClamps = (
    plate: Plate,
    positions: readonly [number, number, number][]
  ): Plate => {
    const definition = kitForPlate(plate)
      .definitions()
      .find(({ name }) => /top clamp/i.test(name))!
    const fixtures = positions.map((position) => ({
      ...fixtureInstance(definition),
      position: [...position] as [number, number, number],
    }))
    return { ...plate, setup: { ...plate.setup, fixtures } }
  }

  test("a corner coming down beside its own stock names nothing else", () => {
    const plate = cornerPlate([35, 115], [16.5, 30])
    expect(plateReach(plate, [plate], [probe])).toEqual([
      {
        operationId: "corner",
        piece: STOCK,
        hazards: [
          expect.objectContaining({ kind: "lands-on-piece", blocking: false }),
        ],
      },
    ])
  })

  test("the probe's ball is the one bound to the corner's probe, not the first tool", () => {
    const cutter: Tool = {
      ...probe,
      id: "cutter",
      kind: "end-mill",
      diameter: 6,
    }
    const [reach] = plateReach(
      cornerPlate([35, 115], [16.5, 30]),
      [],
      [cutter, probe]
    )
    expect(kinds([...reach.hazards])).toEqual(["lands-on-piece"])
  })

  test("a start off the stock without its probe's ball in the library is not checked", () => {
    expect(plateReach(cornerPlate([-50, 115], [30, 30]), [], [])).toEqual([])
    expect(
      kinds([
        ...plateReach(cornerPlate([-50, 115], [30, 30]), [], [probe])[0]
          .hazards,
      ])
    ).toContain("start-off!")
  })

  test("a corner whose anchor is gone has no start, and is not checked", () => {
    const plate = cornerPlate([-50, 115], [30, 30])
    const [operation] = plate.operations
    const { source } = operation
    if (source.kind !== "probing" || source.task !== "origin") throw new Error()
    const lost: Plate = {
      ...plate,
      operations: [
        {
          ...operation,
          source: {
            ...source,
            params: {
              ...source.params,
              placement: {
                kind: "anchor",
                anchorId: "gone",
                offset: [-50, 115],
                height: undefined,
              },
            },
          },
        },
      ],
    }
    expect(plateReach(lost, [lost], [probe])).toEqual([])
  })

  test("a plate without stock or fixtures has nothing to probe, and one beside it nothing to hit", () => {
    const bare = cornerPlate([35, 115], [30, 30])
    const empty = { ...bare, setup: { ...bare.setup, stock: null } }
    expect(plateReach(empty, [empty], [probe])).toEqual([])
    const other = { ...empty, id: "other" }
    expect(plateReach(bare, [bare, other], [probe])).toEqual([])
  })

  test("the probe coming down on the plate's own clamp beside the stock names the clamp", () => {
    // The clamp's end bar stands under the X descent, 30 mm out from the start.
    const plate = withClamps(cornerPlate([35, 115], [30, 30]), [
      [-23.5, 115, 0],
    ])
    const [reach] = plateReach(plate, [plate], [probe])
    expect(reach.piece).toBe(STOCK)
    expect(reach.hazards).toEqual([
      expect.objectContaining({
        kind: "lands-on",
        blocking: true,
        name: "Top clamp",
      }),
    ])
  })

  test("of the pieces under the start, the tallest is the one probed", () => {
    const start: [number, number] = [60.5, 74.5]
    const plate = withClamps(cornerPlate(start, [2, 2]), [
      [60, 80, 5],
      [60, 80, 10],
    ])
    const [reach] = plateReach(plate, [plate], [probe])
    expect(reach.piece).toBe("Top clamp 2")
  })

  test("a descent beyond the travel is reported at the depth below the piece's top", () => {
    const plate = cornerPlate([35, 115], [30, 100])
    const [operation] = plate.operations
    if (
      operation.source.kind !== "probing" ||
      operation.source.task !== "origin"
    )
      throw new Error()
    const { depth } = operation.source.params
    const [reach] = plateReach(plate, [plate], [probe])
    expect(reach.hazards).toContainEqual(
      expect.objectContaining({
        kind: "out-of-travel",
        at: [35, 215, 5 - depth],
      })
    )
  })

  test("a corner without its probe's ball, or that is not anchored, is not checked", () => {
    const plate = cornerPlate([35, 115], [10, 30])
    expect(plateReach(plate, [], [{ ...probe, diameter: null }])).toEqual([])
    expect(plateReach(plate, [], [])).toEqual([])
    const [operation] = plate.operations
    const source = operation.source
    if (source.kind !== "probing" || source.task !== "origin") throw new Error()
    const loose = {
      ...plate,
      operations: [
        {
          ...operation,
          source: {
            ...source,
            params: {
              ...source.params,
              placement: { kind: "probe-position" as const, height: undefined },
            },
          },
        },
      ],
    }
    expect(plateReach(loose, [], [probe])).toEqual([])
    const inside = {
      ...plate,
      operations: [
        {
          ...operation,
          source: {
            ...source,
            params: { ...source.params, routine: "inside-corner" as const },
          },
        },
      ],
    }
    expect(plateReach(inside, [], [probe])).toEqual([])
    expect(
      plateReach(
        { ...plate, setup: { ...plate.setup, anchors: null } },
        [],
        [probe]
      )
    ).toEqual([])
  })
})
