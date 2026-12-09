import { useId, useMemo } from "react"
import type { ReactNode } from "react"
import { cn } from "cn"
import { bitDrawing } from "@/domain/tools/bit-drawing"
import type {
  BitDrawingSource,
  BitOutline,
  BitPaint,
  BitPart,
  BitStop,
  BitStroke,
} from "@/domain/tools/bit-drawing"

type Style = {
  fill?: string
  fillOpacity?: number
  stroke?: string
  strokeWidth?: number
  strokeOpacity?: number
}

function Outline({ outline, style }: { outline: BitOutline; style: Style }) {
  switch (outline.type) {
    case "rect":
      return (
        <rect
          x={outline.x}
          y={outline.y}
          width={outline.width}
          height={outline.height}
          rx={outline.radius}
          {...style}
        />
      )
    case "polygon":
      return (
        <polygon
          points={outline.points.map(([x, y]) => `${x},${y}`).join(" ")}
          strokeLinejoin="round"
          {...style}
        />
      )
    case "polyline":
      return (
        <polyline
          points={outline.points.map(([x, y]) => `${x},${y}`).join(" ")}
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
          {...style}
        />
      )
    case "path":
      return <path d={outline.d} {...style} />
    case "line":
      return (
        <line
          x1={outline.from[0]}
          y1={outline.from[1]}
          x2={outline.to[0]}
          y2={outline.to[1]}
          strokeLinecap="round"
          {...style}
        />
      )
    case "circle":
      return <circle cx={outline.cx} cy={outline.cy} r={outline.r} {...style} />
  }
}

const stops = (list: readonly BitStop[]) =>
  list.map(([offset, color, opacity], index) => (
    <stop key={index} offset={offset} stopColor={color} stopOpacity={opacity} />
  ))

/** The gradient a paint needs, if any, with the id `id`. */
function Gradient({ paint, id }: { paint: BitPaint; id: string }) {
  if (paint.type === "linear" && paint.span)
    return (
      <linearGradient
        id={id}
        gradientUnits="userSpaceOnUse"
        x1={paint.span[0]}
        y1={0}
        x2={paint.span[1]}
        y2={0}
      >
        {stops(paint.stops)}
      </linearGradient>
    )
  if (paint.type === "linear")
    return (
      <linearGradient
        id={id}
        x1={0}
        y1={0}
        x2={paint.vertical ? 0 : 1}
        y2={paint.vertical ? 1 : 0}
      >
        {stops(paint.stops)}
      </linearGradient>
    )
  if (paint.type === "radial")
    return (
      <radialGradient id={id} cx={paint.cx} cy={paint.cy} r={paint.r}>
        {stops(paint.stops)}
      </radialGradient>
    )
  return null
}

function fillStyle(paint: BitPaint | undefined, id: string): Style {
  if (!paint) return { fill: "none" }
  if (paint.type === "solid")
    return { fill: paint.color, fillOpacity: paint.opacity }
  return { fill: `url(#${id})` }
}

/** A stroke's style; a gradient stroke is painted with the gradient `id`. */
function strokeStyle(stroke: BitStroke | undefined, id = ""): Style {
  if (!stroke) return {}
  return {
    stroke: stroke.gradient ? `url(#${id})` : stroke.color,
    strokeWidth: stroke.width,
    strokeOpacity: stroke.opacity,
  }
}

/** The parts' SVG, with the gradients and clips they need, ids starting with `prefix`. */
function renderParts(
  parts: readonly BitPart[],
  prefix: string
): { defs: ReactNode[]; shapes: ReactNode[] } {
  const defs: ReactNode[] = []
  const shapes: ReactNode[] = []
  parts.forEach((part, index) => {
    const id = `${prefix}-${index}`
    if (part.type === "clip") {
      const inner = renderParts(part.parts, id)
      defs.push(
        <clipPath key={id} id={id}>
          <Outline outline={part.clip} style={{}} />
        </clipPath>,
        ...inner.defs
      )
      shapes.push(
        <g key={id} clipPath={`url(#${id})`}>
          {inner.shapes}
        </g>
      )
      return
    }
    const strokeId = `${id}-stroke`
    if (part.fill) defs.push(<Gradient key={id} paint={part.fill} id={id} />)
    if (part.stroke?.gradient)
      defs.push(
        <Gradient key={strokeId} paint={part.stroke.gradient} id={strokeId} />
      )
    shapes.push(
      <Outline
        key={id}
        outline={part.shape}
        style={{
          ...fillStyle(part.fill, id),
          ...strokeStyle(part.stroke, strokeId),
        }}
      />
    )
  })
  return { defs, shapes }
}

/**
 * The tool as {@link bitDrawing} draws it: a cutter's side view, tip down, in its metal and
 * coating, a laser module from the front, or a probe; nothing for a tool it draws none for.
 */
export function BitDrawing({
  tool,
  width,
  height,
  className,
}: {
  tool: BitDrawingSource
  /** The box's size in CSS pixels; `className` gives the element the same size. */
  width: number
  height: number
  className?: string
}) {
  // Ids in url(#…) references keep to letters, digits and hyphens.
  const prefix = `bit-${useId().replace(/[^\w-]/g, "")}`
  const { kind, diameter, name, flutes, coating, probe, geometry } = tool
  const drawing = useMemo(
    () =>
      bitDrawing(
        { kind, diameter, name, flutes, coating, probe, geometry },
        width,
        height
      ),
    [kind, diameter, name, flutes, coating, probe, geometry, width, height]
  )
  if (!drawing) return null
  const { defs, shapes } = renderParts(drawing.parts, prefix)
  const silhouette = strokeStyle(drawing.silhouetteStroke)
  return (
    <svg
      className={cn("shrink-0", className)}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden="true"
    >
      <defs>{defs}</defs>
      <g>
        {drawing.silhouette.map((outline, index) => (
          <Outline
            key={index}
            outline={outline}
            style={{ ...silhouette, fill: "none" }}
          />
        ))}
      </g>
      {shapes}
    </svg>
  )
}
