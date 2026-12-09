import type { Tool, ToolGeometry } from "@/domain/tools/tool"

/*
 * A side view of a cutting tool, tip down, with the proportions the machine-side panel draws
 * it at, painted as the metal it is: shaded cylinders, the cutter's coating, helical flutes
 * (a corn bit's knurl), and the end its type cuts with. A laser module is drawn from the
 * front, and a probe as the one of its kind (a 3D touch probe, a wired Z probe or a rod).
 * Built from the tool's type, name and dimensions alone.
 *
 * Pixels of the box it is drawn in, y down. Paints are in fractions of their shape's box.
 */

/** The outline a tool is drawn as. */
export type BitShape = "flat" | "ball" | "drill" | "vbit" | "laser" | "probe"

/** How a probe is drawn: a 3D touch probe, a wired Z probe, or a conductive rod. */
export type ProbeStyle = "touch" | "wired" | "rod"

export type BitPoint = readonly [x: number, y: number]

export type BitOutline =
  | {
      readonly type: "rect"
      readonly x: number
      readonly y: number
      readonly width: number
      readonly height: number
      readonly radius?: number
    }
  | { readonly type: "polygon"; readonly points: readonly BitPoint[] }
  | { readonly type: "polyline"; readonly points: readonly BitPoint[] }
  /** SVG path data. */
  | { readonly type: "path"; readonly d: string }
  | { readonly type: "line"; readonly from: BitPoint; readonly to: BitPoint }
  | {
      readonly type: "circle"
      readonly cx: number
      readonly cy: number
      readonly r: number
    }

/** A gradient stop: offset (0–1), colour and opacity. */
export type BitStop = readonly [offset: number, color: string, opacity?: number]

export type BitPaint =
  | {
      readonly type: "solid"
      readonly color: string
      readonly opacity?: number
    }
  /** Left to right, or top to bottom when `vertical`, across the shape's box. */
  | {
      readonly type: "linear"
      readonly vertical: boolean
      readonly stops: readonly BitStop[]
      /** Across these x pixels of the drawing instead of the shape's box (horizontal only). */
      readonly span?: readonly [from: number, to: number]
    }
  /** Centred at (cx, cy) with radius r, fractions of the shape's box. */
  | {
      readonly type: "radial"
      readonly cx: number
      readonly cy: number
      readonly r: number
      readonly stops: readonly BitStop[]
    }

export type BitStroke = {
  readonly color: string
  /** Paints the stroke instead of `color`. */
  readonly gradient?: BitPaint
  readonly width: number
  readonly opacity: number
}

export type BitPart =
  | {
      readonly type: "shape"
      readonly shape: BitOutline
      readonly fill?: BitPaint
      readonly stroke?: BitStroke
    }
  /** Parts drawn only inside `clip`. */
  | {
      readonly type: "clip"
      readonly clip: BitOutline
      readonly parts: readonly BitPart[]
    }

export type BitDrawing = {
  readonly width: number
  readonly height: number
  /** The silhouette's shapes, stroked under the parts so only their outer edge shows. */
  readonly silhouette: readonly BitOutline[]
  readonly silhouetteStroke: BitStroke
  /** Back to front. */
  readonly parts: readonly BitPart[]
}

/** What a drawing is made from; partial records may omit all but the type and diameter. */
export type BitDrawingSource = Pick<Tool, "kind" | "diameter"> & {
  readonly name?: string
  readonly flutes?: number | null
  readonly coating?: string | null
  readonly probe?: { readonly touch?: string } | null
  readonly geometry?: Partial<
    Pick<
      ToolGeometry,
      | "fluteLength"
      | "shankDiameter"
      | "pointAngle"
      | "taperAngle"
      | "tipDiameter"
    >
  >
}

/** A metal's shades: its edge, its body and its highlight. */
export type Material = {
  readonly dark: string
  readonly mid: string
  readonly light: string
}

/** Physical colours: the metals and coatings, and the laser module's. */
export const BIT_PALETTE = {
  steel: { dark: "#50565d", mid: "#a7aeb5", light: "#f1f3f5" },
  carbide: { dark: "#43484e", mid: "#878d94", light: "#d6dade" },
  tin: { dark: "#6e4f0c", mid: "#c49b22", light: "#f8e48a" },
  blue: { dark: "#16305e", mid: "#3a68b4", light: "#a4c8ff" },
  dlc: { dark: "#0c0a10", mid: "#26212e", light: "#6b5a84" },
  altin: { dark: "#26222c", mid: "#4b4455", light: "#8c8499" },
  nozzle: { dark: "#030303", mid: "#1d1d1d", light: "#5a5a5a" },
  outline: "#000000",
  laserTop: "#2a2a2a",
  laserBottom: "#111111",
  label: "#f5e400",
  ink: "#1a1a1a",
  panel: "#ffffff",
  warning: "#d9c400",
  danger: "#d32f2f",
  beam: "#3b6cff",
  probeBody: "#babec6",
  ruby: { dark: "#5e0819", mid: "#be183c", light: "#f2728e" },
  led: "#5ac86e",
  usb: "#16171a",
  usbTongue: "#9a9ea6",
  screwHole: "#141416",
  wiredFlange: "#aab0ba",
  /** Glossy black paint: a bright highlight over a near-black body. */
  wiredBlock: { dark: "#0a0a0c", mid: "#1e1f23", light: "#62656d" },
  wiredNose: "#b0b4bc",
  contact: "#d6a846",
  gloss: "#6a6c72",
  screwHead: "#5a5d64",
  window: "#9ea2aa",
  windowShadow: "#5c6068",
  cable: "#0e0e10",
  coil: "#24262a",
  coilHighlight: "#6a6d74",
  rod: "#babec6",
  rodBlock: "#282a2e",
  rodStem: "#2c2e32",
  rodCable: "#121214",
  rodCableHighlight: "#5a5c62",
  /** Edges black parts are outlined with so they read on a dark background. */
  blackEdge: "#c8ccd4",
  specular: "#ffffff",
} as const

