import { useEffect, useEffectEvent, useRef } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  RemoteGamepadInput,
  RemoteGamepadSettings,
  RemoteGamepadStatus,
} from "./contract/remote-gamepad"
import { REMOTE_GAMEPAD_STALE_MS } from "./contract/remote-gamepad-wire"
import { useHost } from "./host-context"

export const remoteGamepadKeys = {
  status: ["remoteGamepad", "status"] as const,
}

/** The listener's settings, pairing and link, kept current by the main process's events. */
export function useRemoteGamepadStatus() {
  const remote = useHost().remoteGamepad
  const client = useQueryClient()
  useEffect(
    () =>
      remote.subscribe((status) =>
        client.setQueryData(remoteGamepadKeys.status, status)
      ),
    [remote, client]
  )
  return useQuery({
    queryKey: remoteGamepadKeys.status,
    queryFn: () => remote.status(),
    staleTime: Infinity,
  })
}

function useStatusMutation<T>(run: (value: T) => Promise<RemoteGamepadStatus>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: (status) =>
      client.setQueryData(remoteGamepadKeys.status, status),
  })
}

export function useUpdateRemoteGamepad() {
  const remote = useHost().remoteGamepad
  return useStatusMutation((patch: Partial<RemoteGamepadSettings>) =>
    remote.update(patch)
  )
}

export function usePairRemoteGamepad() {
  const remote = useHost().remoteGamepad
  return useStatusMutation(
    ({ panelId, key }: { panelId: string; key: string }) =>
      remote.pair(panelId, key)
  )
}

export function useForgetRemoteGamepad() {
  const remote = useHost().remoteGamepad
  return useStatusMutation(() => remote.forget())
}

/** A remote pad's state as the gamepad poll reads it: the Gamepad API's shape. */
export type RemotePadReading = {
  readonly key: string
  readonly id: string
  readonly mapping: "standard"
  readonly axes: readonly number[]
  readonly buttons: readonly { readonly pressed: boolean }[]
}

const BUTTONS = 17

/**
 * The paired panel's pad for the gamepad poll. A state is used only while it is fresher than
 * REMOTE_GAMEPAD_STALE_MS by this page's clock, so a stalled main process or page reads as
 * the pad gone too, as the main process's own timeout does.
 */
export function useRemoteGamepadFeed(onGone: () => void) {
  const remote = useHost().remoteGamepad
  const latest = useRef<{ input: RemoteGamepadInput; at: number } | null>(null)
  const gone = useEffectEvent(onGone)
  useEffect(() => {
    const stop = remote.watchInput((input) => {
      if (!input.live || !input.pad.connected) {
        const had = latest.current !== null
        latest.current = null
        if (had) gone()
        return
      }
      latest.current = { input, at: performance.now() }
    })
    return () => {
      stop()
      latest.current = null
    }
  }, [remote])
  return {
    /** The live remote pads now: none, or the paired panel's. */
    readings(now: number): RemotePadReading[] {
      const current = latest.current
      if (!current) return []
      if (now - current.at > REMOTE_GAMEPAD_STALE_MS) {
        latest.current = null
        gone()
        return []
      }
      const { panelId, pad } = current.input
      return [
        {
          key: `remote:${panelId}`,
          id: `${pad.name || "Gamepad"} on ${panelId}`,
          mapping: "standard",
          axes: pad.axes,
          buttons: Array.from({ length: BUTTONS }, (_, index) => ({
            pressed: (pad.buttons & (1 << index)) !== 0,
          })),
        },
      ]
    },
    reportArmed: (armed: boolean) => remote.reportArmed(armed),
  }
}
