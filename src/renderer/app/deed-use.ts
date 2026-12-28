import { MAX_CHANNELS, type CommandId } from '@shared/commands'
import { DEFAULT_SETTINGS, type PhosphorId, type Settings } from '@shared/settings'
import type { Deed } from '../palette'
import type { Cover } from './screens'
import { zoomStep } from './zoom'

/** What decides whether a command would change anything. */
export interface DeedFacts {
  /** What counts now, with what programs hold. */
  readonly settings: Settings
  /** What the user has set. */
  readonly stored: Settings
  readonly dpr: number
  /** Of the terminal shown. */
  readonly hasSelection: boolean
  readonly hasPrompts: boolean
  /** A command has printed something that the shell has marked. */
  readonly hasOutput: boolean
  readonly isFullScreenProgram: boolean
  readonly openChannels: number
  /** A closed channel waits, and there is a number for it. */
  readonly canReopen: boolean
  readonly shownChannel: number
  readonly calls: number
  readonly mayCover: (cover: Cover) => boolean
  /** A key of the chassis, by number, does nothing. */
  readonly isKeyIdle: (number: number) => boolean
  /** A program on another machine has the monitor in the channel shown (REMOTE-16). */
  readonly hasRemoteLight: boolean
}

const isPhosphor = (phosphor: PhosphorId) => ({ settings, stored }: DeedFacts): boolean => settings.phosphor === phosphor && stored.phosphor === phosphor
const isShown = (number: number) => ({ shownChannel }: DeedFacts): boolean => shownChannel === number
const isEndOfZoom = (direction: 1 | -1) => ({ settings: { fontSize }, dpr }: DeedFacts): boolean => zoomStep(fontSize, direction, dpr) === fontSize
const isKeyIdle = (number: number) => (facts: DeedFacts): boolean => facts.isKeyIdle(number)

/** When a command would change nothing. One that is not listed always does something. */
const IDLE: Readonly<Partial<Record<CommandId, (facts: DeedFacts) => boolean>>> = {
  copy: ({ hasSelection }) => !hasSelection,
  'select-output': ({ hasOutput }) => !hasOutput,
  // A full-screen program would not know, so its text is left alone.
  clear: ({ isFullScreenProgram }) => isFullScreenProgram,
  'prompt-previous': ({ hasPrompts }) => !hasPrompts,
  'prompt-next': ({ hasPrompts }) => !hasPrompts,
  'channel-new': ({ openChannels }) => openChannels === MAX_CHANNELS,
  'channel-undo-close': ({ canReopen }) => !canReopen,
  'channel-next': ({ openChannels }) => openChannels === 1,
  'channel-previous': ({ openChannels }) => openChannels === 1,
  'channel-calling': ({ calls }) => calls === 0,
  // The number of a channel that is not open opens it.
  'channel-1': isShown(1), 'channel-2': isShown(2), 'channel-3': isShown(3), 'channel-4': isShown(4),
  'channel-5': isShown(5), 'channel-6': isShown(6), 'channel-7': isShown(7), 'channel-8': isShown(8),
  settings: ({ mayCover }) => !mayCover('settings'),
  radar: ({ mayCover }) => !mayCover('radar'),
  'phosphor-color': isPhosphor('color'), 'phosphor-ice': isPhosphor('ice'), 'phosphor-green': isPhosphor('green'),
  'phosphor-amber': isPhosphor('amber'), 'phosphor-p7': isPhosphor('p7'),
  'button-1': isKeyIdle(1), 'button-2': isKeyIdle(2), 'button-3': isKeyIdle(3), 'button-4': isKeyIdle(4), 'button-5': isKeyIdle(5),
  'take-back': ({ hasRemoteLight }) => !hasRemoteLight,
  // It is open.
  palette: () => true,
  'zoom-in': isEndOfZoom(1),
  'zoom-out': isEndOfZoom(-1),
  'zoom-reset': ({ settings, stored }) => settings.fontSize === DEFAULT_SETTINGS.fontSize && stored.fontSize === DEFAULT_SETTINGS.fontSize,
}

/** Tells of anything in the command palette whether it means nothing with these facts (PAL-03): choosing it would change nothing. */
export function idleWith(facts: DeedFacts): (deed: Deed) => boolean {
  return (deed) => {
    switch (deed.kind) {
      case 'command': return IDLE[deed.command]?.(facts) ?? false
      case 'channel': return facts.shownChannel === deed.number
      case 'setting': return !facts.mayCover('settings')
    }
  }
}
