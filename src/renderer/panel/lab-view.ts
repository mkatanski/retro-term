import type { TrustedServer } from '@shared/api'
import type { ShellList } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { GridMetrics } from '../contracts/render'
import { PAGE_IDS } from './catalog/rows'
import type { PanelView } from './draw/view'
import type { KeyInput, PanelEvent } from './model/events'
import { reduce } from './model/reduce'
import { initialState, type PanelState } from './model/state'
import { statusOf } from './model/status'

const FACTS = {
  version: '0.2.0', electron: '45.8.2', chrome: '156.0.7613.42', gpu: 'Apple M3 Pro', shell: '/bin/zsh', openChannels: 3, runningChannels: 3,
  startedAt: 0, terminal: { cols: 83, rows: 16 }, notice: '',
}
const SHELLS: ShellList = {
  system: '/bin/zsh',
  shells: [
    { path: '/bin/zsh', name: 'zsh', integrated: true }, { path: '/bin/bash', name: 'bash', integrated: true }, { path: '/bin/dash', name: 'dash', integrated: false },
    { path: '/opt/homebrew/bin/fish', name: 'fish', integrated: true }, { path: '/opt/homebrew/Cellar/bash/5.3.9/bin/bash', name: 'bash', integrated: true },
  ],
}
const SERVERS: readonly TrustedServer[] = [
  { id: 1, name: 'ada@harbour.example', since: '2026-12-28' }, { id: 2, name: 'grace@games.far-away.example:2222', since: '2027-01-02' },
  { id: 3, name: 'somebody-with-a-long-name@a-server-with-a-long-name.somewhere.example:22022', since: '2027-03-14' },
]
const NAMED: Readonly<Record<string, string>> = { Space: ' ', Slash: '/' }

/** A key as the browser reports it, from a spelling such as `Cmd+Shift+KeyE`. */
function keyOf(spelling: string): KeyInput {
  const parts = spelling.split('+')
  const code = parts.pop() ?? ''
  const key = /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1] ?? NAMED[code] ?? code
  return { code, key, metaKey: parts.includes('Cmd'), ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'), shiftKey: parts.includes('Shift'), repeat: false }
}

const MODIFIERS: Readonly<Record<string, readonly [key: string, held: 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey']>> = {
  Cmd: ['Meta', 'metaKey'], Ctrl: ['Control', 'ctrlKey'], Alt: ['Alt', 'altKey'], Shift: ['Shift', 'shiftKey'],
}

/** A modifier going down alone, as `hold:Cmd`. */
function modifierKey(name: string): KeyInput {
  const [key, held] = MODIFIERS[name] ?? MODIFIERS.Cmd ?? ['Meta', 'metaKey']
  return { code: `${key}Left`, key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, [held]: true }
}

type Step = (state: PanelState, argument: string, t: number) => PanelEvent

/** What `do` understands, as `name:argument`, comma separated: `key:Enter,key:Cmd+Shift+KeyE`. */
const STEPS: Readonly<Record<string, Step>> = {
  key: (_, spelling, t) => ({ type: 'key', key: keyOf(spelling), t }),
  hold: (_, name, t) => ({ type: 'key', key: modifierKey(name), t }),
  focus: (_, row, t) => ({ type: 'focus', row, t }),
  hover: (_, row, t) => ({ type: 'hover', row, key: null, t }),
  'hover-key': (state, key, t) => ({ type: 'hover', row: state.hover, key, t }),
  grab: (_, row, t) => ({ type: 'grab', row, value: null, t }),
  wheel: (_, lines, t) => ({ type: 'wheel', lines: Number(lines), t }),
  mark: (_, index, t) => ({ type: 'mark', index: Number(index), t }),
  /** With `_` for a blank. */
  write: (_, words, t) => {
    const text = words.replaceAll('_', ' ')
    return { type: 'write', text, from: text.length, to: text.length, t }
  },
  'drop-down': (_, state, t) => ({ type: 'drop-down', state: state === 'ready' || state === 'taken' ? state : 'off', t }),
}

/**
 * The view a lab scene shows: the screen opened on `page`, then the events of `do` applied, as a user would have
 * made them. Changes of settings that the events make count, as in the app. `servers`: how many are trusted, 0 to 3.
 */
export function labView(params: URLSearchParams, settings: Settings, metrics: GridMetrics): PanelView {
  let t = 10
  const size = { cols: metrics.cols, rows: metrics.rows }
  let state = reduce({ ...initialState(settings), size }, { type: 'open', settings, t }).state
  state = reduce(state, { type: 'shells', shells: SHELLS, t }).state
  state = reduce(state, { type: 'servers', servers: SERVERS.slice(0, Number(params.get('servers') ?? 0)), t }).state
  const send = (event: PanelEvent): void => {
    state = reduce(state, event).state
  }
  const page = PAGE_IDS.find((id) => id === params.get('page'))
  if (page !== undefined) send({ type: 'key', key: keyOf(`Digit${(PAGE_IDS.indexOf(page) + 1) % 10}`), t })
  const focus = params.get('focus')
  if (focus === 'dial') send({ type: 'key', key: keyOf('ArrowUp'), t })
  else if (focus !== null) send({ type: 'focus', row: focus, t })
  for (const step of (params.get('do') ?? '').split(',').filter((part) => part !== '')) {
    const [name = '', ...rest] = step.split(':')
    const make = STEPS[name]
    t += 3
    if (make !== undefined) send(make(state, rest.join(':'), t))
  }
  const calling = params.get('calling')
  const machine = { facts: { ...FACTS, calling: calling === null ? [] : [Number(calling)] }, dropDown: state.dropDown, uptime: 4 * 60 + 17 }
  const at = params.get('at')
  const shown: PanelState = at === null ? { ...state, motion: null } : { ...state, motion: { kind: params.get('motion') === 'page' ? 'page' : 'open', at: t, from: 'picture' } }
  const load = Array.from({ length: 60 }, (_, index) => 0.25 + 0.18 * Math.sin(index / 5) + (index > 44 ? 0.3 : 0) + 0.05 * Math.sin(index * 1.7))
  const now = t + (at === null ? 0 : Number(at) / 1000)
  return { state: shown, machine, status: statusOf(shown, machine, now), load, t: now, still: at === null }
}
