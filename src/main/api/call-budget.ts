import { API_LIMITS } from '@shared/api'

const { burst, callsPerSecond, bytesPerCall } = API_LIMITS
/** Calls that must fit again before a client is listened to that has asked too much. */
const ENOUGH = callsPerSecond / 10

/** What a client may still ask for. It fills up with time; a call takes from it by its length. */
export class CallBudget {
  readonly #now: () => number
  #left: number = burst
  #time: number

  /** `now` counts seconds. */
  constructor(now: () => number) {
    this.#now = now
    this.#time = now()
  }

  /** False when nothing is left. The last call may take more than there is: it is paid for later. */
  take(bytes: number): boolean {
    if (this.left < 1) return false
    this.#left -= Math.max(1, Math.ceil(bytes / bytesPerCall))
    return true
  }

  /** Calls; below 0 in debt. */
  get left(): number {
    this.#refill()
    return this.#left
  }

  /** Seconds until it makes sense to listen again. */
  get wait(): number {
    return Math.max(0, (ENOUGH - this.left) / callsPerSecond)
  }

  #refill(): void {
    const time = this.#now()
    this.#left = Math.min(burst, this.#left + (time - this.#time) * callsPerSecond)
    this.#time = time
  }
}
