import { acceleratorProblem } from '@shared/accelerator'
import { commandInfo, commandWith } from '@shared/commands'
import { legendOf } from '@shared/button-legend'
import { capsText } from '../catalog/caps'
import { entriesOf, isShellGone } from '../catalog/lists'
import { rowOf, rowsOfPage, type PageId, type Row } from '../catalog/rows'
import { baseName, changesOf, choiceIndex, idleReason, isChanged, sliderValue, uptimeText, type Machine } from '../catalog/values'
import { BUTTON_HELP, IDLE_HELP, KEY_STATE_HELP, RECORDER_HELP, SCRIPTING_HELP, SERVERS_HELP, SHELL_HELP } from '../catalog/words'
import { findResults, focusedRow } from '../layout'
import type { PanelState, PickerState, RecorderState } from './state'

const TAKEN = KEY_STATE_HELP.taken

/** The help of a row as things are: why it is idle, what state the key is in. */
export function helpOf(row: Row, state: PanelState): string {
  const idle = idleReason(row, state.settings)
  if (idle !== null) return IDLE_HELP[idle]
  if (row.id === 'key-state') return KEY_STATE_HELP[state.dropDown]
  if (row.id === 'drop-down-key' && state.dropDown === 'taken') return TAKEN
  if (row.id === 'shell' && isShellGone(state.settings, state.shells)) return SHELL_HELP.gone
  if (row.id === 'trusted-servers' && state.servers.length === 0) return SERVERS_HELP.empty
  if (row.id === 'scripting' && !state.hasScripting) return SCRIPTING_HELP.missing
  if (row.id === 'restore' && changesOf(state.settings, state.servers).length === 0) return 'Nothing differs from the factory.'
  return row.help
}

/** True when something on the page is wrong and not merely changed. */
export const pageIsWrong = (page: PageId, state: PanelState): boolean =>
  (page === 'window' && state.dropDown === 'taken') || (page === 'programs' && isShellGone(state.settings, state.shells))

export const changedOnPage = (page: PageId, state: PanelState): number =>
  rowsOfPage(page).filter((row) => isChanged(row, state.settings, state.servers)).length

const stopName = (id: string, state: PanelState): string => {
  const row = rowOf(id)
  return row?.kind === 'choice' ? row.stopNames[choiceIndex(row, state.settings)] ?? '' : ''
}

/** A page in a few words, for the focus on the dial: `Amber, 72. 2 changed.` */
export function pageSummary(page: PageId, state: PanelState, machine: Machine): string {
  const { settings } = state
  const brightness = rowOf('brightness')
  const words: Readonly<Record<PageId, () => string>> = {
    picture: () => `${stopName('phosphor', state)}, ${brightness?.kind === 'slider' ? sliderValue(brightness, settings) : ''}.`,
    behaviour: () => (settings.idleMinutes === 0 ? 'The radar never starts.' : `Radar after ${stopName('idleMinutes', state)}.`),
    typing: () => (settings.optionAsAlt === 'off' ? 'Option types what the layout gives.' : `Option as Alt: ${stopName('optionAsAlt', state)}.`),
    sound: () => (settings.sound ? `Sound on, ${Math.round(settings.volume * 100)}.` : 'Sound off.'),
    calls: () => (settings.callAfter === 0 ? 'Commands never call.' : `Calls after ${stopName('callAfter', state)}.`),
    window: () => KEY_STATE_HELP[state.dropDown],
    programs: () => {
      if (isShellGone(settings, state.shells)) return 'The chosen shell is gone.'
      return settings.shell === '' ? 'Channels start the shell of the system.' : `Channels start ${baseName(settings.shell)}.`
    },
    buttons: () => `${settings.buttons.map((action) => legendOf(action) || 'NOTHING').join(', ')}.`,
    keys: () => 'Every command and its shortcut.',
    service: () => `Up ${uptimeText(machine.uptime).toLowerCase()}.`,
  }
  const changed = changedOnPage(page, state)
  return `${words[page]()}${changed === 0 ? '' : ` ${changed} changed.`}`
}

function findStatus(state: PanelState): string | null {
  const { find } = state
  if (find === null) return null
  if (find.looked !== null) {
    const owner = commandWith(find.looked, state.settings.shortcuts)
    const problem = acceleratorProblem(find.looked)
    const whose = owner !== null ? commandInfo(owner).label.toUpperCase() : problem === null ? null : problem === 'reserved' ? 'macOS' : 'the shell'
    return `${capsText(find.looked)} ${whose === null ? 'is free' : `belongs to ${whose}`}.`
  }
  if (findResults(state).length > 0) return null
  return find.text.trim() === '' ? 'Nothing differs from the factory.' : `Nothing here is called ${find.text.trim()}.`
}

/** The drawer says what to do; the help line says what happens meanwhile, or asks. */
const recorderStatus = ({ mode, owner }: RecorderState): string =>
  (mode === 'taken' && owner !== null ? `${commandInfo(owner).label.toUpperCase()} has this shortcut. Move it?` : RECORDER_HELP)

/** What the marked entry would do. */
function pickerStatus({ settings, shells, servers }: PanelState, { row: id, marked, writing, asking }: PickerState): string {
  if (asking !== null) return SERVERS_HELP.asking
  if (writing !== null) return BUTTON_HELP.writing
  const row = rowOf(id)
  return row?.kind === 'list' ? entriesOf(row, settings, shells, servers)[marked]?.help ?? '' : ''
}

/**
 * The help line: what the monitor or the screen itself has to say while it lasts, else what the focused row does, or
 * the row under the resting pointer.
 */
export function statusOf(state: PanelState, machine: Machine, t: number): string {
  if (state.recorder !== null) return recorderStatus(state.recorder)
  if (machine.facts.notice !== '') return machine.facts.notice
  if (state.message !== null && t < state.message.until) return state.message.text
  if (state.picker !== null) return pickerStatus(state, state.picker)
  const found = findStatus(state)
  if (found !== null) return found
  const hovered = state.hover === null || state.restore !== null ? undefined : rowOf(state.hover)
  const row = hovered ?? focusedRow(state)
  if (row !== null) return helpOf(row, state)
  return state.find === null ? pageSummary(state.page, state, machine) : ''
}

/** The right end of the help line on a wide screen. */
export function channelNotice({ facts }: Machine): { readonly text: string; readonly calls: boolean } {
  const [calling] = facts.calling
  if (calling !== undefined) return { text: `CHANNEL ${calling} CALLS`, calls: true }
  const running = facts.runningChannels
  if (running === 0) return { text: 'NO SHELL IS RUNNING', calls: false }
  return { text: running === 1 ? '1 CHANNEL KEEPS RUNNING' : `${running} CHANNELS KEEP RUNNING`, calls: false }
}
