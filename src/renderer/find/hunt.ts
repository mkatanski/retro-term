import type { Stand } from '../copy'
import type { TextSpan } from '../terminal'
import { Search } from './search'

/** -1 is towards older text. */
export type Direction = 1 | -1

interface Place {
  readonly line: number
  readonly col: number
}

/** A step that waits until all matches are known. */
interface Step {
  readonly direction: Direction
  /** Where from, when that is not the current match. */
  readonly from: Place | null
}

const placeOf = ({ startLine, startCol }: TextSpan): Place => ({ line: startLine, col: startCol })

/** Whether a match begins before a place and goes on behind it. */
const reaches = ({ endLine, endCol }: TextSpan, { line, col }: Place): boolean => line < endLine || (line === endLine && col < endCol)

/** Going from one match to the next in one terminal. Lines are numbered as in LineNumbers. */
export class Hunt {
  private readonly stand: Stand
  private readonly output: { dispose(): void }
  private search: Search
  /** The text that is looked for; '' for none. */
  needle = ''
  /** What is nearest to this, upwards, is found first. */
  private origin: Place
  /** Place of the current match in the list; -1 for none. */
  private index = -1
  private currentSpan: TextSpan | null = null
  /** The matches among which `index` was chosen. */
  private chosenVersion = -1
  /** The user has seen the current match. */
  private isSeen = false
  /** The view goes where the current match is. */
  private isFollowing = false
  private steps: Step[] = []
  private epoch: number
  /** Lines dropped at the last look. */
  private dropped: number

  constructor(stand: Stand) {
    this.stand = stand
    this.epoch = stand.epoch
    this.dropped = stand.numbers.dropped
    this.origin = this.bottom
    this.search = new Search(stand.session.engine, stand.numbers, '')
    this.output = stand.session.engine.onWriteParsed(() => { this.search.touch() })
  }

  /** Looks for another text, from the end of what is in view. The view goes to it when `isFollowing`. */
  look(needle: string, isFollowing: boolean): void {
    this.needle = needle
    this.isFollowing = isFollowing
    this.steps = []
    this.begin()
  }

  /** To the next match, around the ends. A current one that is out of sight and was never seen comes first (FIND-05). */
  go(direction: Direction): void {
    // Whoever types and goes on at once has as good as seen the first one.
    if (this.isFollowing) this.isSeen = true
    this.isFollowing = true
    this.steps.push({ direction, from: null })
    this.settle()
  }

  /** To the next match from a place, for somebody who moves the view alone (SEL-02). */
  goFrom(from: Place, direction: Direction): void {
    this.isFollowing = false
    this.steps.push({ direction, from })
    this.settle()
  }

  /** One more step, from wherever those that still wait will end. */
  goOn(direction: Direction): void {
    this.isSeen = true
    this.steps.push({ direction, from: null })
    this.settle()
  }

  /** The view stays where the user moves it. */
  letGo(): void {
    this.isFollowing = false
  }

  /** Goes on with the work; `now` in seconds. Call when the stand is up to date, before the terminal is drawn. */
  advance(now: () => number): void {
    if (this.epoch !== this.stand.epoch) {
      this.epoch = this.stand.epoch
      this.origin = this.bottom
      this.begin()
    }
    // A shorter history drops lines without any output (TERM-16).
    if (this.dropped !== this.stand.numbers.dropped) this.search.touch()
    this.dropped = this.stand.numbers.dropped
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

  get current(): TextSpan | null {
    return this.currentSpan
  }

  isCurrent({ startLine, startCol }: TextSpan): boolean {
    return this.currentSpan?.startLine === startLine && this.currentSpan.startCol === startCol
  }

  /** The matches on the screen. */
  get matchesInView(): readonly TextSpan[] {
    const { firstRow, session } = this.stand
    return this.search.between(firstRow, firstRow + session.engine.rows)
  }

  dispose(): void {
    this.output.dispose()
  }

  /** The end of what the user sees, and of what was seen before the line covered it. */
  private get bottom(): Place {
    return { line: this.stand.firstRow + this.stand.session.engine.rows - 1, col: Infinity }
  }

  private begin(): void {
    this.search = new Search(this.stand.session.engine, this.stand.numbers, this.needle)
    this.currentSpan = null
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
    this.currentSpan = match
    const { view } = this.stand
    if (match === null) {
      if (this.isFollowing) view.restore()
      return
    }
    if (this.isFollowing) view.reveal(match)
    if (view.shows(match)) this.isSeen = true
  }

  private choose(): void {
    const { matches } = this.search
    const { line, col } = this.currentSpan === null ? this.origin : placeOf(this.currentSpan)
    const before = matches.countUpTo(line, col) - 1
    // Around the end. But when the current match is gone, the one after it is nearer.
    this.index = before >= 0 || this.currentSpan !== null ? Math.min(Math.max(0, before), matches.count - 1) : matches.count - 1
  }

  private take({ direction, from }: Step): void {
    const { matches } = this.search
    if (matches.count === 0) return
    if (from !== null) {
      const after = matches.countUpTo(from.line, from.col)
      const nearest = matches.at(after - 1)
      const isInMatch = nearest !== null && reaches(nearest, from)
      this.index = direction === 1 ? after : isInMatch ? after - 2 : after - 1
    } else {
      const match = matches.at(this.index)
      if (this.isSeen || (match !== null && this.stand.view.shows(match))) this.index += direction
    }
    this.index = (this.index + matches.count) % matches.count
    this.isSeen = true
    const match = matches.at(this.index)
    if (match !== null) this.origin = placeOf(match)
  }
}
