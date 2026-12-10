import { describe, expect, test } from "vitest"
import {
  PROBE_3D_SETTER_TOP,
  probe3dBedZ,
  probe3dMachineZ,
  tipBedZ,
  toolMeetsZ,
} from "./tool-setter"

// Two corner probings on one Z1 (2026-11-28): where the 3D probe met the setter, then the top.
const ALUMINIUM = { top: -71.935, atSetter: -67.164 }
const BRASS = { top: -74.116, atSetter: -67.166 }

describe("the 3D probe on the bed", () => {
  test("a 5 mm aluminium plate on the MDF bed reads 5 mm", () => {
    expect(probe3dBedZ(ALUMINIUM.top, ALUMINIUM.atSetter)).toBeCloseTo(5.089, 3)
  })

  test("a 3 mm brass plate on the MDF bed reads 3 mm", () => {
    expect(probe3dBedZ(BRASS.top, BRASS.atSetter)).toBeCloseTo(2.91, 3)
  })

  test("the probe at the setter's height stands on the setter's top", () => {
    expect(probe3dBedZ(-67.164, -67.164)).toBe(PROBE_3D_SETTER_TOP)
    expect(PROBE_3D_SETTER_TOP).toBe(9.86)
  })

  test("a bed height goes back to the machine Z it came from", () => {
    expect(probe3dMachineZ(5.089, ALUMINIUM.atSetter)).toBeCloseTo(-71.935, 3)
    expect(
      probe3dMachineZ(probe3dBedZ(BRASS.top, BRASS.atSetter), BRASS.atSetter)
    ).toBeCloseTo(BRASS.top, 6)
  })
})

describe("what a tool meets in the simulator", () => {
  test("a cutter or the wired probe meets the surface where it is", () => {
    expect(toolMeetsZ(0, -78.37, -76.5)).toBe(-78.37)
    expect(toolMeetsZ(3, -78.37, -84.44)).toBe(-78.37)
  })

  test("the 3D probe meets it at its own bed height", () => {
    const met = toolMeetsZ(9999, -78.37, -67.17)
    expect(probe3dBedZ(met, -67.17)).toBeCloseTo(tipBedZ(-78.37), 6)
    expect(met).toBeCloseTo(-72.03, 3)
  })
})
