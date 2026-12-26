/**
 * What a script wants of the page, which has the channels (SCRIPT-02). Main has checked it. Typing is not among it:
 * a program in a channel could have a program do it that macOS has been told to trust (SCRIPT-03, API-06).
 */
export type ScriptDeed =
  | { readonly kind: 'list' }
  /** In this folder, or else in that of the channel shown. */
  | { readonly kind: 'new'; readonly folder: string | null }
  | { readonly kind: 'show'; readonly number: number }
  /** `isAtWork`: main has seen that something is carried out there, whatever the page finds. */
  | { readonly kind: 'close'; readonly number: number; readonly isAtWork: boolean }

export interface ScriptRequest {
  readonly ticket: number
  readonly deed: ScriptDeed
}

/** All that a script can learn of a channel. Its text is not among it, and must never be (SCRIPT-04). */
export interface PageChannel {
  readonly number: number
  /** PtySession.id of its shell; null until there is one. For main, not for the script. */
  readonly id: string | null
  readonly title: string
  readonly folder: string | null
  /** The shell says that it carries out a command. For main, which also looks for programs. */
  readonly isWorking: boolean
  readonly isShown: boolean
}

/** The channels as they are after it, in ascending order; or, in a sentence, why it was not done. */
export type ScriptAnswer =
  | { readonly ticket: number; readonly channels: readonly PageChannel[] }
  | { readonly ticket: number; readonly refusal: string }
