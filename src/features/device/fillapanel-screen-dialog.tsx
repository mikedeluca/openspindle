import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { AppDialog } from "@/features/shell/app-dialog"
import { useHost } from "@/platform/host-context"
import { fillaPanelKeys, useFillaPanelStatus } from "@/platform/fillapanel"
import { FillaPanelHalo } from "./fillapanel-halo"

const POLL_MS = 2000

/** The image's pixels as PNG bytes, drawn through a canvas. */
async function pngOf(url: string): Promise<Uint8Array> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement("canvas")
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext("2d")
  if (!context) throw new Error("The picture could not be drawn.")
  context.drawImage(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png")
  )
  if (!blob) throw new Error("The picture could not be made a PNG.")
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * What a FillaPanel's display shows, read through the main process about every 2 s while the
 * dialog is open: one request at a time, stopped on close.
 */
export function FillaPanelScreenDialog({
  host,
  onClose,
}: {
  host: string
  onClose: () => void
}) {
  const { fillaPanel, files } = useHost()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const refresh = useRef<() => void>(() => undefined)
  const halo = useFillaPanelStatus(host).data?.info?.halo
  const client = useQueryClient()

  useEffect(() => {
    const run = { stopped: false }
    const live = () => !run.stopped
    let reading = false
    let current: string | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = async () => {
      if (reading || !live()) return
      reading = true
      clearTimeout(timer)
      try {
        // The ring's pattern is read again with each screen.
        void client.invalidateQueries({
          queryKey: fillaPanelKeys.status(host),
        })
        const screen = await fillaPanel.screen(host)
        if (live()) {
          const next = URL.createObjectURL(
            new Blob([screen.bmp.slice()], { type: "image/bmp" })
          )
          if (current) URL.revokeObjectURL(current)
          current = next
          setUrl(next)
          setError(null)
        }
      } catch (failure) {
        if (live())
          setError(failure instanceof Error ? failure.message : String(failure))
      }
      reading = false
      if (live()) timer = setTimeout(() => void read(), POLL_MS)
    }
    refresh.current = () => void read()
    void read()
    return () => {
      run.stopped = true
      clearTimeout(timer)
      refresh.current = () => undefined
      if (current) URL.revokeObjectURL(current)
    }
  }, [fillaPanel, host, client])

  const save = async () => {
    if (!url) return
    setSaved(null)
    try {
      const result = await files.save({
        kind: "image",
        suggestedName: `fillapanel-${host.replaceAll(".", "-")}-screen.png`,
        contents: await pngOf(url),
      })
      if (result.status === "saved") setSaved(`Saved ${result.fileName}.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const picture = url ? (
    <img
      src={url}
      alt="The panel's screen"
      className="block h-auto w-full rounded-md border [image-rendering:pixelated]"
    />
  ) : (
    <p className="text-sm text-muted-foreground">Reading the screen…</p>
  )
  return (
    <AppDialog
      title="Panel screen"
      description={`What the FillaPanel at ${host} shows now.`}
      width="wide"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={() => refresh.current()}>
            Refresh
          </Button>
          <Button variant="outline" disabled={!url} onClick={() => void save()}>
            Save PNG…
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {halo ? (
        <FillaPanelHalo halo={halo} shape="frame" className="block w-full p-4">
          {picture}
        </FillaPanelHalo>
      ) : (
        picture
      )}
      {error && <FieldError role="alert">{error}</FieldError>}
      {saved && <p className="text-sm text-muted-foreground">{saved}</p>}
    </AppDialog>
  )
}
