import { describe, expect, test } from "vitest"
import type { ContactsMeasurement, TouchMeasurement } from "@/machine/contract"
import { bedPositionOf } from "@/app/workspace/machine-program"
import { createPlateSetup } from "@/domain/plate/plate"
import type { Plate } from "@/domain/plate/plate"
import type { Stock } from "@/domain/stock/stock"
import type { WorkspaceCommand } from "@/domain/workspace/workspace"
import {
  pendingProbedCorners,
  placeProbedCorners,
  placementMessage,
  probedCorners,
  probedStockCommand,
} from "./probed-stock"
import type { ProbedCorner } from "./probed-stock"
import type { OperationStage } from "./run-stages"
import type { JobSubject, JobView } from "./job-view"

// The aluminium plate's corner on a Z1 (2026-11-28): the top twice, then the left and back sides.
const contacts: ContactsMeasurement = {
  kind: "contacts",
  contacts: [
    [-185, -100, -71.9],
    [-185, -100, -71.935],
    [-190.6, -98, -73.935],
    [-190.611, -98, -73.935],
    [-187, -96.77, -73.935],
    [-187, -96.772, -73.935],
  ],
  line: null,
  at: 0,
}

const probeAtSensor: TouchMeasurement = {
  kind: "touch",
  target: "tool-sensor",
  tool: 9999,
  machine: [0, 0, -67.164],
  work: null,
  line: null,
  at: 0,
}

const stage = (
  id: string,
  {
    routine = "outside-corner",
    status = "done",
    kind = "probing",
    measured = contacts.contacts,
    tools = [probeAtSensor],
  } = {}
): OperationStage =>
  ({
    operation: {
      id,
      tools: [{ local: 9999, plate: 9999 }],
      source: {
        kind,
        task: "origin",
        probe: 9999,
        params: { routine, corner: "back-left", axes: "xy" },
      },
    },
    span: null,
    status,
    surface: null,
    grid: null,
    contacts: { ...contacts, contacts: measured },
    tools,
  }) as unknown as OperationStage

const plate = (deviceId: string | null = null, id = "plate"): Plate =>
  ({
    id,
    tools: [{ number: 9999, toolId: "probe" }],
    operations: [],
    setup: {
      ...createPlateSetup({
        stock: { width: 150, depth: 100, height: 4 } as Stock,
        stockSource: "assigned",
        deviceId,
      }),
      stockAnchor: [40, 60, 0],
    },
  }) as unknown as Plate

const subject = (withBall = true, on = plate()): JobSubject =>
  ({
    plate: on,
    // A cutter first: the probe's ball is the tool the plate binds to the probe's number.
    tools: withBall
      ? [
          { id: "cutter", diameter: 6 },
          { id: "probe", diameter: 2 },
        ]
      : [],
  }) as unknown as JobSubject

describe("probedCorners", () => {
  test("a done Outside corner gives its corner, where it is and the thickness", () => {
    const [found] = probedCorners(
      "job",
      [stage("corner")],
      subject(),
      new Set()
    )
    expect(found.key).toBe("job:corner")
    expect(found.plateId).toBe("plate")
    expect(found.deviceId).toBeNull()
    expect(found.corner).toBe("back-left")
    expect(found.found[0]).toBeCloseTo(-189.611, 3)
    expect(found.found[1]).toBeCloseTo(-97.772, 3)
    expect(found.height).toBeCloseTo(5.089, 3)
  })

  test("only a done Outside corner, once, with its probe's ball, sets the stock", () => {
    const stages = [
      stage("inside", { routine: "inside-corner" }),
      stage("running", { status: "active" }),
      stage("done"),
    ]
    expect(
      probedCorners("job", stages, subject(), new Set()).map((item) => item.key)
    ).toEqual(["job:done"])
    expect(
      probedCorners("job", stages, subject(), new Set(["job:done"]))
    ).toEqual([])
    expect(probedCorners("job", stages, subject(false), new Set())).toEqual([])
  })

  test("a partial routine, a machining operation or a plate without stock sets nothing", () => {
    const partial = stage("partial", {
      measured: contacts.contacts.slice(0, 3),
    })
    const milled = stage("milled", { kind: "file" })
    expect(
      probedCorners("job", [partial, milled], subject(), new Set())
    ).toEqual([])
    const bare = { ...plate(), setup: { ...plate().setup, stock: null } }
    expect(
      probedCorners("job", [stage("corner")], subject(true, bare), new Set())
    ).toEqual([])
  })

  test("a thickness at or under what the stock rests on is none", () => {
    const raised = {
      ...plate(),
      setup: { ...plate().setup, stockAnchor: [40, 60, 6] },
    }
    const [found] = probedCorners(
      "job",
      [stage("corner")],
      subject(true, raised as Plate),
      new Set()
    )
    expect(found.height).toBeNull()
  })

  test("a window's running job gives its done corners not yet placed, keyed by job and operation", () => {
    const view = {
      kind: "running",
      job: { id: "job" },
      session: subject(),
    } as unknown as JobView
    const stagesOf = () => ({ operations: [stage("corner")] })
    const pending = (placed: Set<string>) =>
      pendingProbedCorners(view, placed, stagesOf as never).map(
        ({ key }) => key
      )
    expect(pending(new Set())).toEqual(["job:corner"])
    expect(pending(new Set(["job:corner"]))).toEqual([])
  })

  test("without a job this window ran, nothing is pending", () => {
    expect(pendingProbedCorners({ kind: "idle" }, new Set())).toEqual([])
    const unseen = {
      kind: "running",
      job: { id: "job" },
      session: null,
    } as unknown as JobView
    const done = () => ({ operations: [stage("corner")] })
    expect(pendingProbedCorners(unseen, new Set(), done as never)).toEqual([])
  })

  test("before the job's operations are known, nothing is pending", () => {
    const view = {
      kind: "running",
      job: { id: "job" },
      session: subject(),
    } as unknown as JobView
    const unknown = () => ({ operations: null })
    expect(pendingProbedCorners(view, new Set(), unknown as never)).toEqual([])
  })

  test("a measured thickness of exactly zero is none", () => {
    const [level] = probedCorners(
      "job",
      [stage("corner")],
      subject(),
      new Set()
    )
    const flush = {
      ...plate(),
      setup: { ...plate().setup, stockAnchor: [40, 60, level.height] },
    }
    const [found] = probedCorners(
      "job",
      [stage("corner")],
      subject(true, flush as Plate),
      new Set()
    )
    expect(found.height).toBeNull()
  })

  test("without the probe measured at the sensor, the stock keeps its height", () => {
    const [found] = probedCorners(
      "job",
      [stage("corner", { tools: [] })],
      subject(),
      new Set()
    )
    expect(found.height).toBeNull()
  })
})

