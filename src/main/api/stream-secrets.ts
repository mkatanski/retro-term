import { createHash } from 'node:crypto'

/** The first 32 hexadecimal digits of the SHA-256 of a text. */
const digest = (text: string): string => createHash('sha256').update(text, 'latin1').digest('hex').slice(0, 32)

/** What a program shows of its key before it knows who is there (docs/PRD-remote.md, 4.1). */
export const sealOf = (key: string): string => digest(key)
/** Of one conversation. It takes both halves, that of the program and the one that we have typed into its terminal. */
export const secretOf = (key: string, given: string): string => digest(key + given)
