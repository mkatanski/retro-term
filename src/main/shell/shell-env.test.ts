import { describe, expect, it } from 'vitest'
import { buildShellEnv, utf8Lang } from './shell-env'

const build = (inherited: NodeJS.ProcessEnv) =>
  buildShellEnv({ inherited, shell: '/bin/zsh', version: '1.2.3', lang: 'pl_PL.UTF-8' })

describe('SHELL-02 buildShellEnv', () => {
  it('describes the terminal and keeps the rest of the environment', () => {
    expect(build({ HOME: '/Users/me', PATH: '/usr/bin', USER: 'me', SSH_AUTH_SOCK: '/tmp/agent' })).toEqual({
      HOME: '/Users/me',
      PATH: '/usr/bin',
      USER: 'me',
      SSH_AUTH_SOCK: '/tmp/agent',
      SHELL: '/bin/zsh',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      TERM_PROGRAM: 'retro-term',
      TERM_PROGRAM_VERSION: '1.2.3',
      LANG: 'pl_PL.UTF-8',
    })
  })

  it('names the shell that really runs, whatever $SHELL said', () => {
    expect(build({ SHELL: '/gone' }).SHELL).toBe('/bin/zsh')
  })

  it('keeps the language of the user', () => {
    expect(build({ LANG: 'de_DE.UTF-8' }).LANG).toBe('de_DE.UTF-8')
    expect(build({ LANG: '' }).LANG).toBe('pl_PL.UTF-8')
  })

  it('drops the variables of the app, Electron and the package manager', () => {
    const env = build({
      RETRO_TERM_E2E: '1',
      RETRO_TERM_ANYTHING: 'x',
      ELECTRON_RENDERER_URL: 'http://localhost',
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      NODE_ENV_ELECTRON_VITE: 'production',
      NODE_PATH: '/x',
      npm_config_registry: 'x',
      npm_lifecycle_event: 'dev',
      INIT_CWD: '/x',
    })
    expect(Object.keys(env).filter((name) => /retro_term|electron|npm|node|init/i.test(name))).toEqual([])
  })

  it('drops what belongs to the terminal or multiplexer the app was started from', () => {
    const outer = {
      TMUX: '/tmp/tmux',
      TMUX_PANE: '%1',
      STY: '1.x',
      TERM_SESSION_ID: 'x',
      ITERM_SESSION_ID: 'x',
      KITTY_WINDOW_ID: '1',
      WEZTERM_PANE: '0',
      GHOSTTY_RESOURCES_DIR: '/x',
      ALACRITTY_LOG: '/x',
      VSCODE_INJECTION: '1',
      TERMINFO: '/x',
      TERMCAP: 'x',
      COLUMNS: '80',
      LINES: '24',
      SHLVL: '3',
      OLDPWD: '/x',
      _: '/usr/bin/open',
    }
    const env = build(outer)
    expect(Object.keys(outer).filter((name) => name in env)).toEqual([])
  })

  it('leaves out variables without a value', () => {
    expect('GONE' in build({ GONE: undefined })).toBe(false)
  })
})

describe('utf8Lang', () => {
  const known = (name: string) => name === 'pl_PL.UTF-8'

  it('follows the language of the system', () => {
    expect(utf8Lang('pl-PL', known)).toBe('pl_PL.UTF-8')
  })

  it('falls back to English where macOS has no such locale', () => {
    expect(utf8Lang('en-PL', known)).toBe('en_US.UTF-8')
    expect(utf8Lang('', known)).toBe('en_US.UTF-8')
  })
})
