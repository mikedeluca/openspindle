import { chmod, readFile, rm } from "node:fs/promises"
import { safeStorage } from "electron"
import { writeFileAtomic } from "./atomic-write"

/** A secret kept between app sessions, encrypted; never written in the clear. */
export type SecretFile = {
  /** The text kept; null without one, or when it cannot be read or decrypted. */
  readonly load: () => Promise<string | null>
  /** Keeps it; false when the system cannot encrypt, so it lasts this session only. */
  readonly save: (text: string) => Promise<boolean>
  readonly clear: () => Promise<void>
}

/**
 * Text in `filePath`, encrypted with the operating system's key store (Electron's safeStorage:
 * the macOS Keychain, Windows' DPAPI), readable by this user only, as the Fusion connection's
 * token is kept.
 */
export function secretFile(filePath: string): SecretFile {
  return {
    async load() {
      if (!safeStorage.isEncryptionAvailable()) return null
      try {
        return safeStorage.decryptString(await readFile(filePath))
      } catch {
        return null
      }
    },
    async save(text) {
      if (!safeStorage.isEncryptionAvailable()) return false
      await writeFileAtomic(filePath, safeStorage.encryptString(text))
      await chmod(filePath, 0o600)
      return true
    },
    async clear() {
      await rm(filePath, { force: true })
    },
  }
}
