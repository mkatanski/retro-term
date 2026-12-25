import type { ApiAnswer, ApiCall, ApiRequest, ApiResult, MonitorState } from '@shared/api'

export const FAKE_STATE: MonitorState = {
  channel: 1, shown: true, cols: 80, rows: 24, cell: { width: 10, height: 20 }, idle: false, reducedMotion: false, sound: false,
  values: {
    phosphor: 'amber', brightness: 0.6, glow: 0.5, interference: 0.2, effects: 'full', burnIn: 0.3, glass: 0.4, fontSize: 25, hum: 0.5,
    keyClicks: true, slowScan: true, load: null, idleMinutes: 5,
  },
}

/** Stands in for the page: carries nothing out, but answers everything and writes it down. */
export class FakePage {
  readonly requests: ApiRequest[] = []
  readonly gone: number[] = []
  /** What the page answers with a refusal, by method. */
  readonly refusals = new Map<ApiCall['method'], string>()
  #onCall: () => void = () => undefined

  get calls(): ApiCall[] {
    return this.requests.map(({ call }) => call)
  }

  answerTo({ ticket, call }: ApiRequest): ApiAnswer {
    const refusal = this.refusals.get(call.method)
    return refusal === undefined ? { ticket, result: resultOf(call) } : { ticket, refusal }
  }

  receive(request: ApiRequest): ApiAnswer {
    this.requests.push(request)
    this.#onCall()
    return this.answerTo(request)
  }

  /** Waits for a request that is like this, from now or from before. */
  async waitFor(matches: (request: ApiRequest) => boolean, timeout = 5_000): Promise<ApiRequest> {
    const { promise, resolve, reject } = Promise.withResolvers<ApiRequest>()
    const look = (): void => {
      const found = this.requests.find(matches)
      if (found !== undefined) resolve(found)
    }
    const timer = setTimeout(() => {
      reject(new Error(`No such request, only ${JSON.stringify(this.calls).slice(0, 2_000)}`))
    }, timeout)
    this.#onCall = look
    look()
    return promise.finally(() => {
      clearTimeout(timer)
      this.#onCall = () => undefined
    })
  }
}

function resultOf(call: ApiCall): ApiResult {
  if (call.method === 'hello' || call.method === 'monitor.get') return FAKE_STATE
  return call.method === 'effect.play' || call.method === 'sound.play' ? { played: true } : null
}
