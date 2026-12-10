import { createHash, createPublicKey, verify } from "node:crypto"
import { createReadStream } from "node:fs"

/**
 * NuVoxel's release signing key, the same one every NuVoxel firmware repository compiles in
 * (github.com/nuvoxel/nv-update, docs/MANIFEST.md). A release whose manifest.json.sig verifies
 * against it is reported as Official. The private key stays on the maintainer's machine.
 */
export const NUVOXEL_RELEASE_PUBKEY = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE4QFFE5OtgMdnBgkVmN/VS/e3ySve
Y5CDYlgEnOkPpzuNjoC9vM/aMTlHZmULwdwna6jTSpNfuVgzlNMTFG2MTg==
-----END PUBLIC KEY-----
`

/** One file of a desktop release, as scripts/release-manifest.mjs lists it. */
export interface ManifestFile {
  path: string
  sha256: string
  /** Base64, as electron-updater's latest-mac.yml and latest.yml give it. */
  sha512: string
  size: number
}

/** The part of a NuVoxel release manifest the desktop app reads. */
export interface ReleaseManifest {
  name: string
  version: string
  /** Read from a downloaded file, so any part of it may be missing. */
  builds?: {
    image?: string
    platform?: string
    ota?: ManifestFile
    parts?: ManifestFile[]
  }[]
  nuvoxel?: { schema?: number; tag?: string }
}

/**
 * - official: the manifest is signed with NuVoxel's key and lists this update's file with the
 *   same hash electron-updater checks the download against.
 * - unsigned: no manifest, no signature, or a signature from another key (an owner's own build, a
 *   fork). It installs only after a warning.
 * - mismatch: the signed manifest disagrees with the update (another version, or a file whose
 *   hash differs). The release was changed after signing, so it is never installed.
 */
export type ReleaseTrust =
  | { status: "official"; manifest: ReleaseManifest }
  | { status: "unsigned"; reason: string }
  | { status: "mismatch"; reason: string }

/** True when sig is NuVoxel's DER-encoded ECDSA P-256 signature over SHA-256 of the exact bytes. */
export function signatureValid(
  manifest: Uint8Array,
  signature: Uint8Array,
  publicKeyPem: string = NUVOXEL_RELEASE_PUBKEY
): boolean {
  try {
    const key = createPublicKey(publicKeyPem)
    return verify("sha256", manifest, { key, dsaEncoding: "der" }, signature)
  } catch {
    return false
  }
}

/** The update electron-updater found: its version and the files it lists with their sha512. */
export interface FoundUpdate {
  version: string
  files: readonly { url: string; sha512: string }[]
}

const baseName = (url: string) =>
  decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() ?? "")

/**
 * Decides how far to trust an update from its release's manifest.json and manifest.json.sig
 * (either may be missing). Every file the update lists must appear in the signed manifest with
 * the same sha512; electron-updater then refuses a download whose sha512 differs, so the signature
 * covers the bytes that install.
 */
export function releaseTrust(
  update: FoundUpdate,
  manifestBytes: Uint8Array | null,
  signature: Uint8Array | null,
  publicKeyPem: string = NUVOXEL_RELEASE_PUBKEY
): ReleaseTrust {
  if (!manifestBytes)
    return { status: "unsigned", reason: "The release has no manifest.json." }
  if (!signature)
    return {
      status: "unsigned",
      reason: "The release's manifest is not signed.",
    }
  if (!signatureValid(manifestBytes, signature, publicKeyPem))
    return {
      status: "unsigned",
      reason: "The release is signed, but not by NuVoxel.",
    }
  let manifest: ReleaseManifest
  try {
    manifest = JSON.parse(
      new TextDecoder().decode(manifestBytes)
    ) as ReleaseManifest
  } catch {
    return { status: "mismatch", reason: "The signed manifest cannot be read." }
  }
  if (manifest.version !== update.version)
    return {
      status: "mismatch",
      reason: `The signed manifest is for version ${manifest.version}, not ${update.version}.`,
    }
  if (update.files.length === 0)
    return { status: "mismatch", reason: "The update lists no files to check." }
  const listed = new Map<string, ManifestFile>()
  for (const build of manifest.builds ?? [])
    for (const file of [build.ota, ...(build.parts ?? [])])
      if (file) listed.set(file.path, file)
  for (const file of update.files) {
    const name = baseName(file.url)
    const signed = listed.get(name)
    if (!signed)
      return {
        status: "mismatch",
        reason: `The signed manifest does not list ${name}.`,
      }
    if (signed.sha512 !== file.sha512)
      return {
        status: "mismatch",
        reason: `${name} differs from the file NuVoxel signed.`,
      }
  }
  return { status: "official", manifest }
}

/** The sha256 of a file, in hex. */
export function fileSha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256")
    createReadStream(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")))
  })
}

/**
 * A second check once the file is on disk: its sha256 is the one the signed manifest lists for
 * it. electron-updater has already checked its sha512, so this fails only if the file changed
 * on disk.
 */
export async function downloadMatches(
  manifest: ReleaseManifest,
  file: string
): Promise<boolean> {
  // electron-updater keeps the download under its own name, so any listed file may match.
  const sha256 = await fileSha256(file)
  return (manifest.builds ?? []).some((build) =>
    [build.ota, ...(build.parts ?? [])].some(
      (entry) => entry?.sha256 === sha256
    )
  )
}
