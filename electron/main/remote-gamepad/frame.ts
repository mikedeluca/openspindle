import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { REMOTE_GAMEPAD_MAX_DATAGRAM } from "../../../src/platform/contract/remote-gamepad-wire.ts"

const TAG_LENGTH = 64

/** A datagram: the body's HMAC-SHA256 under the key, as lowercase hex, then the body. */
export function seal(key: Buffer, body: object): Buffer {
  const json = Buffer.from(JSON.stringify(body), "utf8")
  const tag = createHmac("sha256", key).update(json).digest("hex")
  return Buffer.concat([Buffer.from(tag, "ascii"), json])
}

/**
 * The body of a datagram sealed with the key, parsed as JSON; null when it is too large, its
 * tag is not the key's, or the body is not JSON. Validating the message is the caller's.
 */
export function open(key: Buffer, datagram: Buffer): unknown {
  if (
    datagram.length <= TAG_LENGTH ||
    datagram.length > REMOTE_GAMEPAD_MAX_DATAGRAM
  )
    return null
  const tag = datagram.subarray(0, TAG_LENGTH).toString("ascii")
  if (!/^[0-9a-f]{64}$/.test(tag)) return null
  const body = datagram.subarray(TAG_LENGTH)
  const expected = createHmac("sha256", key).update(body).digest()
  if (!timingSafeEqual(Buffer.from(tag, "hex"), expected)) return null
  try {
    return JSON.parse(body.toString("utf8")) as unknown
  } catch {
    return null
  }
}

/** A session or boot nonce: 8 random bytes as 16 hex characters. */
export const nonce = () => randomBytes(8).toString("hex")

/** A new pairing key: 16 random bytes as 32 hex characters. */
export const newPairingKey = () => randomBytes(16).toString("hex")
