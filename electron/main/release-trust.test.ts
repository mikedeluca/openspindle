import assert from "node:assert/strict"
import { generateKeyPairSync, sign } from "node:crypto"
import { describe, test } from "vitest"
import {
  NUVOXEL_RELEASE_PUBKEY,
  releaseTrust,
  signatureValid,
} from "./release-trust.ts"

const nuvoxel = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
const other = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
const pem = nuvoxel.publicKey.export({ type: "spki", format: "pem" }).toString()

const update = {
  version: "0.5.0",
  files: [{ url: "NuVoxel-Machines-0.5.0-universal.zip", sha512: "zip512" }],
}
const manifest = (version = "0.5.0", sha512 = "zip512") =>
  new TextEncoder().encode(
    JSON.stringify({
      name: "NuVoxel Machines",
      version,
      builds: [
        {
          image: "nuvoxel-machines-mac",
          platform: "darwin",
          ota: {
            path: "NuVoxel-Machines-0.5.0-universal.zip",
            sha256: "a",
            sha512,
            size: 1,
          },
          parts: [
            {
              path: "NuVoxel-Machines-0.5.0-universal.dmg",
              sha256: "b",
              sha512: "dmg",
              size: 1,
            },
          ],
        },
      ],
      nuvoxel: { schema: 1, tag: `v${version}` },
    })
  )
const signed = (bytes: Uint8Array, key = nuvoxel.privateKey) =>
  sign("sha256", bytes, { key, dsaEncoding: "der" })

describe("releaseTrust", () => {
  test("a manifest signed with NuVoxel's key that lists the update is Official", () => {
    const bytes = manifest()
    assert.equal(
      releaseTrust(update, bytes, signed(bytes), pem).status,
      "official"
    )
  })

  test("a release without a manifest or a signature is unsigned", () => {
    const bytes = manifest()
    assert.equal(releaseTrust(update, null, null, pem).status, "unsigned")
    assert.equal(releaseTrust(update, bytes, null, pem).status, "unsigned")
  })

  test("a signature from another key is unsigned", () => {
    const bytes = manifest()
    assert.equal(
      releaseTrust(update, bytes, signed(bytes, other.privateKey), pem).status,
      "unsigned"
    )
  })

  test("a manifest changed after signing does not verify", () => {
    const bytes = manifest()
    const signature = signed(bytes)
    const changed = manifest("0.5.0", "evil512")
    assert.equal(
      releaseTrust(update, changed, signature, pem).status,
      "unsigned"
    )
  })

  test("a signed manifest for another version or file hash is refused", () => {
    const older = manifest("0.4.9")
    assert.equal(
      releaseTrust(update, older, signed(older), pem).status,
      "mismatch"
    )
    const different = manifest("0.5.0", "other512")
    assert.equal(
      releaseTrust(update, different, signed(different), pem).status,
      "mismatch"
    )
    const unlisted = {
      ...update,
      files: [{ url: "Other.zip", sha512: "zip512" }],
    }
    const bytes = manifest()
    assert.equal(
      releaseTrust(unlisted, bytes, signed(bytes), pem).status,
      "mismatch"
    )
  })

  test("the built-in key is NuVoxel's P-256 release key", () => {
    assert.match(NUVOXEL_RELEASE_PUBKEY, /BEGIN PUBLIC KEY/)
    assert.equal(signatureValid(manifest(), Buffer.alloc(8)), false)
  })
})
