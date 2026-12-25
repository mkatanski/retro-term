import type { ApiAnswer, ApiNotice, ApiRequest } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createProgramLink } from './program-link'

const NOTICE: ApiNotice = { client: 1, event: { name: 'shown', shown: true } }
const REQUEST: ApiRequest = { ticket: 7, client: 1, session: 'one', call: { method: 'monitor.get' } }

describe('createProgramLink', () => {
  it('API-04 hands on requests, answers, notices and goodbyes', () => {
    const log: unknown[] = []
    let ask: (request: ApiRequest) => void = () => undefined
    let leave: (client: number) => void = () => undefined
    const link = createProgramLink({
      onRequest: (listener) => { ask = listener; return () => undefined },
      onGone: (listener) => { leave = listener; return () => undefined },
      answer: (answer: ApiAnswer) => { log.push(answer) },
      notify: (notice) => { log.push(notice) },
    })
    link.connect({ request: ({ ticket }) => ({ ticket, result: null }), gone: (client) => { log.push(`gone ${client}`) } })
    ask(REQUEST)
    link.tell(NOTICE)
    leave(1)
    expect(log).toEqual([{ ticket: 7, result: null }, NOTICE, 'gone 1'])
    expect(link.notices).toEqual([NOTICE])
  })

  it('API-08 remembers no more than the last 200 notices', () => {
    const link = createProgramLink({ onRequest: () => () => undefined, onGone: () => () => undefined, answer: () => undefined, notify: () => undefined })
    for (let client = 0; client < 1000; client += 1) link.tell({ ...NOTICE, client })
    expect(link.notices).toHaveLength(200)
    expect(link.notices.at(-1)?.client).toBe(999)
  })
})
