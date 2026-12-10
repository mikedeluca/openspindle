import { machineToBed } from "../../../anchors/stored-anchors"
import { kitForPlate } from "../../../fixtures/catalog"
import { fixtureSolids, holds } from "../../../fixtures/solids"
import type { Solid } from "../../../fixtures/solids"
import type { Vec2 } from "../../../geometry/frame"
import { stockBox } from "../../../plate/bed-conflicts"
import { plateLabel } from "../../../plate/plate"
import type { Plate } from "../../../plate/plate"
import type { Point3 } from "../../../primitives"
import { boundTools } from "../../../tools/tool-table"
import type { Tool } from "../../../tools/tool"
import { probingStart } from "./rules"

/**
 * How far off a photo or a typed size may put a piece's sides, mm: an Outside corner's start
 * keeps this much inside the two sides it probes, and its descents this much more than the ball's
 * radius away from the piece it probes and from the other pieces.
 */
export const PLACEMENT_MARGIN = 10

/** The plate's own stock's name among the pieces: messages call it the stock, in their language. */
// Stryker disable next-line StringLiteral -- a sentinel: every reader compares with STOCK itself
export const STOCK = ""

/** An Outside corner's run, in bed coordinates. */
export type CornerRun = {
  /** Where the routine starts, over the top it touches first: bed X and Y. */
  readonly start: Vec2
  /** Where it comes down beside the X side, then the Y side (`MachineProbing.cornerDescents`). */
  readonly descents: readonly [Vec2, Vec2]
  /** How far below the top it touched it comes down beside the sides, mm. */
  readonly depth: number
  /** The probe's ball diameter, mm. */
  readonly ball: number
}

/**
 * What could break the probe in a corner's run, where, and whether the model already has it hit
 * something (`blocking`) or only closer than the placement margin allows:
 * - `start-off`: the start is off the piece's top, or within the margin of a side it probes;
 * - `lands-on-piece`: a descent comes down on the piece's side, or within the margin of it;
 *   `distance` is the least distance along its axis that keeps it clear, from the same start;
 * - `below-piece`: a descent comes down to or below the piece's underside, onto what it rests on;
 * - `lands-on`: a descent comes down on another piece taller than where it comes down, or within
 *   the margin of it (blocking for another plate's, placed with its own margin);
 * - `out-of-travel`: a descent beyond the kit's work area.
 */
export type ReachHazard = {
  readonly blocking: boolean
  readonly at: Point3
} & (
  | { readonly kind: "start-off" }
  | { readonly kind: "lands-on-piece"; readonly distance: number }
  | { readonly kind: "below-piece"; readonly thickness: number }
  | { readonly kind: "lands-on"; readonly name: string }
  | { readonly kind: "out-of-travel" }
)

/** The machine's travel on its bed: its lowest X and Y and its size in X and Y. */
export type BedTravel = {
  readonly origin: Vec2
  readonly size: Vec2
}

/** Whether bed point `[x, y]` lies over a box's footprint grown by `grow` on every side. */
const over = ([x, y]: Vec2, box: Solid, grow: number) =>
  x > box.min[0] - grow &&
  x < box.max[0] + grow &&
  y > box.min[1] - grow &&
  y < box.max[1] + grow

/** How far a point lies inside a box's side along an axis, from the side the descent faces. */
function inset(start: Vec2, descent: Vec2, box: Solid, axis: 0 | 1): number {
  // Stryker disable next-line EqualityOperator -- the distance is positive: a descent is never at its start
  if (descent[axis] < start[axis]) return start[axis] - box.min[axis]
  return box.max[axis] - start[axis]
}

/**
 * What in an Outside corner's run over `piece` could hit something: its start off the piece's top
 * or near a side it probes, which the first touch could miss; a descent on or near the piece's
 * side; a descent through the piece's underside; a descent on or near another solid (`others`)
 * whose top is above where it comes down. Other plates' pieces (`elsewhere`) block within the
 * margin, as their place is as uncertain as the piece's.
 */
