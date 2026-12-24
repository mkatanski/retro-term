/** Everything needed to start the user's shell in a PTY. */
export interface ShellLaunch {
  readonly file: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  /** Base name of the shell, e.g. "zsh". */
  readonly name: string
  /** True when the OSC 133 shell integration is part of `args` or `env`. */
  readonly integrated: boolean
}
