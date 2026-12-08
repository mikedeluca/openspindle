import { useId } from "react"
import { useForm } from "@tanstack/react-form"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { AppDialog } from "@/features/shell/app-dialog"
import { PanelWifiSchema } from "@/platform/contract/fillapanel"
import {
  useFillaPanelRequest,
  useFillaPanelStatus,
} from "@/platform/fillapanel"

/**
 * The panel's own Wi-Fi network, set on the panel through its API. It never touches the
 * machine's network; the panel refuses while its machine works.
 */
export function FillaPanelWifiDialog({
  host,
  onClose,
}: {
  host: string
  onClose: () => void
}) {
  const id = useId()
  const info = useFillaPanelStatus(host).data?.info ?? null
  const request = useFillaPanelRequest(host)
  const form = useForm({
    defaultValues: { ssid: info?.network.wifi.ssid ?? "", password: "" },
    validators: { onSubmit: PanelWifiSchema },
    onSubmit: ({ value }) =>
      request.mutate(
        { kind: "setWifi", wifi: value },
        {
          onSuccess: (result) => {
            if (result.ok) onClose()
          },
        }
      ),
  })
  const refusal = request.data && !request.data.ok ? request.data.message : null
  return (
    <AppDialog
      title="Panel Wi-Fi"
      description={`The Wi-Fi network ${info?.id ?? host} joins. Leave the network name empty to forget it.`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void form.handleSubmit()
        }}
      >
        <FieldGroup>
          <form.Field name="ssid">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={`${id}-ssid`}>Network name</FieldLabel>
                <Input
                  id={`${id}-ssid`}
                  autoComplete="off"
                  spellCheck={false}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
          <form.Field name="password">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
                <Input
                  id={`${id}-password`}
                  type="password"
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
          {info && !info.idle.ok && (
            <FieldDescription>
              {info.idle.reason ?? "The panel is busy."}
            </FieldDescription>
          )}
          {refusal && <FieldError role="alert">{refusal}</FieldError>}
          {request.error && (
            <FieldError role="alert">{request.error.message}</FieldError>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={request.isPending || (info !== null && !info.idle.ok)}
            >
              {request.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </FieldGroup>
      </form>
    </AppDialog>
  )
}
