import { describe, expect, test } from "vitest"
import type { TouchMeasurement } from "@/machine/contract"
import { createPlateSetup } from "@/domain/plate/plate"
import type { Plate } from "@/domain/plate/plate"
import { stageAtSensor, stageHeight } from "./run-stages"
import type { OperationStage } from "./run-stages"

const atSensor = (tool: number, z: number): TouchMeasurement => ({
  kind: "touch",
  target: "tool-sensor",
  tool,
  machine: [0, 0, z],
  work: null,
  line: null,
  at: 0,
})

/** A corner probing's stage with the 3D probe (T9999) and what the tool sensor measured in it. */
const stage = (tools: TouchMeasurement[], kind = "probing"): OperationStage =>
  ({
    operation: { id: "corner", source: { kind, task: "origin", probe: 9999 } },
    span: null,
    status: "done",
    surface: null,
    grid: null,
    contacts: null,
    tools,
  }) as unknown as OperationStage

/** A Z1 plate whose stock rests at bed Z `rest`, its corner well away from Z. */
const plate = (rest: number): Plate =>
  ({
    setup: {
      ...createPlateSetup({ stock: null, stockSource: "unspecified" }),
      stockAnchor: [40, 60, rest],
    },
  }) as unknown as Plate

describe("stageAtSensor", () => {
  test("the probe's last measurement at the sensor counts", () => {
    const measured = stage([
      atSensor(9999, -67.5),
      atSensor(9999, -67.164),
      atSensor(3, -84.44),
    ])
    expect(stageAtSensor(measured, 9999)).toBe(-67.164)
  })

  test("another tool's measurement is not the probe's", () => {
    expect(stageAtSensor(stage([atSensor(3, -84.44)]), 9999)).toBeNull()
    expect(stageAtSensor(stage([]), 9999)).toBeNull()
  })
})

describe("stageHeight", () => {
  test("a Z1 corner gives the stock's thickness above what it rests on", () => {
    const measured = stage([atSensor(9999, -67.164)])
    const height = (rest: number) =>
      stageHeight(measured, plate(rest), "outside-corner", -71.935)
    expect(height(0)).toMatchObject({ measured: true })
    expect((height(0) as { height: number }).height).toBeCloseTo(5.089, 3)
    expect((height(3) as { height: number }).height).toBeCloseTo(2.089, 3)
  })

  test("without the probe measured at the sensor it says so; without a top there is none", () => {
    expect(stageHeight(stage([]), plate(0), "outside-corner", -71.935)).toEqual(
      { measured: false }
    )
    expect(
      stageHeight(
        stage([atSensor(9999, -67.164)]),
        plate(0),
        "outside-corner",
        null
      )
    ).toBeNull()
    expect(stageHeight(stage([]), plate(0), "outside-corner", null)).toBeNull()
  })

  test("another routine, such as an inside corner, measures no thickness", () => {
    const measured = stage([atSensor(9999, -67.164)])
    expect(stageHeight(measured, plate(0), "inside-corner", -71.935)).toBeNull()
  })

  test("an operation that does not probe measures nothing", () => {
    const file = stage([atSensor(9999, -67.164)], "file")
    expect(stageHeight(file, plate(0), "outside-corner", -71.935)).toBeNull()
  })
})