/** The shank drawn when the record gives none: 1/8 in. */
const DEFAULT_SHANK = 3.175
/** A drill's point angle when the record gives none. */
const DRILL_POINT = 118
/** A V-bit's included angle when the record gives none. */
const VBIT_POINT = 60
/** The angle a shank narrows at down to a smaller cutting diameter, from the axis. */
const NECK_TAPER = 20
/** A laser module's width to its body's height. */
const LASER_ASPECT = 0.78
/** Below this body height, in pixels, a laser module is drawn without its label's details. */
const LASER_DETAIL_HEIGHT = 40
/** Narrower flutes, in pixels, are drawn without grooves. */
const GROOVE_WIDTH = 4

const VBIT_KINDS = ["engrav", "chamfer", "v-bit", "dovetail", "tapered"]

const SILHOUETTE: BitStroke = {
  color: BIT_PALETTE.outline,
  width: 2,
  opacity: 0.35,
}

const positive = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

const radians = (degrees: number) => (degrees * Math.PI) / 180

/** The outline the tool's type draws, or null for a cutter without a diameter. */
export function bitShape(tool: BitDrawingSource): BitShape | null {
  const kind = tool.kind.toLowerCase()
  if (kind.includes("probe")) return "probe"
  if (kind.includes("laser")) return "laser"
  if (positive(tool.diameter) === 0) return null
  if (kind.includes("ball")) return "ball"
  if (kind.includes("drill")) return "drill"
  if (VBIT_KINDS.some((part) => kind.includes(part))) return "vbit"
  return "flat"
}

/** The cutting part's material, from its coating; uncoated carbide without one. */
export function coatingMaterial(coating: string | null | undefined): Material {
  const name = (coating ?? "").toLowerCase()
  if (name.includes("dlc")) return BIT_PALETTE.dlc
  if (name.includes("altin") || name.includes("tialn")) return BIT_PALETTE.altin
  if (name.includes("tin")) return BIT_PALETTE.tin
  if (name.includes("blue")) return BIT_PALETTE.blue
  return BIT_PALETTE.carbide
}

/** A `#rrggbb` colour with its channels multiplied by `factor`, clamped. */
function shade(color: string, factor: number) {
  const channels = [1, 3, 5].map((start) =>
    Math.round(
      clamp(Number.parseInt(color.slice(start, start + 2), 16) * factor, 0, 255)
    )
  )
  return `#${channels.map((value) => value.toString(16).padStart(2, "0")).join("")}`
}

/** The cylinder's lighting: stops across its width, `factor` times the material's shades. */
function cylinderStops(material: Material, factor = 1): BitStop[] {
  return [
    [0, shade(material.dark, factor)],
    [0.2, shade(material.mid, factor)],
    [0.38, shade(material.light, factor)],
    [0.6, shade(material.mid, factor)],
    [1, shade(material.dark, factor)],
  ]
}

/** A round part's shading across its width: dark edges and a highlight left of centre. */
function cylinder(material: Material, vertical = false): BitPaint {
  return { type: "linear", vertical, stops: cylinderStops(material) }
}

/** A flat face shaded along its length, from `from` at the top to `to` at the bottom. */
const along = (from: string, to: string): BitPaint => ({
  type: "linear",
  vertical: true,
  stops: [
    [0, from],
    [1, to],
  ],
})

const solid = (color: string, opacity?: number): BitPaint => ({
  type: "solid",
  color,
  opacity,
})

const part = (
  outline: BitOutline,
  fill?: BitPaint,
  stroke?: BitStroke
): BitPart => ({ type: "shape", shape: outline, fill, stroke })

const polygon = (points: readonly BitPoint[]): BitOutline => ({
  type: "polygon",
  points,
})

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  radius?: number
): BitOutline => ({ type: "rect", x, y, width, height, radius })

const line = (from: BitPoint, to: BitPoint): BitOutline => ({
  type: "line",
  from,
  to,
})

/** The included tip angle: the point angle, or twice the taper's half-angle. */
function tipAngle(geometry: BitDrawingSource["geometry"], shape: BitShape) {
  const given = geometry?.pointAngle ?? positive(geometry?.taperAngle) * 2
  if (given > 0 && given < 170) return given
  return shape === "drill" ? DRILL_POINT : VBIT_POINT
}

/** A trapezoid centred on `cx`, `top` wide at `y` and `bottom` wide at `y + height`. */
function trapezoid(
  cx: number,
  y: number,
  top: number,
  bottom: number,
  height: number
): BitPoint[] {
  return [
    [cx - top / 2, y],
    [cx + top / 2, y],
    [cx + bottom / 2, y + height],
    [cx - bottom / 2, y + height],
  ]
}

/** A rectangle whose bottom is a semicircle as wide as it. */
function roundedEnd(x: number, y: number, width: number, height: number) {
  const radius = width / 2
  const side = Math.max(height - radius, 0)
  return `M${x},${y}H${x + width}V${y + side}A${radius},${radius} 0 0 1 ${x},${y + side}Z`
}

