# Releasing

`npm run dist:mac` builds `release/NuVoxel-Machines-<version>-universal.dmg`, and the `-universal.zip` that installed apps update from: one app for Apple silicon and Intel, signed with a Developer ID Application certificate, notarized by Apple and stapled, so it opens on any Mac without a Gatekeeper warning. `npm run package:mac` is the quick build for this Mac only: an ad-hoc signed `release/mac*/NuVoxel Machines.app`, not notarized.

`npm run dist:win` builds `release/NuVoxel-Machines-Setup-<version>.exe`, the Windows installer, for x64, which Windows on Arm runs emulated. It installs NuVoxel Machines for the user who runs it, in `%LOCALAPPDATA%\Programs\nuvoxel-machines`, without administrator rights, and installed apps update from it. Release builds are signed through SignPath once it is set up ([Signing on Windows](#signing-on-windows)). `npm run package:win` builds the same without reading `.env`; both run on macOS as well as on Windows.

Packaged apps keep only Electron's English resources (`electronLanguages` in [electron-builder.yml](../electron-builder.yml): `en` on macOS, `en-US` on Windows, which names them by region), as the interface is English: without Chromium's other translations the app is 50 MB smaller, and whatever the computer's language, Chromium's locale is en-US (times and numbers the app formats with the default locale look as they do in the US) and macOS's own dialogs are in English.

## Versions

Versions follow semantic versioning. [release-please](https://github.com/googleapis/release-please) sets the next one from the titles of the pull requests merged since the last release ([Pull requests](../README.md#pull-requests)): a `fix` or `perf` raises the patch version, a `feat` the minor version, and a breaking change (`feat!:`) the minor version while the version is below 1.0.0 and the major version after. The release pull request writes it into package.json, package-lock.json and `.release-please-manifest.json`; nobody edits it by hand. To release a particular version, such as 1.0.0, end a pull request's description with the line `Release-As: 1.0.0`, and the release pull request takes that version. A release pull request opens only when there is something for the release notes: a `feat`, `fix`, `perf` or `revert` merged since the last release.

A release from GitHub Actions takes the release workflow's run number as its build number (`CFBundleVersion` on macOS, the last part of the file version on Windows), which grows from one release to the next; local builds use the version as their build number. The About panel on macOS shows both, as in "Version 0.2.0 (57)"; dev and preview runs show package.json's version as "(dev)".

## Credits

The About panel credits the open-source software the app includes, with the license texts. Every production build (`npm run build`, `start`, and the `package` and `dist` scripts) records the npm packages each bundle contains, their licenses and copyright notices in `build/third-party-notices.json` ([tools/vite/third-party.ts](../tools/vite/third-party.ts)), together with Electron and the stylesheets Tailwind compiles in; commit the file when it changes, as dev runs read it. Packaged apps carry it among their resources (`Contents/Resources` on macOS, `resources` beside `NuVoxel Machines.exe` on Windows), with Electron's license and `LICENSES.chromium.txt` for the Chromium, Node.js and other software Electron includes. electron-builder writes that file after packing ([tools/packaging/chromium-licenses.ts](../tools/packaging/chromium-licenses.ts)) from Electron's `LICENSES.chromium.html`, which repeats the same license texts for hundreds of components: every component keeps its homepage, copyright notices and license, and a passage that recurs is printed once and cited as `[Text N]`, 1.5 MB instead of 20 MB. The build fails if any component's text could not be rebuilt from the file. Both license files come with Electron's binary, which the electron package downloads only when something first runs it, not on `npm ci`: the `package` and `dist` scripts download it first when it is missing. That is the binary for the computer that builds, so a Windows installer built on a Mac carries the Mac's Electron licenses, which list nearly the same components; releases build each app on its own system. On Windows, whose About panel is a message box too small for the credits, **Help › Open-Source Licenses** opens them as a text file ([about.ts](../electron/main/about.ts)). A package whose license files lack its copyright notice gets one in the tool's `ATTRIBUTIONS`, as occt-import-js does; a package that publishes no license text at all gets the standard text of the license its package.json names, in `LICENSE_TEXTS`, as lazy-val (electron-updater's) does.

## Releases from GitHub Actions

`main` is the trunk: every change reaches it as a squash-merged pull request that passed CI, and every release is cut from it. [ci.yml](../.github/workflows/ci.yml) runs `npm ci`, the typecheck, lint, Prettier check and build on every pull request and every push to `main`, and fails when the build changes the committed `build/third-party-notices.json`; [pr-title.yml](../.github/workflows/pr-title.yml) checks that a pull request's title is a Conventional Commit. On release pull requests CI also packages the app on macOS and Windows runners, so a packaging problem shows before the release is tagged, and keeps the builds for testers ([Trying the next release](#trying-the-next-release)).

After checks pass on `main`, **Checks and desktop builds** calls [release.yml](../.github/workflows/release.yml) in the upstream repository and in forks that configure a release app.

1. release-please keeps a release pull request open, titled `chore(main): release <version>`. It raises the version and adds the release's section to CHANGELOG.md, and every merge to `main` updates it. It changes nothing else, so it can stay open until you want a release.
2. Merging it releases. release-please tags the merge commit `v<version>` and creates a draft GitHub release whose notes are the new CHANGELOG.md section ([release-please-config.json](../release-please-config.json)). Two build jobs check out that commit and run `npm ci`. On a macOS runner, `npm run dist:mac` builds with the build number above; the job checks that the app carries its notarization ticket and the update feed, and attaches the DMG, the zip, their blockmaps and `latest-mac.yml` to the draft. On a Windows runner, `npm run dist:win` builds the installer; the job checks for the update feed and attaches the installer, its blockmap and `latest.yml`. Once both have, the manifest job attaches `manifest.json`, which lists every file with its sha256 and sha512 ([scripts/release-manifest.mjs](../scripts/release-manifest.mjs)), and the release stays a draft.
3. On the maintainer's Mac, `scripts/sign-release.sh v<version> --publish` downloads the draft's files, checks every hash against the manifest, signs it with NuVoxel's release key (`~/.nuvoxel/release-key/private.pem`, never in CI or a repository), checks the signature with [build/nuvoxel-release-key.pem](../build/nuvoxel-release-key.pem), attaches `manifest.json.sig` and publishes the draft as the latest release, "NuVoxel Machines <version>". Published releases are immutable, so the signature goes on first; without `--publish` it only signs.

Installed apps see a release only once it is published, with everything attached. When a build fails, the draft stays unpublished: if the cause lies outside the code (a secret, an Apple outage), fix it and **Re-run failed jobs**; if the code needs a change, delete the draft and its tag (`gh release delete v<version> --cleanup-tag`) and merge the fix, which the next release pull request releases under a new version. Runs of release.yml go one at a time, in push order; while one runs, only the newest waiting push is kept, and a merged release pull request whose run was dropped is released by the next run.

## Trying the next release

Every CI run on the release pull request builds the universal app from the pull request (`npm run package:mac -- --universal`) and links the zip from the run's summary for 14 days: the pull request's **Checks** tab → **CI** → **Summary**. Downloading it needs a GitHub account. It is the code merging would release, so testers can try it before it ships, but it is ad-hoc signed and not notarized:

- macOS blocks its first launch: open it once, then choose **Open Anyway** in System Settings → Privacy & Security.
- Quit an installed NuVoxel Machines first: the build uses the same data folder, and only one runs at a time.
- It does not update itself ([Updates](#updates)); install the release once it is published.

The same run builds the Windows installer (`npm run package:win`) and links it beside the zip. It is not signed ([Signing on Windows](#signing-on-windows)):

- Windows warns before it runs it: choose **More info**, then **Run anyway**.
- It replaces an installed NuVoxel Machines and uses the same data folder.
- It does not update to the release it becomes: install that once it is published.

**Run workflow** on the CI workflow builds both for any branch.

## Setting up the repository

Once, when the repository is created on GitHub (`OWNER/REPO` below), with the GitHub CLI and admin rights on the repository:

1. Squash merging only, with the pull request's title and description as the commit message, and merged branches deleted:

   ```sh
   gh repo edit OWNER/REPO --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false --delete-branch-on-merge
   gh api -X PATCH repos/OWNER/REPO -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY
   ```

2. The ruleset protecting `main`, [.github/rulesets/main.json](../.github/rulesets/main.json): no force pushes or deletion, linear history, and changes only through squash-merged pull requests whose conversations are resolved and whose Checks and PR title checks pass. Repository admins can bypass it when merging a pull request, never by pushing. After a change to the file, `gh api -X PUT repos/OWNER/REPO/rulesets/<id> --input .github/rulesets/main.json` updates it (`gh api repos/OWNER/REPO/rulesets` lists the ids).

   ```sh
   gh api -X POST repos/OWNER/REPO/rulesets --input .github/rulesets/main.json
   ```

3. The release app. release-please opens its pull request with a GitHub App's token, because pull requests opened with a workflow's own token start no workflows, so they would never get the checks `main` requires. Under Settings → Developer settings → GitHub Apps (the organization's, if one owns the repository), create an app with its webhook turned off and two repository permissions, Contents and Pull requests, both Read and write. Install it on this repository only, generate a private key, and store the app's client ID and the key:

   ```sh
   gh variable set RELEASE_APP_CLIENT_ID --repo OWNER/REPO --body <client ID>
   gh secret set RELEASE_APP_PRIVATE_KEY --repo OWNER/REPO < <app name>.private-key.pem
   ```

4. The `release` environment, whose secrets only runs on `main` can read:

   ```sh
   gh api -X PUT repos/OWNER/REPO/environments/release -F "deployment_branch_policy[protected_branches]=false" -F "deployment_branch_policy[custom_branch_policies]=true"
   gh api -X POST repos/OWNER/REPO/environments/release/deployment-branch-policies -f name=main -f type=branch
   ```

5. Immutable releases, so that nobody can change a published release's files or move its tag: `gh api -X PUT repos/OWNER/REPO/immutable-releases`.
6. Under Settings → Actions → General, **Require actions to be pinned to a full-length commit SHA**. The workflows pin every action, and Dependabot ([dependabot.yml](../.github/dependabot.yml)) proposes new pins and npm updates monthly.
7. Private vulnerability reporting, which [SECURITY.md](../SECURITY.md) points reporters to: `gh api -X PUT repos/OWNER/REPO/private-vulnerability-reporting`.

The `release` environment needs five secrets:

| Secret                     | Value                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `MAC_CERTIFICATE_P12`      | The Developer ID Application certificate and its private key, exported as `.p12`, base64-encoded |
| `MAC_CERTIFICATE_PASSWORD` | The password the `.p12` was exported with                                                        |
| `APPLE_API_KEY_P8`         | The App Store Connect API key file (`AuthKey_<key id>.p8`), as text                              |
| `APPLE_API_KEY_ID`         | That key's ID                                                                                    |
| `APPLE_API_ISSUER`         | The issuer ID shown above the list of keys                                                       |

To make them with the GitHub CLI:

1. In Keychain Access → login → My Certificates, right-click **Developer ID Application: …**, choose **Export**, save a `.p12` and give it a password. Then run `base64 -i DeveloperID.p12 | gh secret set MAC_CERTIFICATE_P12 --env release` and `gh secret set MAC_CERTIFICATE_PASSWORD --env release` (it asks for the password), and delete the `.p12`.
2. In App Store Connect → Users and Access → Integrations → App Store Connect API, add a team key with Developer access and download it (Apple offers the file once). Then run `gh secret set APPLE_API_KEY_P8 --env release < AuthKey_<key id>.p8`, `gh secret set APPLE_API_KEY_ID --env release --body <key id>` and `gh secret set APPLE_API_ISSUER --env release --body <issuer id>`.

Until the app and the secrets are set, the release workflow stops with an error naming this page. For private repositories, GitHub bills macOS and Windows runner minutes at higher rates than Linux ones.


## Packages on a fork

After checks pass on a fork's `main`, **Checks and desktop builds** produces an
unsigned Windows x64 NSIS installer and a Linux x64 AppImage. Find both downloads
in the run's **Summary** or **Artifacts** for 14 days. The package archives include
the commit ID, and the apps use the fork's GitHub Releases for update metadata.

- Use **Actions → Checks and desktop builds → Run workflow** to build a selected
  branch on demand. The manual run also offers an ad-hoc macOS build.
- For a versioned release on a fork without a release app, push a new
  `v<version>` tag at the intended release commit. The tag must match
  `package.json`. The run builds both packages and creates a draft GitHub
  Release with their update metadata. Publish the draft to make it available
  to installed apps. Each release uses a new version and tag.
- For a local Linux package, use Node 24, run `npm ci`, then run
  `npm run dist:linux -- --publish never`. The output goes to `release/`.
  If building for a fork locally, pass
  `-c.publish.owner=OWNER -c.publish.repo=REPOSITORY` to select its update feed.

On GitHub forks, enable Actions if the Actions tab prompts you to do so. A
packaging run confirms artifact creation. Verify app launch and NC import with
the simulator before using a new platform build with a machine.

## Secret and dependency scanning

NuVoxel's release signing key, and any other key or token, must never be committed. Two layers check for them, using the same configuration:

- **Before each commit**, `pre-commit install` once per checkout installs the hooks in [.pre-commit-config.yaml](../.pre-commit-config.yaml): gitleaks, detect-secrets and a private-key check.
- **On every pull request and push to `main`**, the Security workflow ([security.yml](../.github/workflows/security.yml)) runs gitleaks on the files and the new commits, and detect-secrets against [.secrets.baseline](../.secrets.baseline). Trivy also checks the npm dependencies for known high and critical vulnerabilities, along with secrets and workflow misconfiguration.

A finding that turns out to be harmless, such as an example value in the docs, is accepted with its reason: in [.gitleaks.toml](../.gitleaks.toml)'s allowlist, by updating the baseline (`detect-secrets scan --baseline .secrets.baseline`, then `detect-secrets audit .secrets.baseline`), or in [.trivyignore](../.trivyignore). A real secret is revoked or rotated first, then removed.

## Updates

Packaged apps update themselves from NuVoxel's GitHub releases ([updates.ts](../electron/main/updates.ts), with electron-updater) the way every NuVoxel device does ([nv-update](https://github.com/nuvoxel/nv-update)): they read the latest release's files at `https://github.com/nuvoxel/machine/releases/latest/download/`, never through the GitHub API, so the repository has to be public and there is no rate limit. When it builds the DMG and zip, or the Windows installer, electron-builder writes the feed, `latest-mac.yml` or `latest.yml`, beside them, and `app-update.yml`, which names the repository in [electron-builder.yml](../electron-builder.yml), into the app. `npm run package:mac` builds have no DMG or zip and so neither file: their apps cannot update and, like a dev run, say so under **Check for Updates…**.

An app checks ten seconds after launch and every four hours. Before anything downloads it reads the release's `manifest.json` and `manifest.json.sig` ([release-trust.ts](../electron/main/release-trust.ts)):

- **Official**: the signature verifies against NuVoxel's release key (ECDSA P-256 over SHA-256 of the manifest's exact bytes, the key and format nv-update uses for firmware), and the manifest lists the update's files with the sha512 that electron-updater checks every download against. The zip, or on Windows the installer, downloads in the background and installs when the app quits; before **Restart Now** the app also checks the download's sha256 against the manifest.
- **Unsigned**: no manifest, no signature, or another key's signature, as an owner's own build or a fork's release has. Nothing downloads until the user agrees to a warning, from a notification or **Check for Updates…**; then it installs like an Official one.
- **Changed after signing**: the signed manifest names another version, or a file whose hash differs. It is never installed, and the app says so.

A notification says when an update is ready; clicking it, or **Restart to Install Update…** in the app menu (the Help menu on Windows), shows whether it is Official, the release notes, **Restart Now**, **Later** and **Release Notes** (the release's page). Restarting asks the same questions as quitting (a running job, unsaved changes), so an update never interrupts a job; when declined, it installs at the next quit. Updates download whole: the previous version's blockmap is not under `latest/download/`.

The release notes are the release's section of CHANGELOG.md: the titles of the `feat`, `fix`, `perf` and `revert` pull requests merged since the previous release, under Features, Bug Fixes, Performance and Reverts, so titles should read well to people using the app. The update dialog shows their first lines as text. macOS (Squirrel.Mac) accepts only an update signed by the same team, and replaces only an app that can be replaced: run from /Applications, not from the DMG. On Windows the installer runs without showing itself; electron-updater checks an update's Authenticode signature only against a publisher named in `app-update.yml`, which unsigned builds leave out, so the NuVoxel manifest signature is what vouches for it.

## Signing on Windows

Windows releases are signed through [SignPath Foundation](https://signpath.org), which signs open-source projects' releases for free with its own certificate: Windows then names SignPath Foundation as the publisher, and SmartScreen stops warning once the certificate has built up reputation. Until SignPath is set up, the installer ships unsigned and Windows warns before it runs it ("Windows protected your PC") until the user chooses **More info**, then **Run anyway**. The foundation signs only what a project already releases, so the first Windows releases ship unsigned.

[.github/actions/windows-installer](../.github/actions/windows-installer/action.yml) builds the installer for both release paths, release.yml and a fork's release tag ([Packages on a fork](#packages-on-a-fork)). With SignPath set up it:

1. Builds the installer as before, then uploads the unpacked app, `release/win-unpacked`, as a run artifact and submits a signing request with the artifact configuration `app`, which signs `NuVoxel Machines.exe`.
2. Packs the installer again from the signed app (`electron-builder --prepackaged`), uploads it and submits a second request with the artifact configuration `installer`, which signs `NuVoxel-Machines-Setup-<version>.exe`.
3. Writes `latest.yml` and the blockmap again for the signed installer ([scripts/windows-update-feed.mjs](../scripts/windows-update-feed.mjs)): signing changes the file, and installed apps check every download against the size and sha512 in `latest.yml`.

Each request waits, up to 45 minutes, for an approver to approve it in SignPath, so a signed Windows build takes two approvals. SignPath fetches each artifact from the run itself and checks that it came from this repository's workflow on GitHub-hosted runners, so only what this repository builds can be signed. On a fork's tag path only release tags are signed; pushes to `main` build unsigned packages without asking anyone. The artifact configurations are kept in [.signpath/artifact-configurations](../.signpath/artifact-configurations): they restrict each file to its name, the product name and the release's version, as SignPath Foundation requires. Change them in SignPath and here together.

SignPath Foundation's [terms](https://signpath.org/terms) also ask for an OSI-approved license, a release that already exists in the form to be signed, the [code signing policy](../CODE_SIGNING.md) linked from the project's home page with the team's roles and a privacy statement, multi-factor sign-in for everyone on the team on GitHub and SignPath, and a person's approval of every signing request.

### Setting up SignPath

Once the foundation has accepted the project and SignPath has created its organization:

1. In SignPath, link the predefined **GitHub.com** trusted build system to the project, and install the SignPath GitHub App on this repository.
2. Under the project's **Artifact Configurations**, add `app` and `installer` with the contents of the two files in `.signpath/artifact-configurations`.
3. In the `release-signing` signing policy, allow only release tags (`refs/tags/v*`) and, for release.yml, `main`, and require an approver's approval.
4. Create a CI user with the Submitter role on that policy and an API token, then store the token and the IDs:

   ```sh
   gh secret set SIGNPATH_API_TOKEN --repo OWNER/REPO
   gh variable set SIGNPATH_ORGANIZATION_ID --repo OWNER/REPO --body <organization ID>
   gh variable set SIGNPATH_PROJECT_SLUG --repo OWNER/REPO --body <project slug>
   gh variable set SIGNPATH_SIGNING_POLICY_SLUG --repo OWNER/REPO --body release-signing
   ```

   The token is a repository secret because a fork's release tag cannot use the `release` environment, which only `main` deploys to. It can only ask for signatures, each of which an approver still approves.

Without all four, the action builds the installer unsigned and says so in the run's notices. electron-updater checks an update's Authenticode signature only against a publisher named in `app-update.yml`, and the build names none, so the NuVoxel manifest signature is still what vouches for an update ([Updates](#updates)).

## Releasing from a Mac

This needs the Developer ID Application certificate in the login keychain (only the team's Account Holder can create one: Xcode → Settings → Accounts → Manage Certificates → + → Developer ID Application) and a notarytool keychain profile, made once with `xcrun notarytool store-credentials spinnvill-notary --apple-id <Apple ID> --team-id <team id>` and an app-specific password from account.apple.com.

Copy `.env.example` to `.env`, which git ignores, and set `CSC_NAME` to the certificate's name without "Developer ID Application: " and `APPLE_KEYCHAIN_PROFILE` to the profile. `npm run dist:mac` reads it; variables already set in the shell win. The first signing asks whether `codesign` may use the certificate's key: **Always Allow** saves a prompt per file. `spctl --assess -vv "release/mac-universal/NuVoxel Machines.app"` reports `source=Notarized Developer ID` for a good build.

## Error reports

Apps report errors to Sentry ([architecture.md](architecture.md#errors-and-logs)) when they were built with its DSN, `SENTRY_DSN`, which says where reports go and is not a secret. Every build takes it from the environment or `.env` (dev runs too: their reports say `development`, releases `production`), and a build without one reports nothing. Reports name the release `spinnvill@<version>`.

Release builds also upload their source maps, so that reports show the source rather than the minified bundles, and then delete them: the app ships without them. That takes a Sentry auth token, `SENTRY_AUTH_TOKEN` (an organization token, from Sentry's Settings → Auth Tokens), with `SENTRY_ORG` and `SENTRY_PROJECT`, the organization's and the project's slugs. A build uploads only when the token is in its environment: `npm run dist:mac` reads it from `.env`, and `npm run build` and dev runs never upload. A failed upload does not stop the build; its reports show minified code.

The release workflow's build takes the DSN, the organization and the project from the repository's Actions variables, and the token from the `release` environment's secrets:

```sh
gh variable set SENTRY_DSN --repo OWNER/REPO --body <DSN>
gh variable set SENTRY_ORG --repo OWNER/REPO --body <organization slug>
gh variable set SENTRY_PROJECT --repo OWNER/REPO --body <project slug>
gh secret set SENTRY_AUTH_TOKEN --repo OWNER/REPO --env release
```

## What signing and notarization do

- Signing, on this Mac or the runner, proves the app comes from the certificate's team and has not changed since. The app runs with the hardened runtime and electron-builder's default entitlements: `allow-jit` and `allow-unsigned-executable-memory` for V8 and WebAssembly, and `disable-library-validation` as provided by Electron's default entitlements.
- Before signing, electron-builder flips Electron's fuses (`electronFuses` in [electron-builder.yml](../electron-builder.yml)), so the signature covers them. The packaged app loads only its own `app.asar` and checks it against the hash in its Info.plist, and it ignores `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS`, `--inspect` and `SIGUSR1`: nobody can run their own Node.js code inside the signed app. `npx @electron/fuses read --app <path to NuVoxel Machines.app>` lists them. Development runs use Electron from node_modules, which keeps all of them.
- Notarization uploads a zip of the signed app to Apple's notary service, which checks it for malware and signing problems and issues a ticket for those exact files; electron-builder staples the ticket to the app, so Gatekeeper accepts it offline. It is automated, not App Review, and takes a few minutes. A signed app that is not notarized is blocked on other Macs like an unsigned one.
- The DMG itself is not signed (electron-builder's default): the stapled app inside it carries the notarization.
- Without a signing certificate the build fails (`forceCodeSigning`). Without notarization credentials electron-builder only warns and skips notarization, which the release job's check catches.
- electron-builder 26 keeps signing options directly under `mac` and takes `APPLE_API_KEY` as a file path; version 27 moves the options under `mac.sign` and takes the key's contents, base64-encoded.
