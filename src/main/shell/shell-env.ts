export interface ShellEnvOptions {
  readonly inherited: NodeJS.ProcessEnv
  /** Path of the shell that will run. */
  readonly shell: string
  /** App version. */
  readonly version: string
  /** Used when the user has no `LANG`, as in an app started from Finder. */
  readonly lang: string
}

/** Ours, Electron's and what `pnpm dev` adds: none of it is the user's. */
const APP_VARIABLES = /^(RETRO_TERM_.*|ELECTRON_.*|npm_.*|INIT_CWD|NODE_ENV|NODE_ENV_ELECTRON_VITE|NODE_PATH)$/

/** Describes the terminal, multiplexer or shell the app was started from, which the new shell is not in. */
const OUTER_TERMINAL_VARIABLES =
  /^(TMUX|TMUX_PANE|STY|WINDOW|WINDOWID|TERMCAP|TERMINFO|COLUMNS|LINES|SHLVL|OLDPWD|_|TERM_SESSION_ID|LC_TERMINAL.*|ITERM_.*|KITTY_.*|WEZTERM_.*|GHOSTTY_.*|ALACRITTY_.*|VSCODE_.*)$/

export function buildShellEnv({ inherited, shell, version, lang }: ShellEnvOptions): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(inherited)) {
    if (value !== undefined && !APP_VARIABLES.test(name) && !OUTER_TERMINAL_VARIABLES.test(name)) env[name] = value
  }
  return {
    ...env,
    LANG: env.LANG === undefined || env.LANG === '' ? lang : env.LANG,
    SHELL: shell,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'retro-term',
    TERM_PROGRAM_VERSION: version,
  }
}

/** The UTF-8 locale for a system language such as "pl-PL", as Terminal.app picks it. */
export function utf8Lang(systemLocale: string, isInstalled: (locale: string) => boolean): string {
  const [language, ...rest] = systemLocale.split('-')
  const locale = `${language}_${rest.at(-1)}.UTF-8`
  return isInstalled(locale) ? locale : 'en_US.UTF-8'
}
