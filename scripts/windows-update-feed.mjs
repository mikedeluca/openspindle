// Updates the Windows update feed after the installer is signed outside electron-builder.
//
// electron-builder writes latest.yml and the installer's blockmap as it builds the installer.
// Signing through SignPath afterwards changes the file, so the size and sha512 in latest.yml,
// which electron-updater checks every download against, and the blockmap no longer match it.
// This writes the blockmap again with electron-builder's own code and puts the signed file's
// size and sha512 into latest.yml. See docs/releasing.md#signing-on-windows.
//
//   node scripts/windows-update-feed.mjs release/NuVoxel-Machines-Setup-<version>.exe release/latest.yml

import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const [installer, feed] = process.argv.slice(2);
if (!installer || !feed) {
  console.error("Usage: node scripts/windows-update-feed.mjs <installer.exe> <latest.yml>");
  process.exit(2);
}

const require = createRequire(import.meta.url);
// electron-builder (app-builder-lib) writes NSIS blockmaps with this function; it returns the
// file's size and its sha512 in base64, the form latest.yml uses.
const { buildBlockMap } = require("app-builder-lib/out/targets/blockmap/blockmap.js");
const { size, sha512 } = await buildBlockMap(installer, "gzip", `${installer}.blockmap`);

const name = path.basename(installer);
const lines = (await readFile(feed, "utf8")).split(/\r?\n/);

// The feed must describe this installer and nothing else, so that every hash in it is the
// installer's.
const urls = lines.filter((line) => /^\s*- url: /.test(line)).map((line) => line.replace(/^\s*- url: /, "").trim());
const feedPath = lines.find((line) => line.startsWith("path: "))?.slice("path: ".length).trim();
if (urls.length !== 1 || urls[0] !== name || feedPath !== name) {
  console.error(`${feed} does not describe ${name} alone: files ${JSON.stringify(urls)}, path ${feedPath}`);
  process.exit(1);
}

let hashes = 0;
let sizes = 0;
const updated = lines.map((line) => {
  const hash = /^(\s*)sha512: /.exec(line);
  if (hash) {
    hashes += 1;
    return `${hash[1]}sha512: ${sha512}`;
  }
  const fileSize = /^(\s+)size: /.exec(line);
  if (fileSize) {
    sizes += 1;
    return `${fileSize[1]}size: ${size}`;
  }
  return line;
});
if (hashes === 0 || sizes !== 1) {
  console.error(`${feed} has ${hashes} sha512 and ${sizes} size entries; expected the installer's`);
  process.exit(1);
}

await writeFile(feed, updated.join("\n"));
console.log(`${feed}: ${name}, ${size} bytes, sha512 ${sha512}; wrote ${name}.blockmap`);
