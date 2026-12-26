import type { PageChannel, ScriptAnswer, ScriptDeed, ScriptRequest } from '@shared/scripting'
import type { Channel } from '../channels'
import type { Tuner } from './tuner'

type ScriptedChannel = Pick<Channel, 'number' | 'id' | 'title' | 'folder' | 'isWorking'>

export interface ScriptedOptions<Open extends ScriptedChannel> {
  readonly bank: { readonly open: readonly Open[]; readonly shown: Open }
  readonly tuner: Pick<Tuner, 'openNew' | 'show'>
  /** See ChannelCloser.request. */
  readonly requestClose: (channel: Open, isAtWork: boolean) => Promise<string | null>
}

/** Does what a script wants of the channels (SCRIPT-02), and tells how they are then. */
export type Scripted = (request: ScriptRequest) => Promise<ScriptAnswer>

export function createScripted<Open extends ScriptedChannel>({ bank, tuner, requestClose }: ScriptedOptions<Open>): Scripted {
  const channels = (): readonly PageChannel[] =>
    bank.open.map((channel) => ({
      number: channel.number, id: channel.id, title: channel.title, folder: channel.folder, isWorking: channel.isWorking, isShown: channel === bank.shown,
    }))

  /** Returns why it cannot be done, or null. */
  const carryOut = async (deed: ScriptDeed): Promise<string | null> => {
    if (deed.kind === 'list') return null
    if (deed.kind === 'new') return tuner.openNew(deed.folder) ? null : 'All channels are in use.'
    const channel = bank.open.find(({ number }) => number === deed.number)
    if (channel === undefined) return `There is no channel ${deed.number}.`
    switch (deed.kind) {
      case 'show':
        tuner.show(deed.number)
        return null
      case 'close': {
        const job = await requestClose(channel, deed.isAtWork)
        return job === null ? null : `${job} is running in channel ${deed.number}. Retro-Term asks the user whether to close it.`
      }
    }
  }

  return async ({ ticket, deed }) => {
    const refusal = await carryOut(deed)
    return refusal === null ? { ticket, channels: channels() } : { ticket, refusal }
  }
}
