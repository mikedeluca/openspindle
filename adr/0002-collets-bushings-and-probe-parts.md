# ADR-0002: Collets, bushings and probe parts: what the user owns, and warnings for what a job needs

- **Status:** Proposed
- **Date:** 2026-12-05
- **Scope:** The spindle's tool holding on the Makera Z1 / Z1 Pro (collets, reducing bushings, probe shank adapters), the tool library, plate tool checks, the run checklist and the manual tool-change prompt
- **Decision owners:** Spinnvill maintainers
- **Implementation status:** Design only; no runtime behaviour changed by this ADR

## Context and problem

A Z1 tool is held by a single-size collet in the spindle's quick-change nose. A tool fits only a collet of its shank size, so a job with tools of different shank sizes needs a collet change between them. A tool can also be held through a reducing bushing (a sleeve whose outside fits a collet and whose bore holds a smaller shank). Makera ships the 1/8″ (3.175 mm) collet and sells 3, 4, 6 and 6.35 mm (1/4″) collets separately; tools are changed by hand at the tool-change prompt.

Probes are held the same way through parts of their own. Makera's Wired Probe V2.0 comes with shank adapters (tail shafts) for 3.175, 4, 6 and 6.35 mm collets, and one is fitted at a time, so the probe fits whichever collet is in the spindle as long as its matching adapter is on it. The 3D Probe has a 1/8″ shank fitted. The 3D Probe Rod's shank is not documented.

Today Spinnvill knows a tool's shank diameter (`geometry.shankDiameter`) and, from Fusion 360 imports, an optional `holder`, but nothing about the collets the user has, the one in the spindle, or the probe's adapters. A job can therefore ask for a 6 mm tool while the 1/8″ collet is in, or for a 1/4″ tool the user has no collet for, and nothing says so until the tool is in hand.

### Verified state of this repository (spinnvill main at 528bfa6)

| Area | Observed behaviour | Relevant code |
| --- | --- | --- |
| Tool shank | `shankDiameter` is an optional length on every tool; probes carry one too (the bundled Wired Probe 2.0 and 3D Probe: 3.175 mm; the 3D Probe Rod: unknown). | [tool.ts](../src/domain/tools/tool.ts), [makera-probe.json](../public/tool-libraries/makera-probe.json) |
| Holder | `holder` is a name, vendor, gauge length and profile segments, imported from Fusion 360; nothing reads it for fit. | [tool.ts](../src/domain/tools/tool.ts) (`ToolHolderSchema`) |
| Tool checks | Plate tool-table rules (`tool-unassigned`, `tool-missing`, `tool-probe-slot`, `tool-probe-elsewhere`) run per tool-table entry as `tool`-stage diagnostics. | [tool-table.ts](../src/domain/tools/tool-table.ts) |
| Run checklist | A **Tools** row gates Run on the plate's tool diagnostics. | [run-checklist.ts](../src/features/job/run-checklist.ts) |
| Tool change | The manual tool-change prompt shows the requested tool's details (kind, vendor, product, material, coating, notes) and confirms it. | [tool-change-prompt.tsx](../src/features/job/tool-change-prompt.tsx) |
| Per-device data | A device's profile holds its anchors and bed setups; it is where per-machine equipment belongs. | [profiles.ts](../src/domain/fixtures/profiles.ts) |

### External evidence