export function cornerHazards(
  run: CornerRun,
  piece: Solid,
  others: readonly Solid[],
  elsewhere: readonly Solid[]
): ReachHazard[] {
  const radius = run.ball / 2
  const clear = radius + PLACEMENT_MARGIN
  const z = piece.max[2] - run.depth
  const top: Point3 = [run.start[0], run.start[1], piece.max[2]]
  const hazards: ReachHazard[] = []
  const insets = ([0, 1] as const).map((axis) =>
    inset(run.start, run.descents[axis], piece, axis)
  )
  if (!over(run.start, piece, 0))
    hazards.push({ kind: "start-off", blocking: true, at: top })
  else if (insets.some((each) => each < PLACEMENT_MARGIN))
    hazards.push({ kind: "start-off", blocking: false, at: top })
  for (const axis of [0, 1] as const) {
    const descent = run.descents[axis]
    const at: Point3 = [descent[0], descent[1], z]
    if (over(descent, piece, radius + PLACEMENT_MARGIN))
      hazards.push({
        kind: "lands-on-piece",
        blocking: over(descent, piece, radius),
        at,
        // Clear from this start, and from the one picked again, half that distance inside.
        distance: Math.max(insets[axis], clear) + clear,
      })
    if (z <= piece.min[2])
      hazards.push({
        kind: "below-piece",
        blocking: true,
        at,
        thickness: piece.max[2] - piece.min[2],
      })
    const near = (blocking: boolean, grow: number) => (solid: Solid) =>
      solid.max[2] > z && over(descent, solid, grow)
        ? [{ kind: "lands-on" as const, blocking, at, name: solid.name }]
        : []
    const hit = [
      ...others.flatMap(near(true, radius)),
      ...elsewhere.flatMap(near(true, radius + PLACEMENT_MARGIN)),
    ].at(0)
    const close = others.flatMap(near(false, radius + PLACEMENT_MARGIN)).at(0)
    const landing = hit ?? close
    if (landing) hazards.push(landing)
  }
  return hazards
}

/** The descents outside the machine's travel, as far as its kit gives it. */
export function outOfTravel(run: CornerRun, z: number, travel: BedTravel) {
  const [lowX, lowY] = travel.origin
  return run.descents.flatMap((descent): ReachHazard[] => {
    const within =
      descent[0] >= lowX &&
      descent[1] >= lowY &&
      descent[0] <= lowX + travel.size[0] &&
      descent[1] <= lowY + travel.size[1]
    if (within) return []
    return [
      {
        kind: "out-of-travel",
        blocking: false,
        at: [descent[0], descent[1], z],
      },
    ]
  })
}

/** A plate's Outside corner, the piece it probes, and what in its run could hit something. */
export type OperationReach = {
  readonly operationId: string
  readonly piece: string
  readonly hazards: readonly ReachHazard[]
}

/**
 * What could break the probe in each of `plate`'s Outside corners that start from a stored
 * anchor, among the other plates on the bed (`plates`, their stock and fixtures) and the plate's
 * own stock and fixtures: the piece it probes is the tallest of them under its start, or else the
 * stock. A corner from
 * the probe position, whose start is wherever the probe is, without its probe's ball in the
 * library (`tools`), or on a machine whose kit does not say where its corners come down, is not
 * checked.
 */
export function plateReach(
  plate: Plate,
  plates: readonly Plate[],
  tools: readonly Tool[]
): OperationReach[] {
  const anchors = plate.setup.anchors
  const kit = kitForPlate(plate)
  // Stryker disable next-line OptionalChaining -- the only kit (Z1) has probing
  const descents = kit.probing?.cornerDescents
  // Stryker disable next-line ConditionalExpression,LogicalOperator -- without anchors no start is anchored, so nothing is checked either way
  if (!anchors || !descents) return []
  const own = stockBox(plate)
  const pieces: Solid[] = [
    ...(own ? [{ name: STOCK, ...own }] : []),
    ...fixtureSolids(plate.setup.fixtures),
  ]
  const elsewhere = plates.flatMap((other, index): Solid[] => {
    if (other.id === plate.id) return []
    const box = stockBox(other)
    return [
      ...(box ? [{ name: plateLabel(other, index), ...box }] : []),
      ...fixtureSolids(other.setup.fixtures),
    ]
  })
  const travel: BedTravel = {
    origin: kit.workAreaOrigin,
    size: [kit.workArea[0], kit.workArea[1]],
  }
  return plate.operations.flatMap((operation): OperationReach[] => {
    const { source } = operation
    if (
      // Stryker disable next-line ConditionalExpression,LogicalOperator -- only an origin task has a routine: the next test refuses the others too
      source.kind !== "probing" ||
      // Stryker disable next-line ConditionalExpression -- as above
      source.task !== "origin" ||
      source.params.routine !== "outside-corner"
    )
      return []
    const start = probingStart({ operation, plate, kit })
    const probeId = boundTools(plate, operation).get(source.probe)
    const ball = tools.find((tool) => tool.id === probeId)?.diameter
    if (start?.kind !== "anchor" || ball === undefined || ball === null)
      return []
    const [x, y] = machineToBed(anchors)(start.machine)
    // Off every piece, the corner is still the stock's: its start is what is wrong.
    const piece =
      pieces
        .filter((solid) => holds(solid, [x, y]))
        .sort((a, b) => b.max[2] - a.max[2])
        .at(0) ?? pieces.at(0)
    if (!piece) return []
    const run: CornerRun = {
      start: [x, y],
      descents: descents([x, y], source.params.corner, source.params.distance),
      depth: source.params.depth,
      ball,
    }
    const others = pieces.filter((solid) => solid !== piece)
    const hazards = [
      ...cornerHazards(run, piece, others, elsewhere),
      ...outOfTravel(run, piece.max[2] - run.depth, travel),
    ]
    if (!hazards.length) return []
    return [{ operationId: operation.id, piece: piece.name, hazards }]
  })
}
