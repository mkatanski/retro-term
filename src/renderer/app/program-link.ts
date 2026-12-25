import type { ApiNotice } from '@shared/api'
import type { RetroTermBridge } from '@shared/ipc'
import type { Programs } from '../api'

const REMEMBERED = 200

/** The way between main, which has the socket, and the programs as the page sees them. */
export interface ProgramLink {
  readonly tell: (notice: ApiNotice) => void
  connect(programs: Pick<Programs, 'request' | 'gone'>): void
  /** The last ones, for tests. */
  readonly notices: readonly ApiNotice[]
}

export function createProgramLink(api: RetroTermBridge['api']): ProgramLink {
  let notices: readonly ApiNotice[] = []
  return {
    tell(notice) {
      notices = [...notices.slice(1 - REMEMBERED), notice]
      api.notify(notice)
    },
    connect({ request, gone }) {
      api.onRequest((asked) => { api.answer(request(asked)) })
      api.onGone(gone)
    },
    get notices() {
      return notices
    },
  }
}