/** The lower half of a disc. */
function lowerHalfDisc(cx: number, cy: number, radius: number) {
  return `M${cx - radius},${cy}A${radius},${radius} 0 0 0 ${cx + radius},${cy}Z`
}

/** A cone's two faces split down its axis, the left one lit, shaded along its length. */
function facets(
  cx: number,
  y: number,
  top: number,
  bottom: number,
  height: number,
  material: Material
): BitPart[] {
  const left: BitPoint[] = [
    [cx - top / 2, y],
    [cx, y],
    [cx, y + height],
    [cx - bottom / 2, y + height],
  ]
  const right: BitPoint[] = [
    [cx, y],
    [cx + top / 2, y],
    [cx + bottom / 2, y + height],
    [cx, y + height],
  ]
  return [
    part(polygon(left), along(material.light, material.mid)),
    part(polygon(right), along(material.mid, material.dark)),
  ]
}

/** A flute body's box and the material its grooves are cut in. */
type FluteBody = {
  readonly x: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly material: Material
}

/** Groove shading and its leading edge's, times the body's. */
const GROOVE_SHADE = 0.45
const EDGE_SHADE = 1.25

/** An angle wrapped to (−π, π]. */
function wrap(angle: number) {
  const turn = 2 * Math.PI
  const wrapped = angle - turn * Math.ceil((angle - Math.PI) / turn)
  return wrapped <= -Math.PI ? wrapped + turn : wrapped
}

/**
 * Helical flutes down a flute body to `end`, as the panel draws them: a 45° helix per flute,
 * each groove an angular band seen on the front half of the cylinder, shaded darker with the
 * body's lighting, its leading edge a lit line. Sampled every pixel of height; each visible
 * stretch of a groove is one polygon, split where it wraps round or leaves view.
 */
function helix(body: FluteBody, end: number, flutes: number): BitPart[] {
  const { x, top, width, material } = body
  const cr = width / 2
  const cx = x + cr
  const pitch = 2 * Math.PI * cr
  const gw = flutes === 1 ? 0.8 * Math.PI : ((2 * Math.PI) / flutes) * 0.42
  const span = [x, x + width] as const
  const groove: BitPaint = {
    type: "linear",
    vertical: false,
    span,
    stops: cylinderStops(material, GROOVE_SHADE),
  }
  const edge: BitStroke = {
    color: material.light,
    gradient: {
      type: "linear",
      vertical: false,
      span,
      stops: cylinderStops(material, EDGE_SHADE),
    },
    width: clamp(width / 20, 1, 2),
    opacity: 1,
  }
  const half = Math.PI / 2
  const parts: BitPart[] = []
  for (let k = 0; k < flutes; k++) {
    let left: BitPoint[] = []
    let right: BitPoint[] = []
    let lead: BitPoint[] = []
    let previous: number | null = null
    const closeGroove = () => {
      if (left.length > 1)
        parts.push(part(polygon([...left, ...right.reverse()]), groove))
      left = []
      right = []
    }
    const closeEdge = () => {
      if (lead.length > 1)
        parts.push(part({ type: "polyline", points: lead }, undefined, edge))
      lead = []
    }
    for (let y = top; y <= end; y++) {
      const c = wrap(
        (2 * Math.PI * (y - top)) / pitch + (2 * Math.PI * k) / flutes
      )
      if (previous !== null && Math.abs(c - previous) > Math.PI) {
        closeGroove()
        closeEdge()
      }
      previous = c
      const lo = Math.max(c - gw / 2, -half)
      const hi = Math.min(c + gw / 2, half)
      if (lo < hi) {
        left.push([cx + cr * Math.sin(lo), y])
        right.push([cx + cr * Math.sin(hi), y])
      } else closeGroove()
      const leading = c + gw / 2
      if (leading >= -half && leading <= half)
        lead.push([cx + cr * Math.sin(leading), y])
      else closeEdge()
    }
    closeGroove()
    closeEdge()
  }
  return parts
}

/** A corn bit's diamond knurl: dark lines both ways across the flute body. */
function knurl({ x, top, width, height, material }: FluteBody): BitPart[] {
  const spacing = Math.max(width / 3, 2.5)
  const stroke = {
    color: material.dark,
    width: Math.max(spacing * 0.25, 0.6),
    opacity: 0.9,
  }
  const parts: BitPart[] = []
  for (let sy = top - width; sy < top + height + width; sy += spacing)
    parts.push(
      part(line([x, sy + width], [x + width, sy]), undefined, stroke),
      part(line([x, sy], [x + width, sy + width]), undefined, stroke)
    )
  return parts
}

