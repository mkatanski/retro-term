import type { AppleEvent, ProcessOrigin } from '../native/native-addon'

const LAUNCHD = 1
/** The program of an app, and not a tool that lies somewhere in it. */
const APP_PROGRAM = /^\/(?:[^/]+\/)*[^/]+\.app\/Contents\/MacOS\/[^/]+$/

/** Whether all of it is known: every parent up to launchd, which starts what the user opens. */
const isKnown = ({ responsible, group, parents }: ProcessOrigin): boolean =>
  responsible > 0 && group > 0 && parents.length > 1 && parents.at(-1) === LAUNCHD && parents.every((pid) => pid > 0)

/**
 * Whether an event comes from outside. A program in a channel can drive the app only if macOS allows it, but macOS asks
 * once and for the app as a whole, and a program must not work other shells whatever the user has answered (SCRIPT-03,
 * API-06). It can make macOS hold itself responsible instead of this app, and leave its parents by ending them, but not
 * the group that launchd has put this app into. It can also have launchd start a tool, osascript for one, that shares
 * nothing with it any more, so an app that the user can have opened must be responsible for the sender. Whatever cannot
 * be told for certain comes from inside.
 *
 * What stays open: a program in a channel can have an app run its script that the user has allowed to control this one,
 * such as Terminal with `open x.command`, or Python, which is an app of its own (`Python.app`), started by launchd. macOS allows an app once and for everything, so nobody can tell that from the
 * user's own script. Therefore no script types, reads a text, or ends anything unasked: this check is the second line,
 * and what is not in the dictionary is the first.
 *
 * Code signatures are not looked at. Whoever makes a folder look like an app gets no further: to macOS that is a new
 * app, for which it asks the user by the name of that app.
 */
export function isFromOutside({ senders, ours }: Pick<AppleEvent, 'senders' | 'ours'>, pid = process.pid): boolean {
  if (senders.length === 0 || !isKnown(ours)) return false
  const own = [pid, ours.responsible]
  return senders.every((sender) =>
    isKnown(sender) && APP_PROGRAM.test(sender.program)
    && sender.group !== ours.group && !own.includes(sender.responsible) && !sender.parents.some((parent) => own.includes(parent)))
}
