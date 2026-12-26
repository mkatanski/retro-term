import type { AppleReply, AppleValue } from '../../src/main/native/native-addon'
import type { FakeSender } from '../../src/main/scripting/fake-apple-events'
import type { Terminal } from './terminal'

type Parameters = Readonly<Record<string, AppleValue>>

/** As JSON, because the type of a value contains itself, which is too deep for Playwright's own types. */
async function send(term: Terminal, sender: FakeSender, kind: string, parameters: Parameters): Promise<AppleReply> {
  const reply = await term.app.evaluate(async (_electron, { from, name, values }) => {
    if (globalThis.retroTermMain === undefined) throw new Error('retroTermMain is missing')
    const { appleEvents } = globalThis.retroTermMain
    return JSON.stringify(await appleEvents.send(name, JSON.parse(values) as Parameters, from))
  }, { from: sender, name: kind, values: JSON.stringify(parameters) })
  return JSON.parse(reply) as AppleReply
}

/** Sends an Apple event as another app would, but without macOS. */
export const sendEvent = (term: Terminal, kind: string, parameters: Parameters = {}): Promise<AppleReply> => send(term, 'outside', kind, parameters)

/** The same from a program in one of the channels, which may hide where it comes from. */
export const sendEventFromInside = (term: Terminal, sender: Exclude<FakeSender, 'outside'>, kind: string, parameters: Parameters = {}): Promise<AppleReply> =>
  send(term, sender, kind, parameters)
