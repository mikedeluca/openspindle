import { describe, expect, test } from "vitest"
import { createPlate, createPlateSetup } from "@/domain/plate/plate"
import type { Stock } from "@/domain/stock/stock"
import { platesClear, probeClear } from "./run-checklist"
import type { RunContext } from "./run-checklist"
import { STOCK } from "@/domain/probing/tasks/origin/reach"

const stock: Stock = {
  id: "stock-1",
  name: "Aluminium",
  material: "aluminium",
  width: 100,
  depth: 100,
  height: 10,
  color: "#888888",
}

const plate = createPlate(createPlateSetup({ stock, stockSource: "assigned" }))

/** The row reads only the plate and the conflict; the rest of the checklist's context is noise. */
const context = (fields: Pick<RunContext, "plate" | "stockConflict">) =>
  fields as RunContext

describe("the plates-clear check", () => {
  test("waits for a plate", () => {
    expect(
      platesClear.show(context({ plate: null, stockConflict: null }))
    ).toEqual({ status: "pending", reason: "Waits for a plate." })
  })

  test("passes when no plate's stock touches the plate's own", () => {
    expect(platesClear.show(context({ plate, stockConflict: null }))).toEqual({
      status: "pass",
    })
  })

  test("fails, naming the plate it touches, with Prepare as the way there", () => {
    const result = platesClear.show(
      context({ plate, stockConflict: "Plate 2" })
    )
    expect(result.status).toBe("fail")
    expect(result.reason).toBe(
      "Its stock touches Plate 2's; separate them on the bed."
    )
    expect(result.fix).toMatchObject({ kind: "prepare" })
  })
})

describe("the probe-clear check", () => {
  const corner = {
    ...plate,
    operations: [
      { id: "first", name: "Facing" },
      { id: "op", name: "Outside corner" },
    ],
  }
  const at = [0, 0, 0]
  const check = (hazards: object[], piece = STOCK) =>
    probeClear.show({
      plate: corner,
      probeReach: [{ operationId: "op", piece, hazards }],
    } as unknown as RunContext)
  const reason = (hazard: object, piece?: string) =>
    check([{ at, ...hazard }], piece).reason

  test("passes without a hazard and waits for a plate", () => {
    const clear = { plate, probeReach: [] } as unknown as RunContext
    expect(probeClear.show(clear)).toEqual({ status: "pass" })
    const none = { plate: null, probeReach: [] } as unknown as RunContext
    expect(probeClear.show(none)).toEqual({
      status: "pending",
      reason: "Waits for a plate.",
    })
    expect(probeClear).toMatchObject({
      id: "probe-clear",
      label: "Probe clear of the pieces' edges and other pieces",
    })
  })

  test("a hazard the model has hit blocks Run; one only near it warns", () => {
    const near = { kind: "lands-on", blocking: false, at, name: "Clamp" }
    const hit = { kind: "start-off", blocking: true, at }
    expect(check([near])).toMatchObject({ status: "pass", warning: true })
    expect(check([near]).fix).toMatchObject({ kind: "prepare" })
    expect(check([near, hit])).toMatchObject({
      status: "fail",
      reason: expect.stringMatching(/starts off the stock's top/),
      fix: { kind: "prepare" },
    })
  })

  test("names the operation, the piece it probes and what the probe could hit", () => {
    expect(reason({ kind: "start-off", blocking: true }, "Top clamp")).toBe(
      "Outside corner: the probe starts off Top clamp's top, so its first touch finds nothing there. Pick the start on it again."
    )
    expect(reason({ kind: "start-off", blocking: false })).toMatch(
      /^Outside corner: the probe starts less than 10 mm inside the sides of the stock/
    )
    expect(
      reason({ kind: "lands-on-piece", blocking: true, distance: 25.2 })
    ).toBe(
      "Outside corner: the probe comes down on the stock's side. Set that distance to at least 26 mm, then pick the start again."
    )
    expect(
      reason({ kind: "lands-on-piece", blocking: false, distance: 26 })
    ).toMatch(/less than 10 mm beside the stock's side.* at least 26 mm/)
    expect(
      reason({ kind: "below-piece", blocking: true, thickness: 1.5 })
    ).toMatch(/below the stock, only 1.5 mm thick.*Set Depth under 1.5 mm/)
    expect(
      reason({ kind: "lands-on", blocking: true, name: "Plate 2" })
    ).toMatch(/^Outside corner: the probe comes down on Plate 2\./)
    expect(
      reason({ kind: "lands-on", blocking: false, name: STOCK }, "Top clamp")
    ).toMatch(/less than 10 mm from the stock,/)
    expect(reason({ kind: "out-of-travel", blocking: false })).toMatch(
      /beyond the machine's working area/
    )
  })
})