/** A laser module's label box. */
type Label = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** The row of four warning panels on a laser module's label. */
function warningPanels(label: Label): BitPart[] {
  const gap = label.width * 0.03
  const panelW = (label.width * 0.84 - gap * 3) / 4
  const panelH = panelW * 1.15
  const top = label.y + label.height * 0.2
  const thin = Math.max(panelW * 0.12, 0.75)
  const ink = solid(BIT_PALETTE.ink)
  const red = { color: BIT_PALETTE.danger, width: thin, opacity: 1 }
  const parts: BitPart[] = []
  for (let index = 0; index < 4; index++) {
    const x = label.x + label.width * 0.08 + index * (panelW + gap)
    const cx = x + panelW / 2
    const cy = top + panelH / 2
    parts.push(
      part(
        rect(x, top, panelW, panelH, panelW * 0.06),
        solid(BIT_PALETTE.panel)
      )
    )
    if (index === 0) {
      parts.push(
        part(
          polygon([
            [cx, top + panelH * 0.2],
            [x + panelW * 0.85, top + panelH * 0.8],
            [x + panelW * 0.15, top + panelH * 0.8],
          ]),
          undefined,
          { color: BIT_PALETTE.warning, width: thin, opacity: 1 }
        )
      )
      continue
    }
    if (index === 1) {
      parts.push(
        part(
          rect(
            x + panelW * 0.1,
            top + panelH * 0.12,
            panelW * 0.8,
            panelH * 0.22
          ),
          solid(BIT_PALETTE.danger)
        ),
        part(
          rect(
            x + panelW * 0.2,
            top + panelH * 0.5,
            panelW * 0.6,
            panelH * 0.08
          ),
          ink
        ),
        part(
          rect(
            x + panelW * 0.2,
            top + panelH * 0.65,
            panelW * 0.45,
            panelH * 0.08
          ),
          ink
        )
      )
      continue
    }
    const r = panelW * 0.32
    const slash = r * Math.SQRT1_2
    parts.push(
      part({ type: "circle", cx, cy, r }, undefined, red),
      part(
        line([cx - slash, cy - slash], [cx + slash, cy + slash]),
        undefined,
        red
      )
    )
  }
  return parts
}

/**
 * A laser module from the front: a black body under a yellow warning label, a nozzle below
 * it and an air fitting beside the nozzle. Small, only the body, label and nozzle.
 */
function laserDrawing(width: number, height: number): BitDrawing {
  const bodyH = Math.min((height * 0.92) / 1.2, (width * 0.92) / LASER_ASPECT)
  const bodyW = bodyH * LASER_ASPECT
  const nozzleH = bodyH * 0.16
  const x = (width - bodyW) / 2
  const y = (height - bodyH - nozzleH) / 2
  const cx = width / 2
  const bottom = y + bodyH
  const body = rect(x, y, bodyW, bodyH, bodyW * 0.06)
  const nozzle = polygon(
    trapezoid(cx, bottom, bodyW * 0.3, bodyW * 0.2, nozzleH)
  )
  const label: Label = {
    x: x + bodyW * 0.08,
    y: y + bodyH * 0.06,
    width: bodyW * 0.84,
    height: bodyH * 0.88,
  }
  const parts: BitPart[] = [
    part(body, along(BIT_PALETTE.laserTop, BIT_PALETTE.laserBottom)),
    part(
      rect(label.x, label.y, label.width, label.height, bodyW * 0.02),
      solid(BIT_PALETTE.label)
    ),
    part(nozzle, cylinder(BIT_PALETTE.nozzle)),
  ]
  const silhouette: BitOutline[] = [body, nozzle]
  if (bodyH < LASER_DETAIL_HEIGHT)
    return { width, height, silhouette, silhouetteStroke: SILHOUETTE, parts }

  const ink = solid(BIT_PALETTE.ink)
  /** A line of the label's text, `top` and `length` fractions of the label. */
  const text = (top: number, length: number) =>
    part(
      rect(
        label.x + label.width * 0.08,
        label.y + label.height * top,
        label.width * length,
        label.height * 0.03
      ),
      ink
    )
  parts.push(
    text(0.05, 0.62),
    text(0.11, 0.46),
    ...warningPanels(label),
    text(0.48, 0.7),
    text(0.53, 0.55),
    text(0.58, 0.64),
    text(0.67, 0.5),
    text(0.72, 0.66),
    text(0.77, 0.42),
    part(
      polygon([
        [cx - label.width * 0.06, label.y + label.height * 0.86],
        [cx + label.width * 0.06, label.y + label.height * 0.86],
        [cx, label.y + label.height * 0.94],
      ]),
      ink
    )
  )

  // The air fitting right of the nozzle: a hex nut and its nipple.
  const nutX = cx + bodyW * 0.17
  const nutW = bodyW * 0.1
  const nutH = bodyH * 0.08
  const nutY = bottom + nozzleH * 0.15
  const nippleH = nutH * 0.6
  const nut = rect(nutX, nutY, nutW, nutH, nutH * 0.1)
  const nipple = rect(
    nutX + nutW,
    nutY + (nutH - nippleH) / 2,
    bodyW * 0.08,
    nippleH,
    nippleH * 0.3
  )
  silhouette.push(nut, nipple)
  parts.push(
    part(nipple, cylinder(BIT_PALETTE.steel, true)),
    part(nut, cylinder(BIT_PALETTE.steel, true)),
    part(
      line([nutX + nutW / 2, nutY], [nutX + nutW / 2, nutY + nutH]),
      undefined,
      { color: BIT_PALETTE.steel.dark, width: 0.75, opacity: 0.7 }
    ),
    part(
      {
        type: "circle",
        cx,
        cy: bottom + nozzleH,
        r: Math.max(bodyW * 0.025, 1),
      },
      solid(BIT_PALETTE.beam)
    )
  )
  return { width, height, silhouette, silhouetteStroke: SILHOUETTE, parts }
}

/**
 * The tool centred in a `width` × `height` box: a cutter tip down at its real proportions
 * under a short stub of shank, or a laser module from the front; null when {@link bitShape}
 * draws none.
 */