1. The Z1 ships with a 1/8″ collet, with 1/4″, 6 mm, 4 mm and 3 mm collets as options, and changes tools by hand with a quick-change lever ([Makera Z1 product page](https://www.makera.com/products/makera-z1-desktop-cnc); reviews: [fauxhammer](https://www.fauxhammer.com/reviews/makera-z1-pro-review-everything-wrong-with-this-surprisingly-capable-desktop-cnc/), [makerhacks](https://www.makerhacks.com/makera-z1-review/)).
2. The Wired Probe V2.0 package includes shank adapters for 3.175 mm, 4 mm, 6 mm and 6.35 mm collets ([Makera Wired Probe V2.0, EU store](https://eu.makera.com/products/makera-wired-probe-v2-0)).
3. The Makera 3D Wired Probe is a separate accessory for the Z1 and Carvera Air ([Makera 3D Wired Probe](https://www.makera.com/products/makera-3d-wired-probe)).

**To confirm with a machine and the parts in hand:** whether Makera sells reducing bushings for the Z1 collets (or users bring their own), whether a collet grips anything but its nominal size, the 3D Probe's and the Rod's shank options, and whether the firmware reports anything about the collet (assumed not: the app is told, it does not sense).

## Decision

Spinnvill records the tool holding a user **owns** and the holding **fitted** now, works out what each job **needs** from its tools' shanks, and **warns** where the job needs a change of holding, or holding the user does not have. It does not model collet or bushing geometry, and it never blocks Run by default: these are reminders, so they are warnings, configurable like other rules.

### 1. What a spindle takes (kit data)

The machine's fixture kit says what its spindle holds, so nothing vendor-specific is in generic code (AGENTS.md): `SpindleHolding { collets: readonly ColletSize[]; standard: number; tolerance: number }`, where each collet size is a nominal bore in mm with a display name ("1/8″ (3.175 mm)", "6 mm"). The Z1 kit lists 3, 3.175, 4, 6 and 6.35 mm, standard 3.175, and a tolerance of 0.02 mm: a shank fits a collet whose size is within it, so 3.175 and 3 mm, or 6.35 and 6 mm, never match each other.

### 2. What the user owns and what is fitted (device profile)

Each device profile gains an optional `holding`:

- `collets`: the collet sizes owned, from the kit's list (new profiles: the kit's standard collet).
- `bushings`: reducing bushings owned, each an outside size (a collet size) and a bore (mm), with an optional name.
- `fitted`: the collet in the spindle now and the bushing in it, if any; `null` while unknown.

The Device page gets a **Spindle** card: collets as a checklist of the kit's sizes, bushings as a short editable list (outside, bore, name), and **In the spindle** (collet, and bushing or none). Nothing here sends anything to the machine.

### 3. Probe parts (tool library)

A probe's profile gains optional `adapters`: the shank sizes the probe can be fitted with (its tail shafts or shank adapters), and `adapter`, the one on it now. A probe with adapters fits any collet one of them matches; changing the adapter is a holding change like a collet's, done off the machine. The bundled Wired Probe 2.0 lists 3.175, 4, 6 and 6.35 mm with 3.175 fitted; the 3D Probe keeps its fixed 3.175 mm shank (no adapters) until its options are confirmed; the Rod's stay unknown. The tool editor shows **Shank adapters** for probes.

### 4. What a job needs (a holding plan)

For a plate, the tools in the order the compiled program changes to them (each `T… M6`, and the probe's slots, `isProbeSlot`) each need a holding: a collet of the tool's shank size, or a collet of a bushing's outside size with that bushing in it, or for a probe with adapters, any collet one of its adapters fits, with that adapter on. A pure function, `holdingPlan(tools in use order, owned, fitted)`, chooses one per tool change and keeps changes few: it keeps the fitted holding while the next tool fits it (a probe's adapter is chosen to match the collet in), and otherwise takes the holding that also fits the most tools that follow. Each step says what changes: **collet** (from, to), **bushing** (in, out, or another), **adapter** (on the probe). A tool whose shank is unknown is left out of the plan and named.

### 5. Where it shows

- **Prepare, plate tool rules** (`tool` stage, per tool-table entry, warnings by default):
  - `tool-holding-missing`, **Holding owned**: no owned collet, or bushing in an owned collet, or probe adapter fits the tool's shank. The suggestion names what would ("Add a 6.35 mm collet, or a bushing for 6.35 mm shanks, on the Device page").
  - `tool-shank-unknown`, **Shank known**: the tool's shank is not in the library, so its holding cannot be checked (a note-level warning, Ignore by default).
- **Job tab, run checklist**: the **Tools** row shows the plan's first step against **In the spindle** ("Fit the 6 mm collet before Run") and how many holding changes the job has ("2 collet changes: before T3 and T5"). It warns; it does not gate Run unless the rule is set to Error.
- **Tool-change prompt**: when the plan changes holding at that change, the prompt leads with it ("Change the collet: 1/8″ → 6 mm", "Fit the 6 mm adapter on the probe", "Take the bushing out") above the tool's details. Confirming the tool change records the new holding as **In the spindle**, so the next job starts from it. Cancelling records nothing.

### 6. Rule settings

`tool-holding-missing` and a run rule `holding-change` (**Holding changes**: the job changes collet, bushing or adapter) are configurable like other rules; both default to Warning. A project can set them to Error to make Run wait for them, or Ignore.

## Consequences

- Users see before Run, in Prepare and on the Job tab, which collets, bushings and probe adapters a job needs, in what order, and which they lack, and the tool-change prompt says what to change at the machine.
- **In the spindle** is what the user said, updated by tool-change confirmations: it is only as true as those. A change made at the machine without the prompt (a manual swap between jobs) is not seen; the Spindle card is where to correct it.
- Tool records without a shank diameter (common in vendor catalogs) are not checked; the plate tool rules name them.
- New optional fields (`holding` on device profiles; `adapters`, `adapter` on probe profiles) read as absent in existing data; older app versions drop them as unknown fields when they load a newer project or library, as they do other unknown fields.

## Safety and compatibility

- Purely advisory: nothing here moves the machine, changes its settings or sends a command (AGENTS.md product rules). Warnings by default; a project may make them errors.
- A wrong collet is a real hazard (a shank in an oversized collet is not gripped and can pull out). The 0.02 mm tolerance keeps metric and imperial sizes apart, and a tool is never matched to a collet of another nominal size.
- The tool-change prompt still asks for the tool to be confirmed; holding text is added above its details, never replaces them.
- Vendor sizes and the probes' adapters live in the Z1 kit and the bundled tool library data (`public/tool-libraries/`), never in generic code.

## Alternatives considered

1. **Model collets and holders as geometry for collision checks.** Rejected for now: the request is about having the right part, not clearance; the `holder` field stays for Fusion imports and can feed collision checks later.
2. **Holding per tool instead of per device.** Rejected: collets belong to the machine, and several tools share one; per-tool data would repeat it and could not say what is fitted.
3. **Errors that block Run.** Rejected as the default: the app cannot see the spindle, so a stale **In the spindle** would block valid jobs; a project can opt in.
4. **Ask for the fitted collet at every Run.** Rejected: it adds a question to every job; the tool-change prompt keeps it current, and the run checklist shows it to check.

## Open questions

1. Reducing bushings: does Makera sell them for the Z1 collets, and with which outside and bore sizes? Should the kit list them, or the user only?
2. The 3D Probe and the 3D Probe Rod: what shanks or adapters do they take?
3. Should a plan prefer fewer collet changes over fewer adapter changes, when it must choose? (Proposed: collet changes count more; adapters are changed off the spindle.)
4. Laser module: out of scope here (tracked separately); its tool change (`M6 T8888`) is not a holding change.

## References

- [Makera Z1 Desktop CNC](https://www.makera.com/products/makera-z1-desktop-cnc)
- [Makera Wired Probe V2.0](https://eu.makera.com/products/makera-wired-probe-v2-0)
- [Makera 3D Wired Probe](https://www.makera.com/products/makera-3d-wired-probe)
- [Makera Z1 Pro review, fauxhammer](https://www.fauxhammer.com/reviews/makera-z1-pro-review-everything-wrong-with-this-surprisingly-capable-desktop-cnc/)
- [Makera Z1 review, makerhacks](https://www.makerhacks.com/makera-z1-review/)