describe("probedStockCommand", () => {
  const probed: ProbedCorner = {
    key: "job:corner",
    plateId: "plate",
    deviceId: null,
    corner: "back-left",
    found: [-189.611, -97.772],
    height: 5.089,
  }

  test("the corner goes where the plate's anchors put it on the bed", () => {
    const [x, y] = bedPositionOf(plate(), [-189.611, -97.772, 0]) ?? []
    expect(probedStockCommand([plate()], probed)).toEqual({
      type: "plate.probedStock",
      plateId: "plate",
      corner: "back-left",
      at: [x, y],
      height: 5.089,
    })
  })

  test("only the plate the corner was probed on is placed", () => {
    const other = plate(null, "other")
    expect(probedStockCommand([other, plate()], probed)).toMatchObject({
      plateId: "plate",
    })
  })

  test("a plate gone, or set up since for another device, is left as it is", () => {
    expect(probedStockCommand([], probed)).toBeNull()
    expect(probedStockCommand([plate("other-device")], probed)).toBeNull()
  })
})

describe("placeProbedCorners", () => {
  const corner = (key: string, plateId = "plate"): ProbedCorner => ({
    key,
    plateId,
    deviceId: null,
    corner: "back-left",
    found: [-189.611, -97.772],
    height: 5,
  })

  test("each corner is set once, through the workspace, and says what became of it", () => {
    const placed = new Set<string>()
    const sent: string[] = []
    const dispatch = (command: WorkspaceCommand) => {
      sent.push((command as { plateId: string }).plateId)
      return sent.length === 1
        ? ({ ok: true, value: null } as const)
        : ({ ok: false, error: "no" } as const)
    }
    const pending = [corner("a"), corner("b"), corner("c", "gone")]
    const kinds = placeProbedCorners(
      pending,
      placed,
      () => [plate()],
      dispatch
    ).map((p) => p.kind)
    expect(kinds).toEqual(["placed", "refused", "gone"])
    expect(sent).toEqual(["plate", "plate"])
    expect(
      placeProbedCorners(pending, placed, () => [plate()], dispatch)
    ).toEqual([])
  })
})

describe("placementMessage", () => {
  const corner = (height: number | null): ProbedCorner => ({
    key: "job:corner",
    plateId: "plate",
    deviceId: null,
    corner: "back-left",
    found: [0, 0],
    height,
  })

  test("the toast gives the measured thickness, or that it was not measured, or why it failed", () => {
    expect(placementMessage({ kind: "placed", corner: corner(5) })).toEqual({
      level: "success",
      key: "probe3d.stockPlaced",
      height: 5,
    })
    expect(placementMessage({ kind: "placed", corner: corner(null) })).toEqual({
      level: "success",
      key: "probe3d.stockPlacedUnmeasured",
    })
    expect(
      placementMessage({ kind: "refused", corner: corner(5), error: "no" })
    ).toEqual({
      level: "error",
      key: "probe3d.stockNotPlaced",
      description: "no",
    })
    expect(placementMessage({ kind: "gone", corner: corner(5) })).toBeNull()
  })
})