export function bitDrawing(
  tool: BitDrawingSource,
  width: number,
  height: number
): BitDrawing | null {
  const shape = bitShape(tool)
  if (shape === null) return null
  if (shape === "laser") return laserDrawing(width, height)
  if (shape === "probe") return probeDrawing(probeStyle(tool), width, height)
  const { geometry } = tool
  const cutter = coatingMaterial(tool.coating)
  const steel = BIT_PALETTE.steel
  const dia = positive(tool.diameter)
  let shank = positive(geometry?.shankDiameter) || DEFAULT_SHANK
  if (shape === "vbit" && dia > shank) shank = dia
  const halfTan = Math.tan(radians(tipAngle(geometry, shape) / 2))

  let taper = 0
  let flute = 0
  let point = 0
  let topW = shank
  let cutW = dia
  if (shape === "vbit") {
    const given = positive(geometry?.tipDiameter)
    let tip = given
    if (given === 0 && dia < shank) tip = dia
    const wide = dia > tip * 1.5 && dia < shank ? shank : Math.max(dia, shank)
    point = (wide - tip) / 2 / halfTan
    topW = wide
    cutW = tip
  } else {
    if (dia < shank - 0.2)
      taper = (shank - dia) / 2 / Math.tan(radians(NECK_TAPER))
    flute = positive(geometry?.fluteLength) || Math.max(dia * 3, 2)
    if (shape === "drill") point = dia / 2 / halfTan
    if (shape === "ball") flute = Math.max(flute, dia / 2)
  }
  const body = taper + flute + point
  const stub = clamp(body * 0.8, 6, 14)
  const length = stub + body
  const scale = Math.min(
    (width * 0.92) / Math.max(shank, dia, topW),
    height / length
  )
  const cx = width / 2
  let y = (height - length * scale) / 2
  const parts: BitPart[] = []
  const silhouette: BitOutline[] = []
  const drawing = () => ({
    width,
    height,
    silhouette,
    silhouetteStroke: SILHOUETTE,
    parts,
  })

  // The shank, its top end chamfered.
  const shankW = Math.max(shank * scale, 4)
  const shankH = stub * scale
  const chamfer = Math.min(Math.max(shankW * 0.1, 0.75), shankH * 0.2)
  const chamferShape = polygon(
    trapezoid(cx, y, shankW - chamfer * 2, shankW, chamfer)
  )
  const shankShape = rect(
    cx - shankW / 2,
    y + chamfer,
    shankW,
    shankH - chamfer
  )
  silhouette.push(chamferShape, shankShape)
  parts.push(
    part(shankShape, cylinder(steel)),
    part(chamferShape, cylinder(steel)),
    part(chamferShape, solid(steel.dark, 0.3))
  )
  y += shankH

  if (taper > 0) {
    const taperShape = polygon(
      trapezoid(cx, y, shankW, Math.max(cutW * scale, 2), taper * scale)
    )
    silhouette.push(taperShape)
    parts.push(part(taperShape, cylinder(cutter)))
    y += taper * scale
  }

  if (shape === "vbit") {
    const top = Math.max(topW * scale, 4)
    const bottom = Math.max(cutW * scale, 1)
    const coneHeight = point * scale
    silhouette.push(polygon(trapezoid(cx, y, top, bottom, coneHeight)))
    parts.push(...facets(cx, y, top, bottom, coneHeight, cutter))
    return drawing()
  }

  const cw = Math.max(cutW * scale, 2)
  const flutes: FluteBody = {
    x: cx - cw / 2,
    top: y,
    width: cw,
    height: flute * scale,
    material: cutter,
  }
  const fluteBottom = flutes.top + flutes.height
  const ball = shape === "ball"
  const bodyShape: BitOutline = ball
    ? { type: "path", d: roundedEnd(flutes.x, y, cw, flutes.height) }
    : rect(flutes.x, y, cw, flutes.height)
  silhouette.push(bodyShape)
  parts.push(part(bodyShape, cylinder(cutter)))
  const fluteEnd = ball ? fluteBottom - cw / 2 : fluteBottom

  if (cw >= GROOVE_WIDTH)
    parts.push({
      type: "clip",
      clip: bodyShape,
      parts: grooves(tool, flutes, fluteEnd),
    })

  if (ball)
    parts.push(
      part(
        { type: "path", d: lowerHalfDisc(cx, fluteEnd, cw / 2) },
        {
          type: "radial",
          cx: 0.38,
          cy: 0.25,
          r: 0.6,
          stops: [
            [0, cutter.light, 0.85],
            [1, cutter.light, 0],
          ],
        }
      )
    )
  if (shape === "flat")
    parts.push(
      part(
        line([flutes.x, fluteBottom - 0.5], [flutes.x + cw, fluteBottom - 0.5]),
        undefined,
        { color: cutter.dark, width: 1, opacity: 0.9 }
      )
    )

  if (shape === "drill") {
    const tipHeight = point * scale
    silhouette.push(
      polygon([
        [flutes.x, fluteBottom],
        [flutes.x + cw, fluteBottom],
        [cx, fluteBottom + tipHeight],
      ])
    )
    parts.push(...facets(cx, fluteBottom, cw, 0, tipHeight, cutter))
  }
  return drawing()
}

/** A flute body's grooves: a corn bit's knurl, else a helix of its flutes (two when unknown). */
function grooves(
  tool: BitDrawingSource,
  body: FluteBody,
  end: number
): BitPart[] {
  if ((tool.name ?? "").toLowerCase().includes("corn")) return knurl(body)
  const flutes = Math.max(Math.round(positive(tool.flutes)) || 2, 1)
  return helix(body, end, flutes)
}

/** A probe's style: a rod by its name, a wired probe by its Z-only touch or name, else 3D. */
export function probeStyle(tool: BitDrawingSource): ProbeStyle {
  const name = (tool.name ?? "").toLowerCase()
  if (name.includes("rod")) return "rod"
  if (
    tool.probe?.touch === "z" ||
    (name.includes("wired probe") && !name.includes("3d"))
  )
    return "wired"
  return "touch"
}

