#!/usr/bin/env bash
# Signs a draft desktop release as Official, on the maintainer's machine (docs/releasing.md).
#
#   scripts/sign-release.sh v0.5.0 [--publish]
#
# Downloads the draft's manifest.json and the files it lists, checks every hash, signs the
# manifest with NuVoxel's release key (ECDSA P-256, as nv-release signs firmware), checks the
# signature with the public key, and attaches manifest.json.sig. With --publish it then publishes
# the draft as the latest release. Published releases cannot change, so sign before publishing.
# The private key never leaves this machine: NUVOXEL_RELEASE_KEY, default
# ~/.nuvoxel/release-key/private.pem.
set -euo pipefail

tag="${1:?usage: sign-release.sh TAG [--publish]}"
publish="${2:-}"
key="${NUVOXEL_RELEASE_KEY:-$HOME/.nuvoxel/release-key/private.pem}"
here="$(cd "$(dirname "$0")" && pwd)"
pubkey="$here/../build/nuvoxel-release-key.pem"
repo="${GH_REPO:-nuvoxel/machine}"

[ -f "$key" ] || { echo "No release key at $key" >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

gh release download "$tag" -R "$repo" -D "$work" \
  -p manifest.json -p '*.zip' -p '*.dmg' -p '*.exe' -p '*.AppImage' -p '*.deb'
node "$here/release-manifest.mjs" verify "$work"
openssl dgst -sha256 -sign "$key" -out "$work/manifest.json.sig" "$work/manifest.json"
openssl dgst -sha256 -verify "$pubkey" -signature "$work/manifest.json.sig" "$work/manifest.json"
gh release upload "$tag" -R "$repo" "$work/manifest.json.sig" --clobber
echo "Signed $tag."

if [ "$publish" = "--publish" ]; then
  version="${tag#v}"
  gh release edit "$tag" -R "$repo" --title "NuVoxel Machines $version" --draft=false --latest
  echo "Published $tag."
else
  echo "Publish it with: gh release edit $tag -R $repo --draft=false --latest"
fi
