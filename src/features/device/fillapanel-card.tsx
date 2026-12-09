import { useId, useState } from "react"
import { useForm } from "@tanstack/react-form"
import { useQuery } from "@tanstack/react-query"
import { PanelTop, TriangleAlert } from "lucide-react"
import { z } from "zod"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ReasonButton } from "@/components/workspace/reason-button"
import { openDialog } from "@/features/shell/dialogs"
import type { ConnectedDevice } from "@/machine/contract"
import { PanelTokenSchema } from "@/platform/contract/fillapanel"
import type { PanelInfo, PanelStatus } from "@/platform/contract/fillapanel"
import type { RemoteGamepadStatus } from "@/platform/contract/remote-gamepad"
import {
  useFillaPanelRequest,
  useFillaPanelStatus,
} from "@/platform/fillapanel"
import type { PanelRequest } from "@/platform/fillapanel"
import {
  useMachineHost,
  useMachineSnapshot,
  useSetRoutePreference,
} from "@/platform/machine"
import { Switch } from "@/components/ui/switch"
import { useRemoteGamepadStatus } from "@/platform/remote-gamepad"
import { ControlCard } from "./device-control-card"
import { FillaPanelHalo } from "./fillapanel-halo"

const TokenFormSchema = z.object({ token: PanelTokenSchema })

/**
 * The panel attached to the connected machine: the address the connection goes through, or a
 * panel announcing itself for the same machine on the network while the connection goes to
 * the machine's own address.
 */