/** A metal's shades from its base colour. */
const tone = (base: string): Material => ({
  dark: shade(base, 0.5),
  mid: base,
  light: shade(base, 1.5),
})

/** A probe's part, top down: its height and its diameters at its top and bottom, in mm. */
type ProbeSegment = {
  readonly name?: "body" | "block"
  readonly height: number
  readonly top: number
  readonly bottom: number
  readonly material: Material
  /** Its bottom is a hemisphere. */
  readonly round?: boolean
}

type ProbeModel = {
  readonly segments: readonly ProbeSegment[]
  /** The ruby ball's diameter below the stylus, mm. */
  readonly ball: number
  /** The width the drawing is fitted to, mm, and how far left of centre the axis is. */
  readonly extent: number
  readonly shift: number
}

const STEEL = BIT_PALETTE.steel

const PROBES: Record<ProbeStyle, ProbeModel> = {
  touch: {
    segments: [
      { height: 8.5, top: 3.175, bottom: 3.175, material: STEEL },
      { height: 2, top: 2.5, bottom: 2.5, material: STEEL },
      { height: 0.4, top: 10.4, bottom: 10.4, material: STEEL },
      {
        height: 0.6,
        top: 16.5,
        bottom: 17.7,
        material: tone(BIT_PALETTE.probeBody),
      },
      {
        name: "body",
        height: 20,
        top: 17.7,
        bottom: 17.7,
        material: tone(BIT_PALETTE.probeBody),
      },
      {
        height: 0.9,
        top: 17.7,
        bottom: 15.9,
        material: tone(BIT_PALETTE.probeBody),
      },
      { height: 1.8, top: 4.6, bottom: 4.6, material: STEEL },
      { height: 3, top: 3, bottom: 3, material: STEEL },
      { height: 2, top: 3, bottom: 1, material: STEEL },
      { height: 5.4, top: 1, bottom: 1, material: STEEL },
    ],
    ball: 2,
    extent: 17.7,
    shift: 0,
  },
  wired: {
    segments: [
      {
        height: 10,
        top: 3.175,
        bottom: 3.175,
        material: tone(BIT_PALETTE.rod),
      },
      {
        height: 1,
        top: 4.6,
        bottom: 4.6,
        material: tone(BIT_PALETTE.wiredFlange),
      },
      {
        name: "block",
        height: 13,
        top: 10,
        bottom: 10,
        material: BIT_PALETTE.wiredBlock,
      },
      { height: 17, top: 6, bottom: 6, material: tone(BIT_PALETTE.wiredNose) },
      {
        height: 1.5,
        top: 6,
        bottom: 3.4,
        material: tone(BIT_PALETTE.wiredNose),
      },
      { height: 0.6, top: 2, bottom: 2, material: tone(BIT_PALETTE.contact) },
      {
        height: 2.4,
        top: 1.4,
        bottom: 1.4,
        material: tone(BIT_PALETTE.contact),
      },
    ],
    ball: 0,
    extent: 20,
    shift: 4,
  },
  rod: {
    segments: [
      { height: 0.4, top: 2.6, bottom: 3.175, material: tone(BIT_PALETTE.rod) },
      {
        height: 11.6,
        top: 3.175,
        bottom: 3.175,
        material: tone(BIT_PALETTE.rod),
      },
      {
        name: "block",
        height: 14,
        top: 7,
        bottom: 7,
        material: tone(BIT_PALETTE.rodBlock),
      },
      {
        height: 16.6,
        top: 3.175,
        bottom: 3.175,
        material: tone(BIT_PALETTE.rod),
      },
      { height: 0.4, top: 3.175, bottom: 2.6, material: tone(BIT_PALETTE.rod) },
    ],
    ball: 0,
    extent: 8 * 1.7,
    shift: 2.8,
  },
}

/** The 3D touch probe's set-screw hole diameter and USB-C port size, mm. */
const SET_SCREW = 1.8
const USB_PORT = { width: 8.6, height: 3 }
/** A smaller set-screw hole, in pixels, is left out. */
const PROBE_DETAIL = 4
/** A smaller USB-C port, in pixels tall, is drawn without its tongue. */
const USB_TONGUE = 6
/** Below this drawing width, in pixels, a cable is drawn without its highlights. */
const CABLE_HIGHLIGHT_WIDTH = 40

/** Where a probe's parts are drawn: the axis, the scale and each named part's top and bottom. */
type ProbeLayout = {
  readonly cx: number
  readonly scale: number
  readonly parts: Partial<
    Record<"body" | "block", { top: number; bottom: number; width: number }>
  >
}

/**
 * The 3D touch probe's body details: its LED ring, a USB-C port on its face and a set-screw
 * hole, the smaller ones left out when too small to see.
 */
