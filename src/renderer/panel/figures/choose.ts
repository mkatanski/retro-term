import { rowOf } from '../catalog/rows'
import { afterglow } from './afterglow'
import { boot } from './boot'
import { clipboard } from './clipboard'
import { coil } from './coil'
import { comeBack } from './come-back'
import { dropDown } from './drop-down'
import { ghost } from './ghost'
import { glass } from './glass'
import { history } from './history'
import { housing } from './housing'
import { idleClock } from './idle-clock'
import { keyRow } from './key-row'
import { keyboard } from './keyboard'
import { ladder } from './ladder'
import { ligature } from './ligature'
import { loadTrace } from './load-trace'
import { loudspeaker } from './loudspeaker'
import { meter } from './meter'
import { optionKeys } from './option-keys'
import { padlock } from './padlock'
import { paste } from './paste'
import { pictureFile } from './picture-file'
import type { Figure, FigureInput } from './plot'
import { plug } from './plug'
import { prompt } from './prompt'
import { question } from './question'
import { raster } from './raster'
import { remote, trustedServer } from './remote'
import { restoreList } from './restore-list'
import { scan } from './scan'
import { script } from './script'
import { copyOnSelect, selectionKey } from './selection'
import { testCard } from './test-card'
import { timeline } from './timeline'
import { tube } from './tube'

type Maker = (input: FigureInput) => Figure

const BY_ROW: Readonly<Record<string, Maker>> = {
  phosphor: afterglow, brightness: testCard, glow: testCard, interference: testCard, effects: raster, fontSize: ladder, ligatures: ligature,
  burnIn: ghost, glass, degauss: coil,
  bootSequence: boot, loadReaction: loadTrace, slowScan: scan, idleMinutes: idleClock, radar: idleClock, restoreChannels: comeBack,
  selectionKeys: selectionKey, copyOnSelect, confirmPaste: paste, secureInput: padlock, optionAsAlt: optionKeys, historyLines: history,
  sound: loudspeaker, volume: meter, hum: loudspeaker, keyClicks: loudspeaker,
  callAfter: timeline, callPrograms: timeline, callDock: timeline,
  'drop-down-key': dropDown, 'key-state': dropDown, dropDownHides: dropDown,
  chassisSize: housing, compact: housing,
  shell: prompt, confirmClose: question, clipboardWrite: clipboard, pictureFiles: pictureFile, api: plug, remotePrograms: remote, 'trusted-servers': trustedServer, scripting: script,
  restore: restoreList,
}

/** The figure of a row; the dial has the test card or the keys of its page, and a recorder always the keyboard, as has a shortcut that was looked up. */
export function figureFor(input: FigureInput): Figure {
  const { state, row } = input
  if (state.recorder !== null || (state.find?.looked != null && row === null)) return keyboard(input)
  const shown = row === null ? undefined : rowOf(row)
  if (shown === undefined) return state.page === 'keys' ? keyboard(input) : state.page === 'buttons' ? keyRow(input) : testCard(input)
  if (shown.kind === 'shortcut' && shown.page === 'keys') return keyboard(input)
  if (shown.page === 'buttons') return keyRow(input)
  return (BY_ROW[shown.id] ?? (shown.page === 'service' ? tube : testCard))(input)
}

/** True for a figure that shows something that changes by itself. */
export const isLive = (row: string | null): boolean => row === 'loadReaction'