function usePanelHost(device: ConnectedDevice | null): string | null {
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

function uptime(seconds: number): string {
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h`
  return `${Math.floor(seconds / 86_400)} d`
}

/** Where the panel is on the network: its wired and Wi-Fi addresses. */
function networkLine(info: PanelInfo): string {
  const { ethernet, wifi } = info.network
  const parts: string[] = []
  if (ethernet.up) parts.push(`Ethernet ${ethernet.ip ?? "no address"}`)
  else parts.push("Ethernet down")
  if (!wifi.configured) parts.push("Wi-Fi not set up")
  else if (wifi.up) {
    const signal = wifi.rssi === null ? "" : `, ${wifi.rssi} dBm`
    parts.push(`Wi-Fi ${wifi.ssid} ${wifi.ip ?? ""}${signal}`.trim())
  } else parts.push(`Wi-Fi ${wifi.ssid}, not connected`)
  return parts.join(" · ")
}

/** The panel's pad, and whether it drives this Spinnvill. */
function gamepadLine(
  info: PanelInfo,
  remote: RemoteGamepadStatus | undefined
): string {
  const pad = info.gamepad
  if (!pad.supported) {
    return pad.detail
      ? `No gamepad on this panel: ${pad.detail}.`
      : "This panel has no gamepad support."
  }
  const parts: string[] = []
  if (pad.pairing) parts.push("Pairing — hold the pad's pairing button")
  else if (!pad.paired && pad.checked === false)
    parts.push("Bluetooth not checked yet — pair a gamepad to test it")
  else if (!pad.paired) parts.push("No gamepad paired")
  else {
    const battery = pad.battery === null ? "" : `, battery ${pad.battery}%`
    const state = pad.connected ? "connected" : "not connected"
    parts.push(`${pad.paired.name || "Gamepad"} ${state}${battery}`)
  }
  const here =
    remote?.pairing?.panelId === info.id && remote.link.state === "live"
  if (here) parts.push("drives this Spinnvill")
  else if (pad.spinnvill?.linked)
    parts.push(`sends to ${pad.spinnvill.host}:${pad.spinnvill.port}`)
  else if (remote?.pairing?.panelId === info.id)
    parts.push("paired with this Spinnvill, not sending")
  else parts.push("not linked to this Spinnvill")
  return parts.join(" · ")
}

/** Problems worth the user's attention: a machine other than the panel's or the connection's. */
function mismatches(info: PanelInfo, device: ConnectedDevice): string[] {
  const found: string[] = []
  const { machine } = info
  if (machine.pair === "mismatch")
    found.push(
      `The panel is attached to ${machine.name || "a machine"} but paired with ${machine.pairedName}. Accept the new machine on the panel if it is meant to be.`
    )
  if (machine.attached && machine.name && machine.name !== device.name)
    found.push(
      `The panel is attached to ${machine.name}, not to ${device.name}, the machine Spinnvill is connected to.`
    )
  if (!machine.attached) found.push("No machine is attached to the panel.")
  return found
}

function TokenForm({
  send,
  pending,
}: {
  send: (request: PanelRequest) => void
  pending: boolean
}) {
  const id = useId()
  const form = useForm({
    defaultValues: { token: "" },
    validators: { onSubmit: TokenFormSchema },
    onSubmit: ({ value, formApi }) => {
      send({ kind: "setToken", token: value.token })
      formApi.reset()
    },
  })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <form.Field name="token">
        {(field) => (
          <Field data-invalid={!field.state.meta.isValid}>
            <FieldLabel htmlFor={id}>Admin token</FieldLabel>
            <div className="flex gap-2">
              <Input
                id={id}
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                aria-invalid={!field.state.meta.isValid}
              />
              <Button type="submit" variant="outline" disabled={pending}>
                Save
              </Button>
            </div>
            <FieldError errors={field.state.meta.errors} />
          </Field>
        )}
      </form.Field>
    </form>
  )
}

function PanelActions({
  status,
  info,
  send,
  pending,
}: {
  status: PanelStatus
  info: PanelInfo
  send: (request: PanelRequest) => void
  pending: boolean
}) {
  const [confirmReboot, setConfirmReboot] = useState(false)
  // A panel without an admin token is open, as the Z1 is: its changes need none.
  if (info.adminConfigured && !status.hasToken)
    return <TokenForm send={send} pending={pending} />
  const busy = info.idle.ok ? null : (info.idle.reason ?? "The panel is busy.")
  const updating =
    info.system.state === "normal"
      ? null
      : "The panel is updating or restarting."
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <ReasonButton
          label="Wi-Fi"
          variant="outline"
          size="sm"
          reason={busy}
          disabled={pending}
          onClick={() =>
            openDialog({ kind: "fillapanel-wifi", host: status.host })
          }
        >
          Wi-Fi…
        </ReasonButton>
        <ReasonButton
          label="Restart panel"
          variant="outline"
          size="sm"
          reason={busy ?? updating}
          disabled={pending}
          onClick={() => setConfirmReboot(true)}
        >
          Restart panel
        </ReasonButton>
        <ReasonButton
          label="Update firmware"
          variant="outline"
          size="sm"
          reason={busy ?? updating}
          disabled={pending}
          onClick={() => send({ kind: "updateFirmware" })}
        >
          Update firmware…
        </ReasonButton>
        {info.gamepad.supported && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending || info.gamepad.pairing}
            onClick={() => send({ kind: "pairGamepad" })}
          >
            Pair gamepad
          </Button>
        )}
        {info.gamepad.paired && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => send({ kind: "forgetGamepad" })}
          >
            Forget gamepad
          </Button>
        )}
        {info.gamepad.supported && (
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => send({ kind: "linkGamepad" })}
          >
            Link to this Spinnvill
          </Button>
        )}
        {info.adminConfigured && (
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => send({ kind: "forgetToken" })}
          >
            Forget token
          </Button>
        )}
      </div>
      <AlertDialog open={confirmReboot} onOpenChange={setConfirmReboot}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart the panel?</AlertDialogTitle>
            <AlertDialogDescription>
              The panel restarts, which takes a few seconds. A connection to the
              machine through it ends; the machine itself is not touched.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmReboot(false)
                send({ kind: "reboot" })
              }}
            >
              Restart
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/**
 * The FillaPanel attached to the connected machine (docs/fillapanel.md): what it is, the
 * machine it is attached to, its network and gamepad, and the user's requests to the panel.
 * It talks only to the panel's API, never to the machine.
 */
export function FillaPanelCard({ device }: { device: ConnectedDevice | null }) {
  const host = usePanelHost(device)
  const status = useFillaPanelStatus(host)
  const remote = useRemoteGamepadStatus().data
  const request = useFillaPanelRequest(host ?? "")
  const { connection } = useMachineSnapshot()
  const setRoute = useSetRoutePreference()
  const preferId = useId()
  if (!host || !device) return null
  const current = status.data
  const info = current?.info ?? null
  const through = device.transport !== "serial" && device.host === host
  const route = through
    ? "Spinnvill reaches the machine through this panel."
    : `Spinnvill reaches the machine on its own address; the panel is at ${host}.`
  const result = request.data
  return (
    <ControlCard
      title="FillaPanel"
      icon={<PanelTop size={16} />}
      action={
        info && (
          <span className="flex items-center gap-2">
            {info.halo && (
              <FillaPanelHalo
                halo={info.halo}
                shape="circle"
                className="size-5"
              />
            )}
            <Badge variant="secondary" className="font-numeric">
              {info.version}
            </Badge>
          </span>
        )
      }
    >
      {!info && (
        <FieldDescription role="status">
          {current?.error ?? `Reading the panel at ${host}…`}
        </FieldDescription>
      )}
      {info && (
        <>
          <FieldDescription>
            <span className="font-mono">{info.id}</span> · up{" "}
            {uptime(info.uptimeS)} · {route}
          </FieldDescription>
          {connection.routeNote && (
            <Alert variant="warning">
              <TriangleAlert />
              <AlertDescription>{connection.routeNote}</AlertDescription>
            </Alert>
          )}
          <FieldDescription>
            Attached: {info.machine.name || "unknown machine"}
            {info.machine.model && ` (${info.machine.model})`} over{" "}
            {info.machine.link === "usb" ? "USB" : "the network"}
            {info.machine.wifiIp && ` · its Wi-Fi ${info.machine.wifiIp}`}
          </FieldDescription>
          {mismatches(info, device).map((problem) => (
            <Alert key={problem} variant="warning">
              <TriangleAlert />
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          ))}
          <FieldDescription className="font-numeric">
            {networkLine(info)}
          </FieldDescription>
          <FieldDescription>{gamepadLine(info, remote)}</FieldDescription>
          {info.system.state !== "normal" && (
            <FieldDescription role="status">
              {info.system.message || info.system.state}
              {info.system.progress >= 0 && ` · ${info.system.progress}%`}
            </FieldDescription>
          )}
          {connection.preferBridge !== null && (
            <Field orientation="horizontal">
              <Switch
                id={preferId}
                checked={connection.preferBridge}
                disabled={setRoute.isPending}
                onCheckedChange={(checked) =>
                  setRoute.mutate({ name: device.name, preferBridge: checked })
                }
              />
              <FieldLabel htmlFor={preferId}>
                Connect through the FillaPanel when available
              </FieldLabel>
            </Field>
          )}
          {connection.preferBridge !== null && (
            <FieldDescription>
              Applies when Spinnvill connects on its own, at launch and after a
              dropped connection, and only while the machine is idle; a route
              chosen in Connect device is kept until you disconnect.
            </FieldDescription>
          )}
          {setRoute.error && (
            <FieldError role="alert">{setRoute.error.message}</FieldError>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => openDialog({ kind: "fillapanel-screen", host })}
            >
              Screen
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => openDialog({ kind: "fillapanel-log", host })}
            >
              Log
            </Button>
          </div>
          {current && (
            <PanelActions
              status={current}
              info={info}
              send={(next) => request.mutate(next)}
              pending={request.isPending}
            />
          )}
        </>
      )}
      {result && !result.ok && (
        <FieldError role="alert">{result.message}</FieldError>
      )}
      {result?.ok && (
        <FieldDescription role="status">{result.message}</FieldDescription>
      )}
      {request.error && (
        <FieldError role="alert">{request.error.message}</FieldError>
      )}
    </ControlCard>
  )
}