function touchDetails({ cx, scale, parts }: ProbeLayout): BitPart[] {
  const body = parts.body
  if (!body) return []
  const h = body.bottom - body.top
  const inset = 0.3 * scale
  const details: BitPart[] = [
    part(
      rect(
        cx - body.width / 2 + inset,
        body.top + h * 0.47,
        body.width - inset * 2,
        Math.max(0.8 * scale, 1)
      ),
      cylinder(tone(BIT_PALETTE.led))
    ),
  ]
  const portW = USB_PORT.width * scale
  const portH = USB_PORT.height * scale
  const portY = body.top + h * 0.22 - portH / 2
  details.push(
    part(
      rect(cx - portW / 2, portY, portW, portH, portH / 2),
      solid(BIT_PALETTE.usb)
    )
  )
  if (portH >= USB_TONGUE)
    details.push(
      part(
        line(
          [cx - portW * 0.32, portY + portH / 2],
          [cx + portW * 0.32, portY + portH / 2]
        ),
        undefined,
        {
          color: BIT_PALETTE.usbTongue,
          width: Math.max(portH * 0.18, 0.75),
          opacity: 1,
        }
      )
    )
  const screw = SET_SCREW * scale
  if (screw >= PROBE_DETAIL)
    details.push(
      part(
        {
          type: "circle",
          cx: cx + (body.width / 2) * 0.55,
          cy: body.top + h * 0.07,
          r: screw / 2,
        },
        solid(BIT_PALETTE.screwHole)
      )
    )
  return details
}

/**
 * The rod probe's smooth cable from `from`: a short bend up, then up and right off the
 * drawing's top right corner, outlined so it reads on a dark background.
 */
function rodCable(from: BitPoint, scale: number, width: number): BitPart[] {
  const [x, y] = from
  const points: BitPoint[] = [
    from,
    [x + 1.5 * scale, y - 0.6 * scale],
    [width + 3 * scale, -3 * scale],
  ]
  const thick = Math.max(3 * scale, 1.5)
  const cable = (color: string, stroke: number, opacity: number, dy = 0) =>
    part(
      {
        type: "polyline",
        points: points.map(([px, py]) => [px, py + dy] as const),
      },
      undefined,
      { color, width: stroke, opacity }
    )
  const parts = [
    cable(BIT_PALETTE.coilHighlight, thick + 2, 0.6),
    cable(BIT_PALETTE.rodCable, thick, 1),
  ]
  if (width >= CABLE_HIGHLIGHT_WIDTH)
    parts.push(
      cable(
        BIT_PALETTE.rodCableHighlight,
        Math.max(thick * 0.15, 0.5),
        0.7,
        -thick * 0.22
      )
    )
  return parts
}

/**
 * The wired probe's coiled cable from `from` straight up and right to the drawing's top
 * right corner: a near-black cable with a slanted turn every 1.6 mm, outlined so it reads
 * on a dark background, its turns lit on one side at a large size.
 */
function coiledCable(from: BitPoint, scale: number, width: number): BitPart[] {
  const [x0, y0] = from
  const to: BitPoint = [width + 2 * scale, -2 * scale]
  const dx = to[0] - x0
  const dy = to[1] - y0
  const length = Math.hypot(dx, dy)
  const u: BitPoint = [dx / length, dy / length]
  const thick = Math.max(2.2 * scale, 1.5)
  const parts: BitPart[] = [
    part(line(from, to), undefined, {
      color: BIT_PALETTE.coilHighlight,
      width: thick + 2,
      opacity: 0.6,
    }),
    part(line(from, to), undefined, {
      color: BIT_PALETTE.cable,
      width: thick,
      opacity: 1,
    }),
  ]
  // A turn: across the cable, tilted 25° from its perpendicular.
  const tilt = radians(25)
  const normal: BitPoint = [-u[1], u[0]]
  const across: BitPoint = [
    normal[0] * Math.cos(tilt) + u[0] * Math.sin(tilt),
    normal[1] * Math.cos(tilt) + u[1] * Math.sin(tilt),
  ]
  const reach = 1.8 * scale
  const turn = Math.max(thick / 2, 0.75)
  const highlight = width >= CABLE_HIGHLIGHT_WIDTH
  const step = 1.6 * scale
  for (let distance = step / 2; distance < length; distance += step) {
    const cx = x0 + u[0] * distance
    const cy = y0 + u[1] * distance
    const a: BitPoint = [cx - across[0] * reach, cy - across[1] * reach]
    const b: BitPoint = [cx + across[0] * reach, cy + across[1] * reach]
    parts.push(
      part(line(a, b), undefined, {
        color: BIT_PALETTE.coil,
        width: turn,
        opacity: 1,
      })
    )
    if (highlight) {
      const off = turn * 0.4
      parts.push(
        part(
          line(
            [a[0] - u[0] * off, a[1] - u[1] * off],
            [b[0] - u[0] * off, b[1] - u[1] * off]
          ),
          undefined,
          {
            color: BIT_PALETTE.coilHighlight,
            width: Math.max(turn * 0.25, 0.5),
            opacity: 0.8,
          }
        )
      )
    }
  }
  return parts
}

/** Smaller screw heads, in pixels, are left out. */
const SCREW_HEAD_DETAIL = 2

/** A named part's box as drawn. */
function partBox(
  cx: number,
  box: { top: number; bottom: number; width: number }
): BitOutline {
  return rect(cx - box.width / 2, box.top, box.width, box.bottom - box.top)
}

/**
 * A thin light outline round black parts, so they read on a dark background: stroked under
 * the parts, so only its outer half shows (1 px at a large size, half that in thumbnails).
 */
function blackEdges(outlines: readonly BitOutline[], width: number): BitPart[] {
  const stroke = {
    color: BIT_PALETTE.blackEdge,
    width: width >= CABLE_HIGHLIGHT_WIDTH ? 2 : 1,
    opacity: 0.5,
  }
  return outlines.map((outline) => part(outline, undefined, stroke))
}

/**
 * The wired probe's clamp block details: the hump on its right side with its glossy top edge
 * and two screw heads, the slot window on its face, and the coiled cable from the hump.
 */
