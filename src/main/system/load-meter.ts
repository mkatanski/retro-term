/** What `os.cpus()` tells about one core: milliseconds since the machine was started. */
export interface CoreTimes {
  readonly times: { readonly user: number; readonly nice: number; readonly sys: number; readonly irq: number; readonly idle: number }
}

export interface LoadMeterOptions {
  readonly cores: () => readonly CoreTimes[]
  /** Gets the load of all cores together, 0..1, when it has moved to another step. */
  readonly onChange: (load: number) => void
}

export const LOAD_INTERVAL_MS = 2000
const STEPS = 20

interface Total {
  readonly busy: number
  readonly all: number
}

/** Watches how busy the machine is, as long as somebody can see it. */
export class LoadMeter {
  readonly #options: LoadMeterOptions
  #before: Total | null = null
  #timer: NodeJS.Timeout | null = null
  #load: number | null = null

  constructor(options: LoadMeterOptions) {
    this.#options = options
  }

  /** The last value reported, or null when there has been none. */
  get load(): number | null {
    return this.#load
  }

  setActive(on: boolean): void {
    if (on === (this.#timer !== null)) return
    if (this.#timer !== null) clearInterval(this.#timer)
    this.#timer = on ? setInterval(() => { this.#look() }, LOAD_INTERVAL_MS) : null
    this.#before = on ? this.#total() : null
  }

  #look(): void {
    const before = this.#before
    const now = this.#total()
    this.#before = now
    const passed = before === null ? 0 : now.all - before.all
    if (before === null || passed <= 0) return
    const load = Math.min(1, Math.max(0, Math.round(((now.busy - before.busy) / passed) * STEPS) / STEPS))
    if (load === this.#load) return
    this.#load = load
    this.#options.onChange(load)
  }

  #total(): Total {
    let [busy, idle] = [0, 0]
    for (const { times } of this.#options.cores()) {
      busy += times.user + times.nice + times.sys + times.irq
      idle += times.idle
    }
    return { busy, all: busy + idle }
  }
}
