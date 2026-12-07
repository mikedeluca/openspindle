import { useMemo } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import {
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Item, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item"
import { useWorkspace } from "@/app/workspace/workspace-context"
import { stockPlacementViolations } from "@/domain/design-rules/stock-placement-rules"
import { keyDiagnostics } from "@/domain/diagnostics"
import { operationLabel } from "@/domain/operations/operation-label"
import { boardFit, boardSides, worksBack } from "@/domain/pcb/board-steps"
import { pcbFlipAxis } from "@/domain/pcb/dowel-points"
import type { Plate } from "@/domain/plate/plate"
import { DiagnosticsList } from "@/features/prepare/inspector/diagnostics-list"
import { PlateStockPanel } from "@/features/prepare/inspector/plate-setup-panel"
import { ImporterView } from "../importer"

/** The blank left round the board that holds it and leaves room for the pins, mm. */
const MARGIN = { least: 5, most: 10 } as const

const mm = (value: number) => value.toFixed(1)

const SIDES = {
  front: "Front",
  back: "Back",
  both: "Front and back",
} as const

/** The stock placement rules' findings for the plate, as Checks reports them. */
function usePlacementFindings(plate: Plate) {
  const settings = useWorkspace((state) => state.ruleSettings)
  return useMemo(
    () => keyDiagnostics(stockPlacementViolations(plate, settings)),
    [plate, settings]
  )
}

/** How the board sits on the blank: its size, and the margin left round it. */
function BoardFitLine({ plate }: { plate: Plate }) {
  const fit = boardFit(plate)
  if (!fit)
    return (
      <FieldDescription>
        Leave {MARGIN.least}–{MARGIN.most} mm of blank round the board&apos;s
        outline; the margin shows once the outline is generated.
      </FieldDescription>
    )
  const [width, depth] = fit.board
  const tight = fit.margin < MARGIN.least
  const text = (
    <>
      Board <span className="font-numeric">{mm(width)}</span> ×{" "}
      <span className="font-numeric">{mm(depth)}</span> mm, with{" "}
      <span className="font-numeric">{mm(Math.max(0, fit.margin))}</span> mm of
      blank on its narrowest side. Leave {MARGIN.least}–{MARGIN.most} mm round
      the outline.
    </>
  )
  if (!tight) return <FieldDescription>{text}</FieldDescription>
  return (
    <Alert variant="warning">
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

/**
 * The board: first the blank (its size and place on the bed, how the board sits on it, and what
 * the stock placement rules find), then its PCB files (each opens at its step), which sides they
 * make and the flip axis, and more files to import: a drop zone before the first, then an Add
 * files button.
 */
export function BoardPanel({
  plate,
  onOperation,
}: {
  plate: Plate
  onOperation: (operationId: string) => void
}) {
  const files = plate.operations.filter(({ source }) => source.kind === "pcb")
  const sides = boardSides(plate)
  const axis = pcbFlipAxis(plate)
  const findings = usePlacementFindings(plate)
  return (
    <FieldGroup className="gap-6">
      <FieldSet>
        <FieldLegend>Blank</FieldLegend>
        <BoardFitLine plate={plate} />
        <DiagnosticsList plate={plate} diagnostics={findings} />
        <PlateStockPanel plate={plate} />
      </FieldSet>
      <FieldSet>
        <FieldLegend>PCB files</FieldLegend>
        {sides && (
          <FieldDescription>
            {SIDES[sides]}
            {axis !== null && (
              <>
                {" "}
                · back flipped about X{" "}
                <span className="font-numeric">{axis}</span> mm
              </>
            )}
          </FieldDescription>
        )}
        {files.length > 0 && (
          <ItemGroup aria-label="PCB files" className="gap-1">
            {files.map((operation) => (
              <div key={operation.id} role="listitem">
                <Item
                  size="xs"
                  variant="outline"
                  render={
                    <button
                      type="button"
                      onClick={() => onOperation(operation.id)}
                    />
                  }
                >
                  <ItemContent className="min-w-0">
                    <ItemTitle className="w-full">
                      <span
                        className="min-w-0 flex-1 truncate text-left"
                        title={operation.name}
                      >
                        {operationLabel(operation)}
                      </span>
                      <Badge variant="outline">
                        {worksBack(operation) ? "Back" : "Front"}
                      </Badge>
                    </ItemTitle>
                  </ItemContent>
                </Item>
              </div>
            ))}
          </ItemGroup>
        )}
        <ImporterView
          plateId={plate.id}
          compact={files.length > 0}
          onClose={() => {}}
        />
      </FieldSet>
    </FieldGroup>
  )
}

/** How many problems the board has: what the stock placement rules find. */
export function useBoardProblems(plate: Plate | null) {
  const settings = useWorkspace((state) => state.ruleSettings)
  return useMemo(
    () => (plate ? stockPlacementViolations(plate, settings).length : 0),
    [plate, settings]
  )
}
