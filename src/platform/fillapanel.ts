import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { FillaPanelHost } from "./host"
import type { PanelActionResult, PanelWifi } from "./contract/fillapanel"
import { useHost } from "./host-context"

export const fillaPanelKeys = {
  status: (host: string) => ["fillaPanel", "status", host] as const,
}

/** A panel's information, read again every few seconds while shown. */
export function useFillaPanelStatus(host: string | null) {
  const panel = useHost().fillaPanel
  return useQuery({
    queryKey: fillaPanelKeys.status(host ?? ""),
    queryFn: () => panel.status(host ?? ""),
    enabled: host !== null,
    refetchInterval: 3000,
    retry: false,
  })
}

/** What the user asks a panel to do. */
export type PanelRequest =
  | { readonly kind: "setToken"; readonly token: string }
  | { readonly kind: "forgetToken" }
  | { readonly kind: "setWifi"; readonly wifi: PanelWifi }
  | { readonly kind: "reboot" }
  | { readonly kind: "updateFirmware" }
  | { readonly kind: "pairGamepad" }
  | { readonly kind: "forgetGamepad" }
  | { readonly kind: "linkGamepad" }

function send(
  panel: Omit<FillaPanelHost, "log" | "screen">,
  host: string,
  request: PanelRequest
): Promise<PanelActionResult> {
  switch (request.kind) {
    case "setToken":
      return panel.setToken(host, request.token)
    case "forgetToken":
      return panel.forgetToken(host)
    case "setWifi":
      return panel.setWifi(host, request.wifi)
    case "reboot":
      return panel.reboot(host)
    case "updateFirmware":
      return panel.updateFirmware(host)
    case "pairGamepad":
      return panel.pairGamepad(host)
    case "forgetGamepad":
      return panel.forgetGamepad(host)
    case "linkGamepad":
      return panel.linkGamepad(host)
  }
}

/** An explicit request to the panel; its answer, a refusal included, is the result. */
export function useFillaPanelRequest(host: string) {
  const panel = useHost().fillaPanel
  const client = useQueryClient()
  return useMutation({
    mutationKey: ["fillaPanel", "request", host],
    mutationFn: (request: PanelRequest) => send(panel, host, request),
    onSettled: () =>
      client.invalidateQueries({ queryKey: fillaPanelKeys.status(host) }),
  })
}
