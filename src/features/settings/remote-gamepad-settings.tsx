import { useId, useState } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import { OptionSelect } from "@/components/option-select"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Hint } from "@/components/workspace/hint"
import type { RemoteGamepadSettings } from "@/platform/contract/remote-gamepad"
import {
  RemoteGamepadKeySchema,
  RemotePanelIdSchema,
} from "@/platform/contract/remote-gamepad-wire"
import {
  useForgetRemoteGamepad,
  usePairRemoteGamepad,
  useRemoteGamepadStatus,
  useUpdateRemoteGamepad,
} from "@/platform/remote-gamepad"

const NETWORK_OPTIONS = [
  { value: "loopback", label: "This computer only" },
  { value: "lan", label: "Local network" },
] as const

const ENABLED_HINT =
  "A gamepad paired to a FillaPanel drives the Jog card's gamepad controls, as a pad on this computer does. You still arm it in the Jog card."
const NETWORK_HINT =
  "Where the panel can reach NuVoxel Machines. A panel on the network needs Local network; only the paired panel's signed messages are accepted."

const PairingSchema = z.object({
  panelId: RemotePanelIdSchema,
  key: RemoteGamepadKeySchema,
})

const PortSchema = z.coerce.number().int().min(1024).max(65_535)

/** Settings › Remote gamepad: the listener and the one panel it accepts. */
export function RemoteGamepadSettings() {
  const id = useId()
  const status = useRemoteGamepadStatus().data
  const update = useUpdateRemoteGamepad()
  const pair = usePairRemoteGamepad()
  const forget = useForgetRemoteGamepad()
  const [port, setPort] = useState<string | null>(null)
  const form = useForm({
    defaultValues: { panelId: "", key: "" },
    validators: { onSubmit: PairingSchema },
    onSubmit: ({ value, formApi }) =>
      pair.mutate(
        { panelId: value.panelId.trim(), key: value.key },
        { onSuccess: () => formApi.reset() }
      ),
  })
  if (!status) return null
  const change = (patch: Partial<RemoteGamepadSettings>) => update.mutate(patch)
  const portText = port ?? String(status.settings.port)
  const portValid = PortSchema.safeParse(portText).success
  let listening = "Off"
  if (status.listening && status.address)
    listening = `Listening on ${status.address}`
  const error =
    (update.error &&
      `This setting could not be saved: ${update.error.message}`) ??
    status.error
  return (
    <FieldGroup>
      <Field orientation="horizontal">
        <FieldLabel htmlFor={`${id}-enabled`}>
          <Hint text={ENABLED_HINT}>Remote gamepad</Hint>
        </FieldLabel>
        <Switch
          id={`${id}-enabled`}
          aria-description={ENABLED_HINT}
          checked={status.settings.enabled}
          onCheckedChange={(enabled) => change({ enabled })}
        />
      </Field>
      <Field orientation="horizontal">
        <FieldLabel htmlFor={`${id}-network`}>
          <Hint text={NETWORK_HINT}>Listen on</Hint>
        </FieldLabel>
        <OptionSelect
          id={`${id}-network`}
          aria-description={NETWORK_HINT}
          className="w-48"
          options={NETWORK_OPTIONS}
          value={status.settings.network}
          onValueChange={(network) => change({ network })}
        />
      </Field>
      <Field orientation="horizontal" data-invalid={!portValid}>
        <FieldLabel htmlFor={`${id}-port`}>UDP port</FieldLabel>
        <Input
          id={`${id}-port`}
          type="number"
          min={1024}
          max={65_535}
          className="w-28 font-numeric"
          value={portText}
          aria-invalid={!portValid}
          onChange={(event) => setPort(event.target.value)}
          onBlur={() => {
            const parsed = PortSchema.safeParse(portText)
            if (parsed.success && parsed.data !== status.settings.port)
              change({ port: parsed.data })
            setPort(null)
          }}
        />
      </Field>
      <FieldDescription role="status">{listening}</FieldDescription>
      {error && <FieldError>{error}</FieldError>}
      {status.pairing ? (
        <Field orientation="horizontal">
          <FieldLabel>Paired panel</FieldLabel>
          <span className="flex items-center gap-2">
            <span className="font-mono text-sm">{status.pairing.panelId}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={forget.isPending}
              onClick={() => forget.mutate()}
            >
              Forget
            </Button>
          </span>
        </Field>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}
        >
          <FieldGroup>
            <FieldDescription>
              Enter the panel ID and pairing key the panel shows, or use Link to
              this app on the Device tab's FillaPanel card.
            </FieldDescription>
            <form.Field name="panelId">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor={`${id}-panel`}>Panel ID</FieldLabel>
                  <Input
                    id={`${id}-panel`}
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono"
                    placeholder="fillapanel-z1p-014433"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-invalid={!field.state.meta.isValid}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.Field>
            <form.Field name="key">
              {(field) => (
                <Field data-invalid={!field.state.meta.isValid}>
                  <FieldLabel htmlFor={`${id}-key`}>Pairing key</FieldLabel>
                  <Input
                    id={`${id}-key`}
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    aria-invalid={!field.state.meta.isValid}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </Field>
              )}
            </form.Field>
            <Button type="submit" disabled={pair.isPending}>
              Pair panel
            </Button>
            {pair.error && <FieldError>{pair.error.message}</FieldError>}
          </FieldGroup>
        </form>
      )}
      {status.pairing && !status.pairing.kept && (
        <FieldDescription>
          This computer cannot encrypt the pairing key, so the pairing lasts
          until NuVoxel Machines quits.
        </FieldDescription>
      )}
    </FieldGroup>
  )
}
