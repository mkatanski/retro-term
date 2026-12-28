import type { RemoteHolder } from '@shared/api'
import type { RetroTermBridge } from '@shared/ipc'
import type { KeyClaim } from '../contracts/buttons'
import type { CursorState } from '../contracts/cell-grid'
import type { ScreenGeometry } from '../input'
import type { StreamListener } from '../terminal'
import { createQuestionDialog, type QuestionElements } from './question-dialog'
import { answersTo, composeQuestion } from './question-line'
import { createQuestionOverlay, type QuestionPicture } from './question-overlay'
import { createQuestions, type QuestionPlace } from './questions'
import { createStreamGate } from './stream-gate'

export interface RemoteOptions {
  readonly bridge: Omit<RetroTermBridge['remote'], 'trusted' | 'onTrusted' | 'forget' | 'onWatch' | 'part'>
  readonly elements: QuestionElements
  readonly now: () => number
  readonly later: (run: () => void, seconds: number) => () => void
  readonly geometry: () => ScreenGeometry
  readonly place: () => QuestionPlace
  /** The keys of the chassis while there is a question; an empty map gives them back. */
  readonly setKeys: (keys: ReadonlyMap<number, KeyClaim>) => void
  /** A question waits in the channel of this shell. */
  readonly onCall: (session: string) => void
  /** A light that nobody was asked about can be seen for the first time: it comes from this server (REMOTE-24). */
  readonly onHolder: (server: string) => void
  readonly onChange: () => void
}

/** Programs that reach the monitor through their terminal, as far as the page has to do with them (docs/PRD-remote.md). */
export interface Remote {
  /** For everything that a channel prints. */
  readonly stream: (channel: { readonly id: string | null }) => StreamListener
  /** Call once a frame with the picture of the terminal: draws the question over it, if there is one to be seen. */
  apply<Picture extends QuestionPicture>(picture: Picture, t: number): Picture
  /** The row that the question hides; null while there is none. */
  readonly rowOfLine: number | null
  /** A program has the monitor that way in the channel shown. */
  readonly hasLight: boolean
  /** Everything it holds is gone at once (REMOTE-16). */
  readonly takeBack: () => void
  readonly nextChange: (t: number) => number
}

const NOBODY = 'A program in this channel'
const KEYS = [1, 2, 3] as const
const NO_KEYS: ReadonlyMap<number, KeyClaim> = new Map()

export function createRemote({ bridge, elements, now, later, geometry, place, setKeys, onCall, onHolder, onChange }: RemoteOptions): Remote {
  let lights: readonly string[] = []
  /** Whose light is on without a question, by its shell, and which of them the glass has named last. */
  const holders = new Map<string, RemoteHolder>()
  const named = new Map<string, number>()
  /** Which question the line is for, and where it stands: it does not move while it is there. */
  let line: { readonly number: number; readonly row: number } | null = null
  const gate = createStreamGate({ now, later, hear: (session, heard) => bridge.hear(session, heard), isLive: (session) => lights.includes(session) })
  const questions = createQuestions({
    onCall,
    onAnswer: (number, verdict) => {
      bridge.answer(number, verdict)
      onChange()
    },
  })
  const dialog = createQuestionDialog(elements, questions.answer)
  const overlay = createQuestionOverlay()

  const keysFor = (mayTrust: boolean): ReadonlyMap<number, KeyClaim> => new Map(KEYS.map((number) => {
    const answer = answersTo(mayTrust).find(({ key }) => key === number)
    const legend = answer?.legend ?? ''
    return [number, {
      legend, light: answer === undefined ? 0 : 1, name: answer === undefined ? 'Nothing' : `${legend.charAt(0)}${legend.slice(1).toLowerCase()}`,
      press: () => undefined,
      // Whoever thinks better of it can still leave the key.
      release: (clicked) => { if (answer !== undefined && clicked === true) questions.answer(answer.verdict) },
    }]
  }))

  bridge.onQuestion((question) => {
    questions.asked(question)
    onChange()
  })
  bridge.onWithdrawn((number) => {
    questions.withdrawn(number)
    onChange()
  })
  bridge.onLights((sessions) => {
    lights = sessions
    for (const session of holders.keys()) if (!sessions.includes(session)) holders.delete(session)
    onChange()
  })
  bridge.onBegun((holder) => {
    holders.set(holder.session, holder)
    onChange()
  })

  /** Where it hides least: at the top, unless the program writes there. */
  const rowFor = ({ row, visible }: CursorState, rows: number): number => (visible && row === 0 ? rows - 1 : 0)

  const hasLight = (): boolean => lights.some((session) => session === place().session)

  /** Tells whose light it is as soon as it can be seen, not before, and once for each ssh however often its line is cut. */
  const nameHolder = (): void => {
    const { session, isFree } = place()
    const holder = session === null ? undefined : holders.get(session)
    if (holder === undefined || !isFree || named.get(holder.session) === holder.program) return
    named.set(holder.session, holder.program)
    onHolder(holder.server)
  }

  return {
    stream: (channel) => gate.channel(() => channel.id),
    apply(picture, t) {
      nameHolder()
      const shown = questions.look(t, place())
      if (shown === null) {
        if (line === null) return picture
        line = null
        setKeys(NO_KEYS)
        dialog.hide()
        overlay.leave(picture.grid)
        return picture
      }
      const { question: { number, server, mayTrust }, isReady } = shown
      const { cols, rows } = picture.grid
      if (line?.number !== number) {
        line = { number, row: rowFor(picture.cursor, rows) }
        setKeys(keysFor(mayTrust))
      }
      // The window may have become smaller.
      const row = Math.min(line.row, rows - 1)
      const words = composeQuestion(server, cols, mayTrust)
      dialog.show({ who: server ?? NOBODY, line: words, row, isReady, geometry: geometry() })
      return overlay.draw(picture, words, row)
    },
    get rowOfLine() {
      return line?.row ?? null
    },
    get hasLight() {
      return hasLight()
    },
    takeBack() {
      const { session } = place()
      if (session !== null && hasLight()) bridge.takeBack(session)
    },
    nextChange: questions.nextChange,
  }
}
