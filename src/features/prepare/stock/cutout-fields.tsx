import { useId, useState } from "react"
import { useForm } from "@tanstack/react-form"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { STOCK_CUTOUT_LIMIT, StockSchema } from "@/domain/stock/stock"
import type { Stock, StockCutout } from "@/domain/stock/stock"

const FIELDS = [
  { key: "x", label: "X from stock corner" },
  { key: "y", label: "Y from stock corner" },
  { key: "width", label: "Width" },
  { key: "depth", label: "Depth" },
] as const

/** One draft cut, committed only when the entire stock remains valid. */
function CutoutForm({
  cut,
  disabled,
  onSave,
  onRemove,
}: {
  cut: StockCutout
  disabled?: boolean
  onSave: (cut: StockCutout) => string | null
  onRemove?: () => void
}) {
  const id = useId()
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    defaultValues: cut,
    onSubmit: ({ value }) => setError(onSave(value)),
  })
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      noValidate
    >
      <FieldGroup className="grid grid-cols-2 gap-2">
        {FIELDS.map(({ key, label }) => (
          <form.Field key={key} name={key}>
            {(field) => (
              <Field data-invalid={!!error}>
                <FieldLabel htmlFor={`${id}-${key}`}>{label} (mm)</FieldLabel>
                <Input
                  id={`${id}-${key}`}
                  type="number"
                  step="any"
                  className="font-numeric"
                  disabled={disabled}
                  aria-invalid={!!error}
                  value={
                    Number.isNaN(field.state.value) ? "" : field.state.value
                  }
                  onBlur={field.handleBlur}
                  onChange={(event) =>
                    field.handleChange(event.currentTarget.valueAsNumber)
                  }
                />
              </Field>
            )}
          </form.Field>
        ))}
      </FieldGroup>
      {error && <FieldError>{error}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={disabled}>
          {onRemove ? "Save cut-out" : "Add cut-out"}
        </Button>
        {onRemove && (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={onRemove}
          >
            Remove cut-out
          </Button>
        )}
      </div>
    </form>
  )
}

/** Shared by the inspector and stock dialog; only complete, valid cuts are saved. */
export function CutoutFields({
  stock,
  disabled,
  onChange,
}: {
  stock: Stock
  disabled?: boolean
  onChange: (stock: Stock) => void
}) {
  const cuts = stock.cutouts ?? []
  const [adding, setAdding] = useState(false)
  const save = (cutouts: StockCutout[]) => {
    const next = { ...stock, cutouts: cutouts.length ? cutouts : undefined }
    const result = StockSchema.safeParse(next)
    if (!result.success)
      return result.error.issues[0]?.message ?? "The cut-out is invalid."
    onChange(result.data)
    return null
  }
  return (
    <FieldSet>
      <FieldLegend>Through-cutouts</FieldLegend>
      {cuts.map((cut, index) => (
        <CutoutForm
          key={`${index}:${JSON.stringify(cut)}`}
          cut={cut}
          disabled={disabled}
          onSave={(value) =>
            save(cuts.map((item, i) => (i === index ? value : item)))
          }
          onRemove={() => save(cuts.filter((_, i) => i !== index))}
        />
      ))}
      {adding ? (
        <CutoutForm
          cut={{ x: 0, y: 0, width: stock.width / 2, depth: stock.depth / 2 }}
          disabled={disabled || cuts.length >= STOCK_CUTOUT_LIMIT}
          onSave={(value) => {
            const error = save([...cuts, value])
            if (!error) setAdding(false)
            return error
          }}
        />
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={disabled || cuts.length >= STOCK_CUTOUT_LIMIT}
          onClick={() => setAdding(true)}
        >
          Add cut-out
        </Button>
      )}
    </FieldSet>
  )
}
