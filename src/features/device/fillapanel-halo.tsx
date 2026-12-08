import { useEffect, useRef } from "react"
import type { ReactNode } from "react"
import { cn } from "cn"
import type { PanelHalo } from "@/platform/contract/fillapanel"

const BREATHE_MS = 2500
const CHASE_STEP_MS = 50
const CHASE_TAIL = 6
const BLINK_MS = 250

type Light = { readonly color: string; readonly level: number }

/**
 * Each LED's color and level at a time, as the panel's halo.c renders the pattern: solid,
 * breathe (0.15 to 1 on a cosine, 2.5 s), chase (head one LED per 50 ms, 6-LED tail weighted
 * (6 − d) / 6), blink (250 ms on, 250 ms off), split (first half color, second half color2).
 */
export function haloLights(halo: PanelHalo, time: number): Light[] {
  const count = halo.leds
  const scale = halo.brightness / 100
  const all = (level: number) =>
    Array.from({ length: count }, () => ({
      color: halo.color,
      level: level * scale,
    }))
  switch (halo.pattern) {
    case "off":
      return all(0)
    case "solid":
      return all(1)
    case "breathe":
      return all(
        0.15 + 0.85 * 0.5 * (1 - Math.cos((2 * Math.PI * time) / BREATHE_MS))
      )
    case "blink":
      return all(Math.floor(time / BLINK_MS) % 2 === 0 ? 1 : 0)
    case "chase": {
      const head = Math.floor(time / CHASE_STEP_MS) % count
      return Array.from({ length: count }, (_, index) => {
        const behind = (head - index + count) % count
        const level =
          behind < CHASE_TAIL ? (CHASE_TAIL - behind) / CHASE_TAIL : 0
        return { color: halo.color, level: level * scale }
      })
    }
    case "split":
      return Array.from({ length: count }, (_, index) => ({
        color: index < count / 2 ? halo.color : halo.color2,
        level: scale,
      }))
  }
}

/** Where LED i sits, in percent of the box: clockwise from the top centre. */
function place(index: number, count: number, shape: "circle" | "frame") {
  const turn = index / count
  if (shape === "circle") {
    const angle = 2 * Math.PI * turn - Math.PI / 2
    return { left: 50 + 50 * Math.cos(angle), top: 50 + 50 * Math.sin(angle) }
  }
  // Around an 800 × 480 (5 : 3) screen: along the rectangle's edge from the top centre.
  const width = 5
  const height = 3
  let along = (turn * 2 * (width + height) + width / 2) % (2 * (width + height))
  if (along < width) return { left: (along / width) * 100, top: 0 }
  along -= width
  if (along < height) return { left: 100, top: (along / height) * 100 }
  along -= height
  if (along < width) return { left: 100 - (along / width) * 100, top: 100 }
  along -= width
  return { left: 0, top: 100 - (along / height) * 100 }
}

function paint(element: HTMLElement, light: Light, glow: number) {
  element.style.backgroundColor = light.color
  element.style.opacity = String(0.08 + 0.92 * light.level)
  element.style.boxShadow =
    light.level > 0 ? `0 0 ${glow * light.level}px ${light.color}` : "none"
}

/**
 * The panel's LED ring, drawn as its LEDs and animated in the page as the panel animates it,
 * from the pattern and colors its /info reports. Still where the user prefers reduced motion;
 * animated only while the page is visible.
 *
 * LED 0's place on the physical ring is not confirmed: it is drawn at the top, and the LEDs
 * go clockwise from there.
 */
export function FillaPanelHalo({
  halo,
  shape,
  className,
  children,
}: {
  halo: PanelHalo
  shape: "circle" | "frame"
  className?: string
  children?: ReactNode
}) {
  const leds = useRef<(HTMLSpanElement | null)[]>([])
  const glow = shape === "frame" ? 10 : 3
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)")
    const draw = (time: number) => {
      const lights = haloLights(halo, time)
      leds.current.forEach((element, index) => {
        const light = lights.at(index)
        if (element && light) paint(element, light, glow)
      })
    }
    // Still: the pattern's brightest moment.
    const stillTime = halo.pattern === "breathe" ? BREATHE_MS / 2 : 0
    let frame = 0
    const tick = (time: number) => {
      draw(time)
      frame = requestAnimationFrame(tick)
    }
    const animated = () =>
      !still.matches &&
      !document.hidden &&
      ["breathe", "chase", "blink"].includes(halo.pattern)
    const start = () => {
      cancelAnimationFrame(frame)
      if (animated()) frame = requestAnimationFrame(tick)
      else draw(stillTime)
    }
    start()
    document.addEventListener("visibilitychange", start)
    still.addEventListener("change", start)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener("visibilitychange", start)
      still.removeEventListener("change", start)
    }
  }, [halo, glow])
  const size = shape === "frame" ? "size-3" : "size-1"
  // LED centres sit this far inside the box: in the frame's padding, around its content.
  const inset = shape === "frame" ? 8 : 2
  return (
    <span
      role="img"
      aria-label={`Panel ring: ${halo.pattern}`}
      className={cn("relative inline-block", className)}
    >
      {children}
      {Array.from({ length: halo.leds }, (_, index) => {
        const { left, top } = place(index, halo.leds, shape)
        return (
          <span
            key={index}
            ref={(element) => {
              leds.current[index] = element
            }}
            className={cn(
              "absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted",
              size
            )}
            style={{
              left: `calc(${inset}px + (100% - ${2 * inset}px) * ${left / 100})`,
              top: `calc(${inset}px + (100% - ${2 * inset}px) * ${top / 100})`,
            }}
          />
        )
      })}
    </span>
  )
}
