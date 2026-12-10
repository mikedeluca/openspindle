import { expect, test, vi } from "vitest"
import type { Stock } from "@/domain/stock/stock"
import type { StoragePort } from "@/platform/host"
import { libraryRepository } from "./library-document"

const stock: Stock = {
  id: "aluminium",
  name: "Aluminium",
  material: "Metal",
  width: 150,
  depth: 100,
  height: 5,
  color: "#888888",
}
const data = {
  tools: [],
  stocks: [stock],
  defaultToolId: null,
  defaultStockId: stock.id,
  laserMaterials: [],
}

/** Storage that holds nothing until a test says what it reads. */
function fakeStorage() {
  return {
    read: vi.fn(async () => null as string | null),
    write: vi.fn(async () => {}),
    backup: vi.fn(async () => ({}) as never),
    remove: vi.fn(async () => {}),
  } satisfies StoragePort
}

test("version one of the stock library restores, with no laser materials", async () => {
  const storage = fakeStorage()
  const { laserMaterials: _none, ...first } = data
  vi.mocked(storage.read).mockResolvedValue(
    JSON.stringify({ version: 1, data: first })
  )
  expect(await libraryRepository(storage).load()).toEqual({
    status: "loaded",
    value: data,
    issues: [],
  })
})

test("version three stores and restores the cut-outs", async () => {
  const shaped = {
    ...data,
    stocks: [
      {
        ...stock,
        cutouts: [{ x: 30, y: 20, width: 120, depth: 80 }],
      },
    ],
  }
  const storage = fakeStorage()
  const repository = libraryRepository(storage)
  await repository.save(shaped)
  const saved = JSON.stringify({ version: 3, data: shaped })
  expect(storage.write).toHaveBeenCalledWith("library", saved)
  vi.mocked(storage.read).mockResolvedValue(saved)
  expect(await repository.load()).toEqual({
    status: "loaded",
    value: shaped,
    issues: [],
  })
})