function wiredDetails(
  { cx, scale, parts }: ProbeLayout,
  width: number
): { silhouette: BitOutline[]; behind: BitPart[]; front: BitPart[] } {
  const block = parts.block
  if (!block) return { silhouette: [], behind: [], front: [] }
  const edge = cx + block.width / 2
  const at = (mm: number) => block.top + mm * scale
  const hump = rect(
    edge - 0.5 * scale,
    block.top,
    4.5 * scale,
    5 * scale,
    0.5 * scale
  )
  const underside = polygon([
    [edge - 0.5 * scale, at(5) - 0.5],
    [edge + 4 * scale, at(5) - 0.5],
    [edge, at(9)],
  ])
  const blockColor = solid(BIT_PALETTE.wiredBlock.mid)
  const front: BitPart[] = [
    part(hump, blockColor),
    part(underside, blockColor),
    part(
      line(
        [edge, block.top + 0.2 * scale],
        [edge + 3.7 * scale, block.top + 0.2 * scale]
      ),
      undefined,
      {
        color: BIT_PALETTE.gloss,
        width: Math.max(0.3 * scale, 0.75),
        opacity: 0.6,
      }
    ),
  ]
  const screw = 1.2 * scale
  if (screw >= SCREW_HEAD_DETAIL)
    for (const mm of [1.6, 4])
      front.push(
        part(
          { type: "circle", cx: edge + 2 * scale, cy: at(mm), r: screw / 2 },
          solid(BIT_PALETTE.screwHead)
        )
      )

  // The slot window, its left third in shadow at a large size.
  const slotW = 2.4 * scale
  const slot = rect(cx - slotW / 2, at(3), slotW, 6.5 * scale, slotW / 2)
  front.push(part(slot, solid(BIT_PALETTE.window)))
  if (width >= CABLE_HIGHLIGHT_WIDTH)
    front.push({
      type: "clip",
      clip: slot,
      parts: [
        part(
          rect(cx - slotW / 2, at(3), slotW / 3, 6.5 * scale),
          solid(BIT_PALETTE.windowShadow)
        ),
      ],
    })
  return {
    silhouette: [hump, underside],
    behind: [
      ...blackEdges([partBox(cx, block), hump, underside], width),
      ...coiledCable([edge + 4 * scale, at(2.5)], scale, width),
    ],
    front,
  }
}

/** A probe of `style`, tip down, its lead (if any) running up and right off the drawing. */
function probeDrawing(
  style: ProbeStyle,
  width: number,
  height: number
): BitDrawing {
  const model = PROBES[style]
  const length =
    model.segments.reduce((sum, segment) => sum + segment.height, 0) +
    model.ball * 0.8
  const scale = Math.min((width * 0.92) / model.extent, height / length)
  const cx = width / 2 - model.shift * scale
  const top = (height - length * scale) / 2
  let y = top
  const parts: BitPart[] = []
  const silhouette: BitOutline[] = []
  const named: ProbeLayout["parts"] = {}
  for (const segment of model.segments) {
    const topW = Math.max(segment.top * scale, 1)
    const bottomW = Math.max(segment.bottom * scale, 1)
    const h = segment.height * scale
    let outline: BitOutline
    if (segment.round)
      outline = { type: "path", d: roundedEnd(cx - topW / 2, y, topW, h) }
    else if (segment.top === segment.bottom)
      outline = rect(cx - topW / 2, y, topW, h)
    else outline = polygon(trapezoid(cx, y, topW, bottomW, h))
    silhouette.push(outline)
    parts.push(part(outline, cylinder(segment.material)))
    if (segment.name)
      named[segment.name] = { top: y, bottom: y + h, width: topW }
    y += h
  }
  const layout: ProbeLayout = { cx, scale, parts: named }
  const behind: BitPart[] = []
  const front: BitPart[] = []

  if (style === "touch") front.push(...touchDetails(layout))
  if (style === "wired") {
    const wired = wiredDetails(layout, width)
    silhouette.push(...wired.silhouette)
    behind.push(...wired.behind)
    front.push(...wired.front)
  }
  if (style === "rod" && named.block) {
    // The block's stem on its right side, and the cable from its end.
    const right = cx + named.block.width / 2
    const stemTop = named.block.top + 4.5 * scale
    const stem = rect(
      right - 0.5 * scale,
      stemTop,
      3.5 * scale,
      5 * scale,
      0.6 * scale
    )
    silhouette.push(stem)
    front.push(part(stem, solid(BIT_PALETTE.rodStem)))
    behind.push(
      ...blackEdges([partBox(cx, named.block), stem], width),
      ...rodCable([right + 3 * scale, stemTop + 2.5 * scale], scale, width)
    )
  }
  if (model.ball > 0) {
    const r = Math.max((model.ball * scale) / 2, 1)
    const cy = y - model.ball * 0.2 * scale + r
    const ball: BitOutline = { type: "circle", cx, cy, r }
    silhouette.push(ball)
    parts.push(
      part(ball, {
        type: "radial",
        cx: 0.38,
        cy: 0.35,
        r: 0.7,
        stops: [
          [0, BIT_PALETTE.ruby.light],
          [0.45, BIT_PALETTE.ruby.mid],
          [1, BIT_PALETTE.ruby.dark],
        ],
      }),
      part(
        {
          type: "circle",
          cx: cx - r * 0.35,
          cy: cy - r * 0.35,
          r: Math.max(r * 0.18, 0.4),
        },
        solid(BIT_PALETTE.specular, 0.9)
      )
    )
  }
  return {
    width,
    height,
    silhouette,
    silhouetteStroke: SILHOUETTE,
    parts: [...behind, ...parts, ...front],
  }
}
