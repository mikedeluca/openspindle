import { expect, test } from "vitest"
import { createPlate, createPlateSetup } from "@/domain/plate/plate"
import type { Stock } from "@/domain/stock/stock"
import { PROJECT_SCHEMA_VERSION, ProjectDocumentSchema } from "./document"
import type { ProjectDocument } from "./document"
import { decodeProject, encodeProject } from "./project"
import { encodeStepNc } from "./step-nc"

const stock: Stock = {
  id: "aluminium",
  name: "Aluminium",
  material: "Metal",
  width: 150,
  depth: 100,
  height: 5,
  color: "#888888",
}

function documentWith(piece: Stock): ProjectDocument {
  const plate = createPlate(
    createPlateSetup({ stock: piece, stockSource: "assigned", fixtures: [] })
  )
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    name: "Stock project",
    plates: [plate],
    selectedPlateId: plate.id,
    tools: [],
    stocks: [piece],
    defaultToolId: null,
    defaultStockId: piece.id,
    heightMaps: {},
    ruleSettings: {},
    models: [],
    laserMaterials: [],
  }
}

test("a project keeps the shape of the plate and the library stock", () => {
  const shaped = {
    ...stock,
    cutouts: [{ x: 30, y: 20, width: 120, depth: 80 }],
  }
  const document = documentWith(shaped)
  const result = decodeProject(encodeProject(document))
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(result.error)
  expect(result.value.leftOut).toEqual([])
  expect(result.value.document.plates[0].setup.stock).toEqual(shaped)
  expect(result.value.document.stocks).toEqual([shaped])
})

test("format 11 rectangular stock reopens without adding a field", () => {
  const document = documentWith(stock)
  const old = encodeStepNc(
    {
      name: document.name,
      workplans: [
        {
          id: document.plates[0].id,
          name: document.plates[0].name,
          instructions: [],
        },
      ],
    },
    { ...document, schemaVersion: 11 }
  )
  const result = decodeProject(old)
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(result.error)
  expect(result.value.leftOut).toEqual([])
  expect(result.value.document).toEqual(ProjectDocumentSchema.parse(document))
  expect(result.value.document.plates[0].setup.stock).not.toHaveProperty(
    "cutouts"
  )
})
