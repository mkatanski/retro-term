export interface ShellMarksHooks {
  readonly onPrompt: () => void
  readonly onStart: () => void
  readonly onFinished: (exitCode: number) => void
}

/**
 * Follows the OSC 133 marks of the shell integration: A before a prompt, C when a command starts,
 * `D;<exit code>` when it is done.
 */
export class ShellMarks {
  private readonly hooks: ShellMarksHooks
  private running = false

  constructor(hooks: ShellMarksHooks) {
    this.hooks = hooks
  }

  handle(data: string): void {
    const [mark, exitCode = ''] = data.split(';')
    if (mark === 'C') {
      this.running = true
      this.hooks.onStart()
    } else if (mark === 'D' && this.running) {
      // An empty prompt also ends with D, but nothing ran there (SHELL-05).
      this.running = false
      this.hooks.onFinished(/^\d{1,10}$/.test(exitCode) ? Number(exitCode) : 0)
    } else if (mark === 'A') {
      this.running = false
      this.hooks.onPrompt()
    }
  }
}
