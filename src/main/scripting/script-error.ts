/** Apple's numbers for what can be wrong. AppleScript has words of its own for some, and scripts test for them. */
const NUMBERS = {
  failed: -10_000,
  /** There is no such object. */
  notFound: -1728,
  /** There is no such command. */
  notUnderstood: -1708,
  /** A value of the wrong kind. */
  badValue: -1700,
  missing: -1715,
  notModifiable: -10_003,
  refused: -10_004,
  late: -1712,
} as const

/** What a script is told instead of an answer. */
export class ScriptError extends Error {
  readonly number: number

  constructor(kind: keyof typeof NUMBERS, message: string) {
    super(message)
    this.number = NUMBERS[kind]
  }
}
