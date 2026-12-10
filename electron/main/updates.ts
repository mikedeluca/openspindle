import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { Menu, Notification, app, dialog, net, shell } from "electron"
import type { BrowserWindow, MessageBoxOptions } from "electron"
import electronUpdater from "electron-updater"
import type { UpdateDownloadedEvent, UpdateInfo } from "electron-updater"
import { log } from "./diagnostics/log"
import { UPDATE_CHECK_ITEM, UPDATE_INSTALL_ITEM } from "./menu"
import { releaseNotesText } from "./release-notes"
import { downloadMatches, releaseTrust } from "./release-trust"
import type { ReleaseTrust } from "./release-trust"

const FIRST_CHECK_DELAY_MS = 10_000
const CHECK_INTERVAL_MS = 4 * 60 * 60_000
const FETCH_TIMEOUT_MS = 30_000
/** electron-builder writes it into packaged apps when it knows the release repository. */
const feedFile = () => path.join(process.resourcesPath, "app-update.yml")

/** The GitHub repository whose releases the app updates from, as app-update.yml names it. */
function releaseRepository(): { owner: string; repo: string } | undefined {
  try {
    const feed = Object.fromEntries(
      readFileSync(feedFile(), "utf8")
        .split("\n")
        .flatMap((line) => {
          const entry = /^(\w+):\s*['"]?([^'"]*?)['"]?\s*$/.exec(line)
          return entry ? [[entry[1], entry[2]] as const] : []
        })
    )
    return feed.provider === "github" && feed.owner && feed.repo
      ? { owner: feed.owner, repo: feed.repo }
      : undefined
  } catch {
    return undefined
  }
}

