import { useQuery } from "@tanstack/react-query"
import type { Plate } from "@/domain/plate/plate"
import type { Tool } from "@/domain/tools/tool"
import type { ConnectedDevice } from "@/machine/contract"
import type { PanelJob, PanelJobTool } from "@/platform/contract/fillapanel"
import { useHost } from "@/platform/host-context"
import { useMachineHost } from "@/platform/machine"

/**
 * The panel attached to the connected machine: the address the connection goes through, or a
 * panel announcing itself for the same machine on the network while the connection goes to
 * the machine's own address.
 */
export function usePanelHost(device: ConnectedDevice | null): string | null {
  const machine = useMachineHost()
  const direct =
    device !== null && device.transport !== "serial" && !device.bridge
  const nearby = useQuery({
    queryKey: ["fillaPanel", "nearby", device?.name ?? ""],
    queryFn: () => machine.discover(),
    enabled: direct,
    staleTime: 60_000,
    retry: false,
  })
  if (!device || device.transport === "serial") return null
  if (device.bridge?.product === "FillaPanel") return device.host
  return (
    nearby.data?.find(
      (found) =>
        found.bridge?.product === "FillaPanel" && found.name === device.name
    )?.host ?? null
  )
}

const positive = (value: number | null | undefined) =>
  value !== null && value !== undefined && value > 0 ? value : undefined

/** A tool as the panel draws it: its name, kind and the sizes its drawing needs. */
function panelTool(number: number, tool: Tool): PanelJobTool {
  const { geometry } = tool
  const taper = positive(geometry.taperAngle)
  const tipAngle =
    positive(geometry.pointAngle) ??
    (taper === undefined ? undefined : taper * 2)
  return {
    number,
    name: tool.name.slice(0, 64),
    kind: tool.kind.slice(0, 40),
    diameter: Math.min(tool.diameter ?? 0, 200),
    fluteLength: positive(geometry.fluteLength),
    shankDiameter: positive(geometry.shankDiameter),
    tipAngle: tipAngle === undefined ? undefined : Math.min(tipAngle, 180),
    tipDiameter: positive(geometry.tipDiameter),
    flutes:
      tool.flutes !== null && tool.flutes >= 1 && tool.flutes <= 12
        ? tool.flutes
        : undefined,
    coating: tool.coating?.slice(0, 32) ?? undefined,
  }
}

/** The run's title and the plate's numbered tools, for the panel's screen. */
export function panelJob(
  plate: Plate,
  title: string,
  library: readonly Tool[]
): PanelJob {
  const tools = plate.tools.flatMap(({ number, toolId }) => {
    const tool = library.find(({ id }) => id === toolId)
    return number === null || !tool ? [] : [panelTool(number, tool)]
  })
  return { title: title.slice(0, 63), tools: tools.slice(0, 32) }
}

/**
 * Tells the machine's panel what a run is called and which tools it uses, so the panel names
 * the bit in the spindle and draws it. Without a panel it does nothing; a panel that cannot be
 * reached only leaves its screen showing tool numbers, so the run never waits for it.
 */
export function useDescribeJobToPanel(device: ConnectedDevice | null) {
  const host = usePanelHost(device)
  const panel = useHost().fillaPanel
  return (plate: Plate, title: string, library: readonly Tool[]) => {
    if (!host) return
    void panel
      .describeJob(host, panelJob(plate, title, library))
      .catch(() => undefined)
  }
}
