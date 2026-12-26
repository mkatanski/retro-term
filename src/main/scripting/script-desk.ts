import type { Buttons } from '@shared/buttons'
import type { CommandId } from '@shared/commands'
import type { PageChannel, ScriptDeed } from '@shared/scripting'
import type { AppleEvent, AppleReply, AppleValue } from '../native/native-addon'
import { CHANNEL_PROPERTIES } from './dictionary'
import { channelReference, findObjects, oneChannel, valueOf, type Monitor } from './find-objects'
import { commandCalled } from './pressable'
import { readEvent, type ScriptCommand } from './read-event'
import { usesProperty, type ScriptObject } from './read-object'
import { ScriptError } from './script-error'
import { isFromOutside } from './sender'
import type { Turns } from './turns'

export interface ScriptDeskOptions {
  /** `scripting` of the settings (SCRIPT-03). */
  readonly isOn: () => boolean
  readonly about: Pick<Monitor, 'name' | 'version'>
  /** What `~` stands for. */
  readonly home: string
  readonly buttons: () => Buttons
  /** Has the page do something. Answers with the channels as they are then. */
  readonly ask: (deed: ScriptDeed) => Promise<readonly PageChannel[]>
  /** The program that runs in the shell with this id. Fails when nobody can tell. */
  readonly jobOf: (id: string) => Promise<string | null>
  /** Whether that shell waits for a command. Never when nobody can tell. */
  readonly isAtPrompt: (id: string) => Promise<boolean>
  readonly isFolder: (path: string) => Promise<boolean>
  /** Carries out a command as the menu does. */
  readonly press: (command: CommandId) => void
  readonly turns: Turns
}

const NOTHING: AppleValue = null

/** Answers Apple events (SCRIPT-01 to 04). It never throws: what goes wrong becomes an error of the script. */
export function createScriptDesk({ isOn, about, home, buttons, ask, jobOf, isAtPrompt, isFolder, press, turns }: ScriptDeskOptions): (event: AppleEvent) => Promise<AppleReply> {
  /**
   * Rather busy than idle, when nobody can tell: a script may be about to close it. Between two programs of a loop none is
   * to be found. Then the shell has said that it is at work, or its terminal shows it.
   */
  const isBusy = async ({ id, isWorking }: PageChannel): Promise<boolean> => {
    if (id === null) return false
    return isWorking || (await jobOf(id).catch(() => '')) !== null || !(await isAtPrompt(id))
  }

  /** The channels now. Looking for programs takes a while, so it is only done for a script that wants to know. */
  const look = async (object: ScriptObject): Promise<Monitor> => {
    const isAskedForJobs = usesProperty(object, CHANNEL_PROPERTIES.busy)
    const channels = (await ask({ kind: 'list' })).map(async (channel) => {
      const { number, title, folder, isShown } = channel
      return { number, title, folder, isShown, isBusy: isAskedForJobs && (await isBusy(channel)) }
    })
    return { ...about, channels: await Promise.all(channels) }
  }

  const findFolder = async (folder: string): Promise<string> => {
    const path = folder.replace(/^~(?=\/|$)/, home)
    if (await isFolder(path)) return path
    throw new ScriptError('notFound', `There is no folder ${folder}.`)
  }

  const exists = async (object: ScriptObject): Promise<boolean> => {
    const monitor = await look(object)
    try {
      const found = findObjects(object, monitor)
      return found.kind !== 'list' || found.items.length > 0
    } catch (error) {
      if (error instanceof ScriptError) return false
      throw error
    }
  }

  const carryOut = async (command: ScriptCommand): Promise<AppleValue> => {
    switch (command.kind) {
      case 'get':
        return valueOf(findObjects(command.object, await look(command.object)))
      case 'count': {
        const found = findObjects(command.object, await look(command.object))
        if (found.kind === 'list') return found.items.length
        throw new ScriptError('notFound', 'There is nothing to count. The number of a channel is its id.')
      }
      case 'exists':
        return exists(command.object)
      case 'new': {
        const channels = await ask({ kind: 'new', folder: command.folder === null ? null : await findFolder(command.folder) })
        const opened = channels.find(({ isShown }) => isShown)
        return opened === undefined ? NOTHING : channelReference(opened.number)
      }
      case 'show':
        await ask({ kind: 'show', number: oneChannel(command.channel, await look(command.channel)) })
        return NOTHING
      case 'close': {
        const number = oneChannel(command.channel, await look(command.channel))
        const channel = (await ask({ kind: 'list' })).find((each) => each.number === number)
        await ask({ kind: 'close', number, isAtWork: channel !== undefined && (await isBusy(channel)) })
        return NOTHING
      }
      case 'press':
        press(commandCalled(command.name, buttons()))
        return NOTHING
    }
  }

  const checkIsOn = (): void => {
    if (!isOn()) throw new ScriptError('refused', 'AppleScript is off. Turn it on in the settings of Retro-Term, on the page PROGRAMS.')
  }

  return async (event) => {
    try {
      checkIsOn()
      if (!isFromOutside(event)) throw new ScriptError('refused', 'Retro-Term answers the scripts of apps, but none of programs that run in it.')
      const command = readEvent(event)
      const isDeed = command.kind !== 'get' && command.kind !== 'count' && command.kind !== 'exists'
      const value = await turns(() => {
        // The user may have turned it off to stop what waits.
        checkIsOn()
        return carryOut(command)
      }, isDeed)
      return { value }
    } catch (error) {
      if (error instanceof ScriptError) return { error: { number: error.number, message: error.message } }
      console.error('An Apple event could not be answered:', error)
      const { number, message } = new ScriptError('failed', 'Retro-Term could not do it.')
      return { error: { number, message } }
    }
  }
}
