import { useMemo } from "react"
import { useWorkspace } from "@/app/workspace/workspace-context"
import { plateReach } from "@/domain/probing/tasks/origin/reach"
import type { OperationReach } from "@/domain/probing/tasks/origin/reach"
import type { Plate } from "@/domain/plate/plate"

/**
 * What could break the probe in the plate's Outside corners, among every plate on the bed and
 * the tool library's probes (`plateReach`); none without a plate.
 */
export function useProbeReach(plate: Plate | null): OperationReach[] {
  const plates = useWorkspace((state) => state.plates)
  const tools = useWorkspace((state) => state.tools)
  return useMemo(
    () => (plate ? plateReach(plate, plates, tools) : []),
    [plate, plates, tools]
  )
}
