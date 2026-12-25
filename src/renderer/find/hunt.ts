import { LineNumbers, type TerminalSession, type TextSpan } from '../terminal'
import { FindView, type ScrolledTerminal } from './find-view'
import { Search } from './search'

export type HuntedTerminal = ScrolledTerminal & { readonly selection: Pick<TerminalSession['selection'], 'range' | 'span'> }

/** -1 is towards older text. */
export type Direction = 1 | -1

interface Place {
  readonly line: number
  readonly col: number
}

/** A step that waits until all matches are known. */
interface Step {
  readonly direction: Direction
  /** Where from, when that is no match that the user has seen. */
  readonly from: Place | null
}

const placeOf = ({ startLine, startCol }: TextSpan): Place => ({ line: startLine, col: startCol })

/** Going from one match to the next in one terminal. Lines are numbered as in LineNumbers. */
export class Hunt {
  readonly session: HuntedTerminal
  readonly view: FindView
  private readonly numbers: LineNumbers
  private readonly output: { dispose(): void }
  private search: Search
  private needle = ''
  /** What is nearest to this, upwards, is found first. */
  private origin: Place
  /** Place of the current match in the list; -1 for none. */
  private index = -1
  private current: Place | null = null
  /** The matches among which `index` was chosen. */
  private chosenVersion = -1
  /** The user has seen the current match. */
  private isSeen = false
  /** The view goes where the current match is. */
  private isFollowing = false
  private hasStepped = false
  private steps: Step[] = []

  /** `covered`: rows at the bottom of the tube that something else is drawn on. */
  constructor(session: HuntedTerminal, covered: number) {
    this.session = session
    this.numbers = new LineNumbers(session.engine)
    this.view = new FindView(session, this.numbers, covered)
    this.origin = this.bottom
    this.search = new Search(session.engine, this.numbers, '')
    this.output = session.engine.onWriteParsed(() => { this.search.touch() })
  }

  /** Looks for another text. The view goes to it when `isFollowing`. */
  look(needle: string, isFollowing: boolean): void {
    this.needle = needle
    this.isFollowing = isFollowing
    this.hasStepped = false
    this.steps = []
    this.begin()
  }

  /** To the next match, around the ends. A current one that is out of sight and was never seen comes first (FIND-02). */
  go(direction: Direction): void {
    this.request({ direction, from: null })
  }

  /** To the next match after the selected text, or after what is in view. */
  goFromSelection(direction: Direction): void {
    const { span } = this.session.selection
    this.request({ direction, from: span === null ? this.bottom : { line: span.startLine + this.numbers.dropped, col: span.startCol } })
  }

  /** The view stays where the user moves it. */
  letGo(): void {
    this.isFollowing = false
  }

  /** Goes on with the work; `now` in seconds. Call before the terminal is drawn. */
  advance(now: () => number): void {
    if (!this.numbers.update()) {
      this.view.forget()
      this.origin = this.bottom
      this.begin()
    }
    this.search.advance(now)
    this.settle()
  }

  /** Nothing is left to do until there is output. */
  get isComplete(): boolean {
    return this.search.isComplete
  }

  /** Changes with what matchesInView and isCurrent() return. */
  get version(): string {
    return `${this.search.version}/${this.index}`
  }

  /** The number of the current match from the top, and of all; null while they are not known. */
  get tally(): { readonly number: number; readonly count: number } | null {
    return this.needle === '' || !this.isComplete ? null : { number: this.index + 1, count: this.search.matches.count }
  }

  isCurrent({ startLine, startCol }: TextSpan): boolean {
    return this.current?.line === startLine && this.current.col === startCol
  }

  /** The line on the first row of the screen, lifted or not. */
  get firstLine(): number {
    return this.numbers.dropped + this.session.engine.buffer.active.viewportY
  }

  /** The matches on the screen. */
  get matchesInView(): readonly TextSpan[] {
    return this.search.between(this.firstLine, this.firstLine + this.session.engine.rows)
  }

  /** The end. Whoever has gone from match to match stays at the last one, which is selected; anybody else is back where they were (FIND-03). */
  end(): void {
    // What came since the last look may have moved the match, and a step may still wait.
    if (this.hasStepped) this.advance(() => 0)
    else if (!this.numbers.update()) this.view.forget()
    const match = this.search.matches.at(this.index)
    if (this.hasStepped && match !== null) {
      const { dropped } = this.numbers
      this.session.selection.range({ ...match, startLine: match.startLine - dropped, endLine: match.endLine - dropped })
    } else {
      this.view.restore()
    }
    this.output.dispose()
    this.numbers.dispose()
  }

  /** The end of what the user sees, and of what was seen before the line covered it. */
  private get bottom(): Place {
    return { line: this.firstLine + this.session.engine.rows - 1, col: Infinity }
  }

  private request(step: Step): void {
    // Whoever types and presses Return at once has as good as seen the first one.
    if (this.isFollowing) this.isSeen = true
    this.isFollowing = true
    this.hasStepped = true
    this.steps.push(step)
    this.settle()
  }

  private begin(): void {
    this.search = new Search(this.session.engine, this.numbers, this.needle)
    this.current = null
    this.index = -1
    this.isSeen = false
    this.chosenVersion = -1
  }

  /** Decides about the current match once all are known. */
  private settle(): void {
    if (!this.isComplete) return
    const { matches, version } = this.search
    if (version === this.chosenVersion && this.steps.length === 0) return
    if (version !== this.chosenVersion) this.choose()
    for (const step of this.steps) this.take(step)
    this.chosenVersion = version
    this.steps = []
    const match = matches.at(this.index)
    this.current = match === null ? null : placeOf(match)
    if (match === null) {
      if (this.isFollowing && !this.hasStepped) this.view.restore()
      return
    }
    if (this.isFollowing) this.view.reveal(match)
    if (this.view.shows(match)) this.isSeen = true
  }

  private choose(): void {
    const { matches } = this.search
    const { line, col } = this.current ?? this.origin
    const before = matches.countUpTo(line, col) - 1
    // Around the end. But when the current match is gone, the one after it is nearer.
    this.index = before >= 0 || this.current !== null ? Math.min(Math.max(0, before), matches.count - 1) : matches.count - 1
  }

  private take({ direction, from }: Step): void {
    const { matches } = this.search
    if (matches.count === 0) return
    if (from !== null) {
      const after = matches.countUpTo(from.line, from.col)
      const first = matches.at(after - 1)
      const isAtMatch = first?.startLine === from.line && first.startCol === from.col
      this.index = direction === 1 ? after : isAtMatch ? after - 2 : after - 1
    } else {
      const match = matches.at(this.index)
      if (this.isSeen || (match !== null && this.view.shows(match))) this.index += direction
    }
    this.index = (this.index + matches.count) % matches.count
    this.isSeen = true
    const match = matches.at(this.index)
    if (match !== null) this.origin = placeOf(match)
  }
}
