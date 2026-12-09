import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { AppDialog } from "@/features/shell/app-dialog"
import { useHost } from "@/platform/host-context"

/** The most log text the dialog keeps; older text is dropped from the top. */
const KEPT_CHARACTERS = 512 * 1024
const POLL_MS = 1000
/** Within this many pixels of the end counts as at the end: following resumes. */
const END_SLACK = 24

function keepTail(text: string): string {
  if (text.length <= KEPT_CHARACTERS) return text
  const tail = text.slice(-KEPT_CHARACTERS)
  const line = tail.indexOf("\n")
  return line < 0 ? tail : tail.slice(line + 1)
}

/**
 * A FillaPanel's recent log, read through the main process about once a second while the
 * dialog is open. It follows the end until the user scrolls up, and marks text the panel
 * overwrote before it was read.
 */
export function FillaPanelLogDialog({
  host,
  onClose,
}: {
  host: string
  onClose: () => void
}) {
  const { fillaPanel, files } = useHost()
  const [text, setText] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const box = useRef<HTMLPreElement>(null)
  const follow = useRef(true)

  useEffect(() => {
    const run = { stopped: false }
    const live = () => !run.stopped
    let since = 0
    let started = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const log = await fillaPanel.log(host, since)
        if (!live()) return
        let chunk = log.text
        if (started && log.next < since) {
          // The panel restarted: its offsets begin again.
          chunk = `\n[… the panel restarted …]\n${chunk}`
        } else if (started && since < log.first)
          chunk = `\n[… ${log.first - since} bytes overwritten …]\n${chunk}`
        started = true
        since = log.next
        if (chunk) setText((previous) => keepTail(previous + chunk))
        setError(null)
      } catch (failure) {
        if (!live()) return
        setError(failure instanceof Error ? failure.message : String(failure))
      }
      if (live()) timer = setTimeout(() => void poll(), POLL_MS)
    }
    void poll()
    return () => {
      run.stopped = true
      clearTimeout(timer)
    }
  }, [fillaPanel, host])

  useLayoutEffect(() => {
    const element = box.current
    if (element && follow.current) element.scrollTop = element.scrollHeight
  }, [text])

  const save = async () => {
    setSaved(null)
    try {
      const result = await files.save({
        kind: "log",
        suggestedName: `fillapanel-${host.replaceAll(".", "-")}.log`,
        contents: text,
      })
      if (result.status === "saved") setSaved(`Saved ${result.fileName}.`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <AppDialog
      title="Panel log"
      description={`The recent log of the FillaPanel at ${host}.`}
      width="wide"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="outline"
            disabled={!text}
            onClick={() => void navigator.clipboard.writeText(text)}
          >
            Copy
          </Button>
          <Button
            variant="outline"
            disabled={!text}
            onClick={() => void save()}
          >
            Save…
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <pre
        ref={box}
        className="h-[55vh] overflow-auto rounded-md border p-2 font-mono text-xs whitespace-pre-wrap"
        onScroll={(event) => {
          const element = event.currentTarget
          follow.current =
            element.scrollHeight - element.scrollTop - element.clientHeight <=
            END_SLACK
        }}
      >
        {text || "Reading the log…"}
      </pre>
      {error && <FieldError role="alert">{error}</FieldError>}
      {saved && <p className="text-sm text-muted-foreground">{saved}</p>}
    </AppDialog>
  )
}
