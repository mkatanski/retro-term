// Monitors for tests. Every call is read by the parser of the app itself, so a call that the app would refuse fails here.
import { parseCall } from '../../../../src/shared/api/index.ts'
import { FAKE_STATE } from '../../../../src/main/api/fake-page.ts'

/** What the client gives to a program, without a socket: writes down what is asked for, and tells what a test wants. */
export function createMonitor(state = {}) {
  const listeners = []
  const calls = []
  const monitor = {
    state: { ...FAKE_STATE, ...state },
    /** `[method, params]` of all calls, the oldest first. */
    calls,
    /** The answers to `set` that have not come yet. */
    answers: [],
    tell(method, params) {
      const { problem } = parseCall(method, params)
      if (problem !== undefined) throw new Error(`${method}: ${problem}`)
      calls.push([method, params])
    },
    set(values) {
      monitor.tell('monitor.set', values)
      return new Promise((resolve) => { monitor.answers.push(resolve) })
    },
    async answer() {
      for (const resolve of monitor.answers.splice(0)) resolve(null)
      await Promise.resolve()
    },
    on: (event, listener) => { listeners.push([event, listener]) },
    emit(event, params) {
      if (['shown', 'idle', 'values'].includes(event)) monitor.state = { ...monitor.state, ...params }
      for (const [name, listener] of listeners) if (name === event) listener(params)
    },
    /** What was asked for since the last time, by name. */
    take: () => calls.splice(0),
  }
  return monitor
}

export const named = (calls, method) => calls.filter(([name]) => name === method).map(([, params]) => params)
