#!/usr/bin/env node
// Makes and checks the NuVoxel release manifest of a desktop release (docs/releasing.md).
//
//   node scripts/release-manifest.mjs make DIR     writes DIR/manifest.json
//   node scripts/release-manifest.mjs verify DIR   checks every listed file in DIR
//
// DIR holds what the release attaches: latest-mac.yml and/or latest.yml and the files they list.
// manifest.json follows NuVoxel's release manifest (github.com/nuvoxel/nv-update,
// docs/MANIFEST.md): one build per platform, its update file as `ota` and the other files as
// `parts`, each with its sha256, the sha512 electron-updater checks (base64) and its size.
// nv-release signs it as it signs firmware manifests: manifest.json.sig, ECDSA P-256 over
// SHA-256 of its exact bytes. The app reports a release whose signature verifies as Official.
// Node's standard library only: the release workflow runs it without npm ci.
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

const FEEDS = [
  { file: "latest-mac.yml", image: "nuvoxel-machines-mac", platform: "darwin" },
  { file: "latest.yml", image: "nuvoxel-machines-win", platform: "win32" },
  {
    file: "latest-linux.yml",
    image: "nuvoxel-machines-linux",
    platform: "linux",
  },
]

function die(message) {
  console.error(`release-manifest: ${message}`)
  process.exit(1)
}

/** The version and files of an electron-builder update feed (latest*.yml). */
export function readFeed(text) {
  const version = /^version:\s*['"]?([^'"\s]+)/m.exec(text)?.[1]
  const files = []
  let current = null
  for (const line of text.split("\n")) {
    const item = /^\s*-\s+url:\s*['"]?([^'"]+?)['"]?\s*$/.exec(line)
    if (item) {
      current = { url: item[1] }
      files.push(current)
      continue
    }
    const field = /^\s+(sha512|size):\s*['"]?([^'"]+?)['"]?\s*$/.exec(line)
    if (field && current)
      current[field[1]] = field[1] === "size" ? Number(field[2]) : field[2]
    else if (/^\S/.test(line)) current = null
  }
  return { version, files }
}

function digest(file, algorithm, encoding) {
  return createHash(algorithm).update(readFileSync(file)).digest(encoding)
}

function describe(dir, name) {
  const file = path.join(dir, name)
  if (!existsSync(file)) die(`${name} is listed but not in ${dir}`)
  return {
    path: name,
    sha256: digest(file, "sha256", "hex"),
    sha512: digest(file, "sha512", "base64"),
    size: readFileSync(file).length,
  }
}

function make(dir) {
  const pkg = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8")
  )
  const builds = []
  let version
  for (const feed of FEEDS) {
    const file = path.join(dir, feed.file)
    if (!existsSync(file)) continue
    const parsed = readFeed(readFileSync(file, "utf8"))
    if (!parsed.version || parsed.files.length === 0)
      die(`${feed.file} lists no version or files`)
    if (version && parsed.version !== version)
      die(`${feed.file} is version ${parsed.version}, others are ${version}`)
    version = parsed.version
    const [ota, ...parts] = parsed.files.map((entry) => {
      const described = describe(dir, entry.url)
      if (entry.sha512 && entry.sha512 !== described.sha512)
        die(`${entry.url} differs from the sha512 in ${feed.file}`)
      return described
    })
    builds.push({
      image: feed.image,
      platform: feed.platform,
      ota,
      ...(parts.length ? { parts } : {}),
    })
  }
  if (builds.length === 0)
    die(`no latest-mac.yml, latest.yml or latest-linux.yml in ${dir}`)
  const manifest = {
    name: pkg.productName ?? "NuVoxel Machines",
    version,
    builds,
    nuvoxel: { schema: 1, tag: `v${version}`, kind: "desktop" },
  }
  writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  )
  console.log(
    `wrote ${path.join(dir, "manifest.json")}: ${version}, ${builds.map((b) => b.image).join(", ")}`
  )
}

function verify(dir) {
  const manifest = JSON.parse(
    readFileSync(path.join(dir, "manifest.json"), "utf8")
  )
  const problems = []
  if (manifest.nuvoxel?.tag !== `v${manifest.version}`)
    problems.push("tag does not match version")
  for (const build of manifest.builds ?? []) {
    for (const entry of [build.ota, ...(build.parts ?? [])]) {
      const file = path.join(dir, entry.path)
      if (!existsSync(file)) {
        problems.push(`${entry.path} missing`)
        continue
      }
      const actual = describe(dir, entry.path)
      for (const key of ["sha256", "sha512", "size"])
        if (actual[key] !== entry[key])
          problems.push(`${entry.path}: ${key} differs`)
    }
  }
  if (problems.length) die(problems.join("\n"))
  console.log(`${path.join(dir, "manifest.json")}: every file matches`)
}

const [command, dir] = process.argv.slice(2)
if (import.meta.url === `file://${process.argv[1]}`) {
  if (!dir) die("usage: release-manifest.mjs make|verify DIR")
  if (command === "make") make(dir)
  else if (command === "verify") verify(dir)
  else die(`unknown command ${command}`)
}
