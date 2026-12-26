/** `key=value` behind a mark. */
export type MarkOptions = ReadonlyMap<string, string>

export interface ShellMarksHooks {
  /** With what the shell says about its prompt. */
  readonly onPrompt: (options: MarkOptions) => void
  /** The prompt is complete; not every shell says so. */
  readonly onPromptEnd: (options: MarkOptions) => void
  /** `isLate`: the shell cannot say so before the command has ended. */
  readonly onStart: (isLate: boolean) => void
  readonly onFinished: (exitCode: number) => void
}

const MOST_FIELDS = 16

const optionsOf = (fields: readonly string[]): MarkOptions => new Map(fields.map((field) => {
  const [key = '', value = ''] = field.split('=', 2)
  return [key, value]
}))

/**
 * Follows the OSC 133 marks of the shell integration: A before a prompt, B behind it, C when a command starts,
 * `D;<exit code>` when it is done. `C;late=1` is a mark of our own integration of the old bash.
 */
export class ShellMarks {
  private readonly hooks: ShellMarksHooks
  /** Between a command's start and its end. */
  running = false

  constructor(hooks: ShellMarksHooks) {
    this.hooks = hooks
  }

  handle(data: string): void {
    const [mark, ...fields] = data.split(';', MOST_FIELDS)
    const [exitCode = ''] = fields
    if (mark === 'C') {
      this.running = true
      this.hooks.onStart(optionsOf(fields).get('late') === '1')
    } else if (mark === 'D' && this.running) {
      // An empty prompt also ends with D, but nothing ran there (SHELL-05).
      this.running = false
      this.hooks.onFinished(/^\d{1,10}$/.test(exitCode) ? Number(exitCode) : 0)
    } else if (mark === 'A') {
      this.running = false
      this.hooks.onPrompt(optionsOf(fields))
    } else if (mark === 'B') {
      this.hooks.onPromptEnd(optionsOf(fields))
    }
  }
}
