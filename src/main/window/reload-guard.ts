const CRASH_LOOP_MS = 10_000

/** Tells a page that crashed once from one that crashes again as soon as it is loaded. */
export class ReloadGuard {
  #lastReload = Number.NEGATIVE_INFINITY

  mayReload(nowMs: number): boolean {
    if (nowMs - this.#lastReload < CRASH_LOOP_MS) return false
    this.#lastReload = nowMs
    return true
  }
}