/** A file of a release, or null when the release does not have it. */
async function fetchReleaseFile(url: string): Promise<Uint8Array | null> {
  const response = await net.fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

interface Found {
  info: UpdateInfo
  trust: ReleaseTrust
}

/**
 * Packaged apps update themselves from the GitHub releases the release workflow publishes
 * (docs/releasing.md), the way every NuVoxel device does (github.com/nuvoxel/nv-update): they
 * read the latest release's files at releases/latest/download/, never through the GitHub API,
 * shortly after launch and every four hours.
 *
 * Before anything downloads, the release's manifest.json and manifest.json.sig decide how far
 * the update is trusted (release-trust.ts):
 * - Official (signed with NuVoxel's key, and listing the update's files with the hashes
 *   electron-updater checks): it downloads in the background and installs when the app quits;
 *   a notification says when it is ready.
 * - Unsigned (no signature, or another key's: an owner's own build or a fork): nothing
 *   downloads until the user agrees to a warning, from the notification or Check for Updates….
 * - Changed after signing: never installed.
 * Restart to Install Update… shows the release notes and whether the update is Official, then
 * quits through the same prompts as any quit (a running job, unsaved changes) and relaunches the
 * new version. Dev runs, and builds made without a release repository (no app-update.yml among
 * their resources), do not update: Check for Updates… says so.
 */
export class AppUpdates {
  readonly enabled = app.isPackaged && existsSync(feedFile())
  private readonly repository = releaseRepository()
  /** An unsigned update waiting for the user's agreement before it downloads. */
  private found: Found | null = null
  /** The update being downloaded, and how far it is trusted. */
  private downloading: Found | null = null
  private ready: (Found & { file: string }) | null = null
  private checking = false
  /** Versions the user was already told about, so that a check every four hours does not repeat it. */
  private readonly announced = new Set<string>()
  /** A menu check found an update: offer to restart once it has downloaded. */
  private offerWhenReady = false
  /** Kept so that its click handler lives as long as the notification. */
  private notification: Notification | null = null

  constructor(private readonly window: () => BrowserWindow | null) {}

  private get name() {
    return app.getName()
  }

  start() {
    if (!this.enabled) return
    const { autoUpdater } = electronUpdater
    // What it checks, finds and downloads goes to the app's log.
    autoUpdater.logger = {
      error: (message: unknown) => log.error(String(message)),
      warn: (message: unknown) => log.warn(String(message)),
      info: (message: unknown) => log.info(String(message)),
      debug: (message: string) => log.debug(message),
    }
    // Nothing downloads or installs until the release's signature has been checked.
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    if (this.repository) {
      const { owner, repo } = this.repository
      autoUpdater.setFeedURL({
        provider: "generic",
        url: `https://github.com/${owner}/${repo}/releases/latest/download`,
      })
      // The previous version's blockmap is in an older release, not under latest/download.
      autoUpdater.disableDifferentialDownload = true
    }
    // Without a listener an "error" event would throw; a failed check waits for the next one.
    // The logger has recorded it.
    autoUpdater.on("error", () => undefined)
    autoUpdater.on("update-downloaded", (event) => void this.downloaded(event))
    const check = () => {
      if (this.ready || this.checking || this.downloading) return
      // A failed check or download waits for the next check.
      this.lookForUpdate(false).catch((error: unknown) => {
        log.warn("Update check failed", error)
      })
    }
    setTimeout(check, FIRST_CHECK_DELAY_MS)
    setInterval(check, CHECK_INTERVAL_MS)
  }

  /** App menu › Check for Updates…: checks now and says what it found. */
  async check(): Promise<void> {
    if (!this.enabled) {
      await this.inform({
        message: `This copy of ${this.name} does not update itself.`,
        detail: app.isPackaged
          ? `It was built without a release repository to check. Copies installed from ${this.name}'s releases update themselves.`
          : `Development runs do not check for updates. Copies installed from ${this.name}'s releases update themselves.`,
      })
      return
    }
    if (this.checking) return
    if (this.ready) return this.offerInstall(this.ready)
    if (this.downloading) {
      this.offerWhenReady = true
      await this.inform({
        message: `${this.name} ${this.downloading.info.version} is downloading.`,
        detail: `${this.name} offers to restart once it has downloaded.`,
      })
      return
    }
    try {
      const found = await this.lookForUpdate(true)
      if (!found)
        await this.inform({
          message: `${this.name} is up to date.`,
          detail: `Version ${app.getVersion()} is the latest.`,
        })
    } catch (error) {
      await this.inform({
        type: "warning",
        message: `${this.name} could not check for updates.`,
        detail: error instanceof Error ? error.message : String(error),
      })
    }
  }

  /** App menu › Restart to Install Update…: the release notes, then a restart if asked. */
  install() {
    if (this.ready) void this.offerInstall(this.ready)
  }

  /**
   * Checks the release feed and the release's signature, and acts on what it finds. Returns
   * false when there is no newer version.
   */
  private async lookForUpdate(fromMenu: boolean): Promise<boolean> {
    this.checking = true
    this.refreshMenu()
    try {
      const result = await electronUpdater.autoUpdater.checkForUpdates()
      if (!result?.isUpdateAvailable) return false
      const info = result.updateInfo
      const found =
        this.found?.info.version === info.version
          ? this.found
          : { info, trust: await this.trustOf(info) }
      log.info(`Update ${info.version}: ${describeTrust(found.trust)}`)
      switch (found.trust.status) {
        case "official":
          this.found = null
          this.download(found, fromMenu)
          if (fromMenu)
            await this.inform({
              message: `${this.name} ${info.version} is downloading.`,
              detail: `It is an Official NuVoxel release. You can keep working: ${this.name} offers to restart once it has downloaded, and installs it when you quit.`,
            })
          break
        case "unsigned":
          this.found = found
          if (fromMenu) await this.confirmUnsigned(found)
          else this.announce(found)
          break
        case "mismatch":
          this.found = null
          if (fromMenu || !this.announced.has(info.version)) {
            this.announced.add(info.version)
            await this.inform({
              type: "warning",
              message: `${this.name} ${info.version} will not be installed.`,
              detail: `${found.trust.reason} The release was changed after NuVoxel signed it, so ${this.name} does not trust it.`,
            })
          }
          break
      }
      return true
    } finally {
      this.checking = false
      this.refreshMenu()
    }
  }

  /** How far to trust a release: its manifest.json and manifest.json.sig, from the release's tag. */
  private async trustOf(info: UpdateInfo): Promise<ReleaseTrust> {
    if (!this.repository)
      return {
        status: "unsigned",
        reason: "The app does not know its release repository.",
      }
    const { owner, repo } = this.repository
    const base = `https://github.com/${owner}/${repo}/releases/download/v${info.version}`
    const [manifest, signature] = await Promise.all([
      fetchReleaseFile(`${base}/manifest.json`),
      fetchReleaseFile(`${base}/manifest.json.sig`),
    ])
    return releaseTrust(info, manifest, signature)
  }

  private download(found: Found, offerWhenReady: boolean) {
    const { autoUpdater } = electronUpdater
    this.downloading = found
    this.offerWhenReady = offerWhenReady
    // From here electron-updater installs what it downloads when the app quits, once its sha512
    // matches the update's, which the signed manifest (or the user's agreement) vouches for.
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.downloadUpdate().catch((error: unknown) => {
      log.warn("Update download failed", error)
      this.downloading = null
      this.offerWhenReady = false
      autoUpdater.autoInstallOnAppQuit = false
    })
  }

  private async downloaded(event: UpdateDownloadedEvent) {
    const found = this.downloading ?? {
      info: event,
      trust: await this.trustOf(event),
    }
    this.downloading = null
    this.ready = { ...found, file: event.downloadedFile }
    this.refreshMenu()
    if (this.offerWhenReady) {
      this.offerWhenReady = false
      void this.offerInstall(this.ready)
    } else this.notify(this.ready)
  }

  private async confirmUnsigned(found: Found) {
    const response = await this.inform({
      type: "warning",
      message: `${this.name} ${found.info.version} is not an Official NuVoxel release.`,
      detail: [
        describeTrust(found.trust),
        "It may be your own build or a fork's. Install it only if you trust where it came from.",
      ].join("\n\n"),
      buttons: ["Install Anyway", "Cancel"],
      defaultId: 1,
      cancelId: 1,
    })
    if (response !== 0) return
    this.found = null
    this.download(found, true)
  }

  /** A background check found an unsigned update: say so once, without downloading it. */
  private announce(found: Found) {
    if (this.announced.has(found.info.version) || !Notification.isSupported())
      return
    this.announced.add(found.info.version)
    this.notification = new Notification({
      title: `${this.name} ${found.info.version} is available`,
      body: "It is not signed by NuVoxel. Click to review it before installing.",
    })
    this.notification.on("click", () => void this.confirmUnsigned(found))
    this.notification.show()
  }

  private async offerInstall(ready: Found & { file: string }) {
    const { info, trust } = ready
    const official = trust.status === "official"
    // electron-updater has checked the download's sha512; for an Official release, also check the
    // sha256 that NuVoxel signed, as every NuVoxel device does.
    if (
      trust.status === "official" &&
      !(await downloadMatches(trust.manifest, ready.file))
    ) {
      log.error(
        `Update ${info.version}: the download's sha256 is not the signed one`
      )
      await this.inform({
        type: "warning",
        message: `${this.name} ${info.version} will not be installed.`,
        detail: "The downloaded file differs from the one NuVoxel signed.",
      })
      return
    }
    const notes = releaseNotesText(info.releaseNotes)
    const page = this.releasePage(info.version)
    const response = await this.inform({
      type: official ? "info" : "warning",
      message: `${this.name} ${info.version} is ready to install.`,
      detail: [
        official ? "Official NuVoxel release." : "Not signed by NuVoxel.",
        notes,
        `Restart now to install it, or it installs the next time you quit ${this.name}.`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      buttons: ["Restart Now", "Later", ...(page ? ["Release Notes"] : [])],
      defaultId: 0,
      cancelId: 1,
    })
    if (response === 0) electronUpdater.autoUpdater.quitAndInstall()
    else if (response === 2 && page) void shell.openExternal(page)
  }

  private notify(ready: Found) {
    if (!Notification.isSupported()) return
    const official = ready.trust.status === "official"
    this.notification = new Notification({
      title: `${this.name} ${ready.info.version} is ready`,
      body: `${official ? "Official NuVoxel release. " : ""}It installs when you quit. Click to see what's new, or to restart now.`,
    })
    this.notification.on("click", () => this.install())
    this.notification.show()
  }

  /** The release's page on GitHub. */
  private releasePage(version: string): string | undefined {
    if (!this.repository) return undefined
    const { owner, repo } = this.repository
    return `https://github.com/${owner}/${repo}/releases/tag/v${version}`
  }

  private async inform(
    options: Omit<MessageBoxOptions, "message"> & { message: string }
  ): Promise<number> {
    const box: MessageBoxOptions = { type: "info", buttons: ["OK"], ...options }
    const window = this.window()
    const { response } = window
      ? await dialog.showMessageBox(window, box)
      : await dialog.showMessageBox(box)
    return response
  }

  private refreshMenu() {
    const menu = Menu.getApplicationMenu()
    const check = menu?.getMenuItemById(UPDATE_CHECK_ITEM)
    if (check) {
      check.visible = this.ready === null
      check.enabled = !this.checking
    }
    const install = menu?.getMenuItemById(UPDATE_INSTALL_ITEM)
    if (install) install.visible = this.ready !== null
  }
}

function describeTrust(trust: ReleaseTrust): string {
  return trust.status === "official"
    ? "Official NuVoxel release."
    : trust.reason
}
