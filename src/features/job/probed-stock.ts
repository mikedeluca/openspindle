import { bedPositionOf } from "@/app/workspace/machine-program"
import type { Plate } from "@/domain/plate/plate"
import type { Probe3dCorner } from "@/domain/probing/tasks/origin/params"
import {
  foundPosition,
  originResult,
} from "@/domain/probing/tasks/origin/result"
import { boundTools } from "@/domain/tools/tool-table"
import type { WorkspaceCommand } from "@/domain/workspace/workspace"
import type { Result } from "@/domain/primitives"
import { runStages, stageHeight } from "./run-stages"
import type { OperationStage } from "./run-stages"
import type { JobSubject, JobView } from "./job-view"

/** A done Outside corner to set its plate's stock on, once: `key` names its job and operation. */
export type ProbedCorner = {
  readonly key: string
  readonly plateId: string
  /** The device the plate was set up for when it ran: its anchors placed the corner. */
  readonly deviceId: string | null
  readonly corner: Probe3dCorner
  /** Machine X and Y where the routine found the corner. */
  readonly found: readonly [number, number]
  /** The stock's measured thickness; null when the routine measured none, or none above 0. */
  readonly height: number | null
}

/** Where a done Outside corner found the stock's corner; null for any other stage. */
function probedCorner(
  stage: OperationStage,
  subject: JobSubject
): Omit<ProbedCorner, "key" | "plateId" | "deviceId"> | null {
  const { operation, contacts, status } = stage
  const { source } = operation
  if (
    status !== "done" ||
    !contacts ||
    source.kind !== "probing" ||
    // Stryker disable next-line ConditionalExpression -- only an origin task has a routine: the next test refuses the others too
    source.task !== "origin" ||
    source.params.routine !== "outside-corner"
  )
    return null
  const probeId = boundTools(subject.plate, operation).get(source.probe)
  const ball =
    // Stryker disable next-line OptionalChaining -- a job's subject always carries its tools
    subject.tools?.find((tool) => tool.id === probeId)?.diameter ?? null
  if (ball === null) return null
  const result = originResult(source.params, ball, contacts.contacts)
  const found = foundPosition(result)
  if (!found) return null
  const measured = stageHeight(
    stage,
    subject.plate,
    source.params.routine,
    result.top
  )
  const height =
    // Stryker disable next-line OptionalChaining -- a corner found touched the top, so its thickness is never null here
    measured?.measured && measured.height > 0 ? measured.height : null
  return { corner: source.params.corner, found, height }
}

/**
 * The done Outside corners of job `jobId` that are not yet `placed`, in its operations' order;
 * none for a plate without stock, which has nothing to set on them.
 */
export function probedCorners(
  jobId: string,
  stages: readonly OperationStage[],
  subject: JobSubject,
  placed: ReadonlySet<string>
): ProbedCorner[] {
  if (!subject.plate.setup.stock) return []
  return stages.flatMap((stage) => {
    const key = `${jobId}:${stage.operation.id}`
    if (placed.has(key)) return []
    const corner = probedCorner(stage, subject)
    if (!corner) return []
    const { id, setup } = subject.plate
    return [{ key, plateId: id, deviceId: setup.deviceId, ...corner }]
  })
}

/**
 * The command that sets the plate's stock on a probed corner, its machine X and Y placed on the
 * plate's bed by its anchors; null when the plate is gone, or set up since for another device,
 * whose anchors did not find it.
 */
export function probedStockCommand(
  plates: readonly Plate[],
  probed: ProbedCorner
): WorkspaceCommand | null {
  const plate = plates.find((item) => item.id === probed.plateId)
  if (!plate || plate.setup.deviceId !== probed.deviceId) return null
  const bed = bedPositionOf(plate, [probed.found[0], probed.found[1], 0])
  // Stryker disable next-line ConditionalExpression -- every kit has a firmware model that places it
  if (!bed) return null
  return {
    type: "plate.probedStock",
    plateId: plate.id,
    corner: probed.corner,
    at: [bed[0], bed[1]],
    height: probed.height,
  }
}

/**
 * The done Outside corners of this window's running or ended job not yet `placed`, whatever tab
 * shows; none without a job this window ran.
 */
export function pendingProbedCorners(
  view: JobView,
  placed: ReadonlySet<string>,
  stagesOf: typeof runStages = runStages
): ProbedCorner[] {
  // Stryker disable next-line ConditionalExpression,StringLiteral -- an idle view has no session either: the next test refuses it too
  if (view.kind === "idle") return []
  if (!view.session) return []
  const { operations } = stagesOf(view, view.session)
  if (!operations) return []
  return probedCorners(view.job.id, operations, view.session, placed)
}

/** What placing a probed corner did: the stock set, with its thickness or not, or why not. */
export type ProbedPlacement =
  | { readonly kind: "placed"; readonly corner: ProbedCorner }
  | { readonly kind: "gone"; readonly corner: ProbedCorner }
  | {
      readonly kind: "refused"
      readonly corner: ProbedCorner
      readonly error: string
    }

/**
 * Sets each pending corner's stock once, in order, through `dispatch` (the workspace's single
 * writer), marking it `placed` first so that a corner is never set twice.
 */
export function placeProbedCorners(
  pending: readonly ProbedCorner[],
  placed: Set<string>,
  plates: () => readonly Plate[],
  dispatch: (command: WorkspaceCommand) => Result<unknown>
): ProbedPlacement[] {
  return pending.flatMap((corner): ProbedPlacement[] => {
    if (placed.has(corner.key)) return []
    placed.add(corner.key)
    const command = probedStockCommand(plates(), corner)
    if (!command) return [{ kind: "gone", corner }]
    const result = dispatch(command)
    if (!result.ok) return [{ kind: "refused", corner, error: result.error }]
    return [{ kind: "placed", corner }]
  })
}

/** What the user is told of a placement: a toast's level, its text and values; null for none. */
export type PlacementMessage = {
  readonly level: "success" | "error"
  readonly key:
    | "probe3d.stockPlaced"
    | "probe3d.stockPlacedUnmeasured"
    | "probe3d.stockNotPlaced"
  readonly height?: number
  readonly description?: string
}

/**
 * The toast a placement gives: the measured thickness, or that it was not measured, or why the
 * workspace refused it; none for a plate gone or set up for another device, which the log notes.
 */
export function placementMessage(
  placement: ProbedPlacement
): PlacementMessage | null {
  if (placement.kind === "gone") return null
  if (placement.kind === "refused")
    return {
      level: "error",
      key: "probe3d.stockNotPlaced",
      description: placement.error,
    }
  const { height } = placement.corner
  if (height === null)
    return { level: "success", key: "probe3d.stockPlacedUnmeasured" }
  return { level: "success", key: "probe3d.stockPlaced", height }
}
