# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

This policy covers the Windows releases of NuVoxel Machines, the desktop app in this repository, which [NuVoxel](https://nuvoxel.com) maintains and releases from [nuvoxel/machine](https://github.com/nuvoxel/machine). They are to be signed through SignPath Foundation's program for open-source projects; until the project is accepted they ship unsigned ([Signing on Windows](docs/releasing.md#signing-on-windows)). The Mac app is not signed with a Developer ID certificate or notarized yet, and is outside this policy.

## What is signed

Only what this repository's workflows build on GitHub-hosted runners from this repository's source, at a release tag: `NuVoxel Machines.exe`, the app's own executable, and the installer, `NuVoxel-Machines-Setup-<version>.exe` ([.github/actions/windows-installer](.github/actions/windows-installer/action.yml)). SignPath checks every file it signs against [the artifact configurations](.signpath/artifact-configurations), including its product name and version. Nothing built elsewhere, from other source or by anyone else is signed. The libraries and helpers that come with Electron, beside `NuVoxel Machines.exe`, and the native modules of the npm packages the app uses are those projects' own and are not signed by this project.

## Team roles

- Committers and reviewers: [@mikedeluca](https://github.com/mikedeluca)
- Approvers: [@mikedeluca](https://github.com/mikedeluca)

Every change reaches `main` through a pull request that passed CI; a pull request from anyone else is merged only by a reviewer, after review. An approver approves every signing request in SignPath. Team members must use multi-factor authentication for GitHub and SignPath.

This repository is a fork of [OpenSpindle](https://github.com/openspindle/openspindle) and keeps its history, its contributors' work and their MIT license ([LICENSE](LICENSE)). The people above are those who commit to, review and release this repository today.

## Privacy

The app sends information to other computers only as follows:

- **Error reports** go to [Sentry](https://sentry.io/privacy/) when something goes wrong, and only from builds made with a Sentry DSN ([Error reports](docs/releasing.md#error-reports)): automatically, until **Settings › Privacy › Send error reports automatically** is turned off, and from then on only the reports the user sends from the error dialog. They hold the error, the app's and the system's versions and the log's last lines, and no user name, IP address or host name. Feedback, which only the user sends, goes there too, with what the user attaches.
- **Update checks** ask this repository's releases on [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for a newer version ten seconds after launch and every four hours, and download it when there is one.
- **The machine:** the app listens for CNC machines' announcements on the local network and talks to the machine the user connects to, and to its camera.
- **Fusion 360:** the add-in and the app talk only on the same computer.

Links in the app open in the browser, and only when the user follows them.
