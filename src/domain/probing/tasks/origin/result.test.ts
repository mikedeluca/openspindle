import { describe, expect, test } from "vitest"
import { probe3dBedZ } from "@/domain/fixtures/makera-z1/tool-setter"
import { measuredHeight } from "./result"

describe("measuredHeight", () => {
  test("the thickness is the touched top above what the stock rests on", () => {
    expect(measuredHeight(probe3dBedZ, -71.935, -67.164, 0)).toBeCloseTo(
      5.089,
      3
    )
    expect(measuredHeight(probe3dBedZ, -71.935, -67.164, 3)).toBeCloseTo(
      2.089,
      3
    )
  })

  test("without a top, a probe measured at the sensor or a machine that places them, none", () => {
    expect(measuredHeight(probe3dBedZ, null, -67.164, 0)).toBeNull()
    expect(measuredHeight(probe3dBedZ, -71.935, null, 0)).toBeNull()
    expect(measuredHeight(undefined, -71.935, -67.164, 0)).toBeNull()
  })
})
