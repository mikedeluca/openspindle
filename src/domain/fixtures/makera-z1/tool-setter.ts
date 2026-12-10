/*
 * How machine Z places a tool's tip on the bed: each tool meets the tool setter at a machine Z
 * of its own, and the setter's top is at one bed Z. Nominal values from a Z1 Pro's Makera Studio
 * log (2026-09-22): the wired probe met the setter at machine Z -76.54, and 5.23 mm lower the
 * stock at anchor 1, taken for a 1.6 mm PCB on the MDF bed (bed Z 1.6). Every tool is taken to
 * meet the setter where the probe did.
 *
 * Nothing imported, so the Z1 simulator can use it as it is.
 */

/** The fixed setter centre, in XY millimetres from Anchor 1. */
export const SETTER_FROM_ANCHOR = [181, 181] as const

/** The bed Z of the tool setter's top. */
export const SETTER_TOP = 6.83
/** The machine Z at which a tool meets the tool setter. */
export const SETTER_Z = -76.54
/** A tool on the setter touches it within this distance of its centre. */
export const SETTER_RADIUS = 5
/** Shared alias for bounded probing and facing geometry. */
export const SETTER_XY = SETTER_FROM_ANCHOR
/** The bundled MDF bed model's hole radius, including the surrounding opening. */
export const SETTER_CUTOUT_RADIUS = 5.25

/** The bed Z of a tool's tip at machine Z `machineZ`. */
export const tipBedZ = (machineZ: number) => machineZ - SETTER_Z + SETTER_TOP

/** The machine Z at which a tool's tip is at bed Z `z`. */
export const tipMachineZ = (z: number) => z - SETTER_TOP + SETTER_Z

/**
 * The bed Z at which the 3D probe's ball meets the tool setter, as one Z1 measured it
 * (2026-11-28): its corner routine touched a 5 mm aluminium plate 4.771 mm under where the probe
 * met the setter, and a 3 mm brass plate 6.950 mm under, both flat on the MDF bed (9.771 and
 * 9.950). The probe triggers on the setter and on the stock alike, so the setter's top is where
 * it stands for that probe, whatever a cutter makes of it.
 */
export const PROBE_3D_SETTER_TOP = 9.86

/** The bed Z of the 3D probe's ball at machine Z `machineZ`, once it met the setter at `atSetter`. */
export const probe3dBedZ = (machineZ: number, atSetter: number) =>
  machineZ - atSetter + PROBE_3D_SETTER_TOP

/** The machine Z at which the 3D probe's ball is at bed Z `z`, once it met the setter at `atSetter`. */
export const probe3dMachineZ = (z: number, atSetter: number) =>
  z - PROBE_3D_SETTER_TOP + atSetter

/**
 * The machine Z at which tool `tool`, which met the setter at `atSetter`, meets what the wired
 * probe meets at machine Z `met`: the same for every tool but the 3D probe (T9999), which meets
 * the setter higher on its ball than a cutter does and so meets the bed as its own setter top
 * places it. The Z1 simulator's probing.
 */
export const toolMeetsZ = (tool: number, met: number, atSetter: number) =>
  tool === 9999 ? probe3dMachineZ(tipBedZ(met), atSetter) : met
