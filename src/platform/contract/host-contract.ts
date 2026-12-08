import { historyMethods } from "./history"
import { defineContract } from "@spinnvill/rpc"
import { z } from "zod"
import {
  LinkedFileReadSchema,
  LinkedFileRequestSchema,
  LinkedFileStatusSchema,
  OpenFileRequestSchema,
  OpenFileResultSchema,
  OpenedFilesSchema,
  SaveFileRequestSchema,
  SaveFileResultSchema,
} from "./files"
import { diagnosticsEvents, diagnosticsMethods } from "./diagnostics"
import { pcbMethods } from "./pcb"
import { MenuCommandSchema } from "./menu"
import { modelMethods } from "./models"
import { simulatorMethods } from "./simulator"
import { fillaPanelMethods } from "./fillapanel"
import { remoteGamepadEvents, remoteGamepadMethods } from "./remote-gamepad"
import { storageMethods } from "./storage"
import { windowMethods } from "./window"
import { fusionEvents, fusionMethods } from "./fusion"

/** Everything the Electron main process serves to the renderer; the machine has its own process. */
export const hostContract = defineContract({
  methods: {
    "files.open": {
      params: OpenFileRequestSchema,
      result: OpenFileResultSchema,
      timeoutMs: 0,
    },
    "files.save": {
      params: SaveFileRequestSchema,
      result: SaveFileResultSchema,
      timeoutMs: 0,
    },
    "files.linkedStatus": {
      params: LinkedFileRequestSchema,
      result: LinkedFileStatusSchema,
    },
    "files.readLinked": {
      params: LinkedFileRequestSchema,
      result: LinkedFileReadSchema,
    },
    ...historyMethods,
    ...pcbMethods,
    ...storageMethods,
    ...modelMethods,
    ...windowMethods,
    ...diagnosticsMethods,
    ...fusionMethods,
    ...simulatorMethods,
    ...remoteGamepadMethods,
    ...fillaPanelMethods,
  },
  events: {
    ...diagnosticsEvents,
    ...fusionEvents,
    ...remoteGamepadEvents,
    "menu.command": { params: z.undefined(), data: MenuCommandSchema },
    /** Files the system asked the app to open, as it opened them. */
    "files.opened": { params: z.undefined(), data: OpenedFilesSchema },
  },
})
export type HostContract = typeof hostContract
