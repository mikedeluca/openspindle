import { useEffect } from "react"
import { toast } from "sonner"
import { useWorkspaceStore } from "@/app/workspace/workspace-context"
import { log } from "@/app/errors/log"
import { formatMillimetres } from "@/domain/geometry/millimetres"
import {
  pendingProbedCorners,
  placeProbedCorners,
  placementMessage,
} from "./probed-stock"
import type { PlacementMessage, ProbedPlacement } from "./probed-stock"
import { useJobView } from "./use-job-view"

/** The probed corners already placed, by job and operation: each is placed once. */
const placed = new Set<string>()

/** What the toast says for a placement's message. */
function placementText(key: PlacementMessage["key"], height: string): string {
  switch (key) {
    case "probe3d.stockPlaced":
      return `The plate's stock is set on the probed corner, ${height} mm thick as measured.`
    case "probe3d.stockPlacedUnmeasured":
      return "The plate's stock is set on the probed corner. Its thickness was not measured: it keeps the one it had."
    case "probe3d.stockNotPlaced":
      return "The stock could not be set on the probed corner."
  }
}

/** Logs a placement and shows its toast (`placementMessage`). */
function report(placement: ProbedPlacement) {
  const { plateId, key } = placement.corner
  // Stryker disable next-line all -- log text and fields
  log.info("probed stock placement", { plateId, key, kind: placement.kind })
  const message = placementMessage(placement)
  if (!message) return
  const height =
    message.height === undefined
      ? ""
      : formatMillimetres(Number(message.height.toFixed(3)))
  const text = placementText(message.key, height)
  // Stryker disable next-line all -- the toast call; which toast is placementMessage's, tested
  toast[message.level](text, { description: message.description })
}

/**
 * Once an Outside corner of this window's job is done, whatever tab shows, its plate's stock takes
 * the place and the thickness the probe found, with the design on it, so the programs run after it
 * start from there (`plate.probedStock`). Renders nothing: mounted once in the workspace layout, it
 * alone follows the machine snapshot.
 */
export function ProbedStockPlacer() {
  const workspace = useWorkspaceStore()
  const pending = pendingProbedCorners(useJobView(), placed)
  useEffect(() => {
    const placements = placeProbedCorners(
      pending,
      placed,
      () => workspace.state.plates,
      (command) => workspace.dispatch(command)
    )
    for (const placement of placements) report(placement)
  }, [pending, workspace])
  return null
}
