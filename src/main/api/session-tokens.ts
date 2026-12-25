import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

const TOKEN_BYTES = 32

/** Of equal length for every text, which the comparison needs. */
const digest = (token: string): Buffer => createHash('sha256').update(token).digest()

/** Which shell a program was started from: each shell has a secret in its environment. Only its digest is kept. */
export class SessionTokens {
  readonly #digests = new Map<string, Buffer>()

  issue(session: string): string {
    const token = randomBytes(TOKEN_BYTES).toString('base64url')
    this.#digests.set(session, digest(token))
    return token
  }

  /** Takes the same time whether a token is nearly right or not at all. */
  find(token: string): string | null {
    const wanted = digest(token)
    let found: string | null = null
    for (const [session, known] of this.#digests) if (timingSafeEqual(known, wanted)) found = session
    return found
  }

  revoke(session: string): void {
    this.#digests.delete(session)
  }
}
