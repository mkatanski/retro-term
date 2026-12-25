import { API_LIMITS } from '@shared/api'
import { CallBudget } from './call-budget'

/**
 * The budgets of each channel, one for every program it may have at once. They outlive their connections: a program
 * that connects anew all the time would otherwise get a full one each time, and could ask without end.
 */
export class ChannelBudgets {
  readonly #now: () => number
  /** Those that nobody has just now, by the shell of the channel. */
  readonly #resting = new Map<string, readonly CallBudget[]>()

  constructor(now: () => number) {
    this.#now = now
  }

  /** The fullest there is. The hub has seen to it that there is one: no more programs than budgets. */
  lend(session: string): CallBudget {
    const resting = this.#resting.get(session) ?? Array.from({ length: API_LIMITS.clientsPerChannel }, () => new CallBudget(this.#now))
    const [fullest = new CallBudget(this.#now), ...others] = resting.toSorted((one, other) => other.left - one.left)
    this.#resting.set(session, others)
    return fullest
  }

  giveBack(session: string, budget: CallBudget): void {
    this.#resting.set(session, [...(this.#resting.get(session) ?? []), budget])
  }

  forget(session: string): void {
    this.#resting.delete(session)
  }
}
