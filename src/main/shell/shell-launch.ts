/** What is known of a shell before it starts. */
export interface LaunchRequest {
  /** PtySession.id it will have. */
  readonly id: string
  /** Where the page wants it to start; null for the home directory. */
  readonly cwd: string | null
  /** Path of the shell the channel had before the restart; null to start the one that is chosen now. */
  readonly shell: string | null
}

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
