import { DEFAULT_SETTINGS } from '@shared/settings'
import { changesInView } from '../layout'
import { commit, say } from './change'
import { out, type ButtonId, type KeyInput, type Out } from './events'
import { RESTORE_GUARD_SECONDS, type PanelState, type RestoreState } from './state'

const closed = (state: PanelState): PanelState => ({ ...state, restore: null, scroll: null })

/** The list of what would change may be longer than its place. */
export function scrollChanges(state: PanelState, lines: number): PanelState {
  const { first, most } = changesInView(state)
  return { ...state, scroll: Math.min(most, Math.max(0, first + lines)) }
}

function answer(state: PanelState, restore: RestoreState, choice: RestoreState['choice'], t: number): Out {
  // A held key or the second click of a double click arrives right after the question: it was not meant for it.
  if (t - restore.openedAt < RESTORE_GUARD_SECONDS) return out(state)
  if (choice === 'keep') return out(closed(state))
  const done = commit(closed(state), { ...DEFAULT_SETTINGS }, 'restore', t)
  if (state.servers.length === 0) return { ...done, state: say(done.state, 'Restored. U brings your settings back.', t) }
  // Whom to trust only main can say, and only after an answer of the user: undo cannot bring that back.
  const words = done.effects.length === 0 ? 'Nobody is trusted now.' : 'Restored. U brings your settings back, not the servers.'
  return { state: say(done.state, words, t), effects: [...done.effects, { type: 'forget', server: 'all' }] }
}

export function restoreKey(state: PanelState, restore: RestoreState, key: KeyInput, t: number): Out {
  switch (key.code) {
    case 'ArrowLeft':
    case 'ArrowRight':
    case 'Tab': return out({ ...state, restore: { ...restore, choice: restore.choice === 'keep' ? 'restore' : 'keep' } })
    case 'ArrowUp':
    case 'ArrowDown': return out(scrollChanges(state, key.code === 'ArrowDown' ? 1 : -1))
    case 'Enter':
    case 'Space': return key.repeat ? out(state) : answer(state, restore, restore.choice, t)
    case 'Escape': return out(closed(state))
    default: return out(state)
  }
}

export function restoreButton(state: PanelState, restore: RestoreState, button: ButtonId, t: number): Out {
  return button === 'keep' || button === 'restore' ? answer(state, restore, button, t) : out(state)
}
