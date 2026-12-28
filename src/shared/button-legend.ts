import { LEGEND_LENGTH, type ButtonAction, type ButtonCommand } from './buttons'
import { COMMANDS } from './commands'

/** What is stamped above a key for each command: no two are the same, and a new command needs one to compile. */
const LEGENDS: Readonly<Record<ButtonCommand, string>> = {
  copy: 'COPY', paste: 'PASTE', 'select-all': 'ALL', clear: 'CLEAR',
  find: 'FIND', 'copy-mode': 'MARK', 'select-output': 'OUTPUT', 'find-next': 'AGAIN', 'find-previous': 'BACK', 'prompt-previous': 'UP', 'prompt-next': 'DOWN',
  'channel-new': 'NEW', 'channel-close': 'CLOSE', 'channel-undo-close': 'UNDO', 'channel-next': 'NEXT', 'channel-previous': 'PREV', 'channel-calling': 'ANSWER',
  'channel-1': 'CH 1', 'channel-2': 'CH 2', 'channel-3': 'CH 3', 'channel-4': 'CH 4',
  'channel-5': 'CH 5', 'channel-6': 'CH 6', 'channel-7': 'CH 7', 'channel-8': 'CH 8',
  settings: 'SETUP', 'phosphor-color': 'COLOR', 'phosphor-ice': 'ICE', 'phosphor-green': 'GREEN', 'phosphor-amber': 'AMBER', 'phosphor-p7': 'P7',
  'cycle-effects': 'EFFECT', degauss: 'COIL', 'toggle-sound': 'SOUND', 'toggle-boot-sequence': 'BOOT', 'secure-input': 'SECURE', 'take-back': 'RETAKE', radar: 'RADAR', palette: 'LIST', 'focus-controls': 'KNOBS',
  'zoom-in': 'LARGER', 'zoom-out': 'SMALL', 'zoom-reset': 'ACTUAL', 'toggle-compact': 'SLIM',
  'drop-down': 'DROP', 'full-screen': 'FULL', 'window-zoom': 'ZOOM', minimize: 'DOCK', close: 'SHUT',
}

/** For a text that has nothing to stamp: without a legend the key would look as if it did nothing. */
const UNSTAMPED = 'TEXT'

/** Letters whose stroke is no accent to Unicode. */
const STROKED: Readonly<Record<string, string>> = { Ł: 'L', Đ: 'D', Ø: 'O' }

/**
 * Words as they are stamped. Only plain letters, digits, spaces and the hyphen can be: a legend is as high as its capitals, so
 * an accent, a comma or a slash would be cut in the middle.
 */
export const cleanLegend = (word: string): string =>
  word.toUpperCase().normalize('NFD').replace(/[ŁĐØ]/g, (letter) => STROKED[letter] ?? '').replace(/[^A-Z0-9 -]/g, '').trim().slice(0, LEGEND_LENGTH).trimEnd()

/** What stands above a key: at most LEGEND_LENGTH letters, none for a key that does nothing. */
export function legendOf(action: ButtonAction): string {
  if (action === null) return ''
  if ('command' in action) return LEGENDS[action.command]
  // The first word that leaves something; a word of hyphens alone would be a line.
  return action.text.split(/\s+/).map(cleanLegend).find((word) => /[A-Z0-9]/.test(word)) ?? UNSTAMPED
}

/** What a key does, as it is read out: "New Channel", "Runs git status" with Return at the end, "Types ssh", "Nothing". */
export function nameOf(action: ButtonAction): string {
  if (action === null) return 'Nothing'
  return 'command' in action ? COMMANDS[action.command].label : `${action.run ? 'Runs' : 'Types'} ${action.text.trim()}`
}
