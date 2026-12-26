import type { PressedUnit } from '../input'
import { characterSpan, contentSpan, continuation, joinSpans, logicalLineSpan, spanText, wordSpan, type CellPosition, type TerminalEngine, type TextSpan } from '../terminal'
import { characterAt, edgeMoved, lastLine, moved, type Motion, type Place } from './motions'
import type { Stand } from './stand'

type Unit = 'character' | 'line'

/** What is selected. Lines are numbered as in LineNumbers. */
type Picked =
  /** With `v`, `V` or the mouse: whatever the cursor does next, it goes on. Both ends are included. */
  | { readonly kind: 'held'; readonly unit: Unit; readonly anchor: Place }
  /** With Shift and an arrow, from one place between two characters to another. The arrow alone lets go. */
  | { readonly kind: 'loose'; readonly anchor: Place; readonly edge: Place }
  /** A match, or everything. */
  | { readonly kind: 'found'; readonly span: TextSpan }

/** A button of the mouse is down since this place. */
interface Press {
  readonly unit: Unit | 'word'
  readonly place: Place
}

const BACKWARD: ReadonlySet<Motion> = new Set(['left', 'up', 'word-back', 'line-start', 'line-text', 'top'])

const isBefore = (one: Place, other: Place): boolean => one.line < other.line || (one.line === other.line && one.col < other.col)
const between = (one: Place, other: Place): TextSpan => {
  const [from, to] = isBefore(one, other) ? [one, other] : [other, one]
  return { startLine: from.line, startCol: from.col, endLine: to.line, endCol: to.col }
}
const shifted = (span: TextSpan, lines: number): TextSpan => ({ ...span, startLine: span.startLine + lines, endLine: span.endLine + lines })
const startOf = ({ startLine, startCol }: TextSpan): Place => ({ line: startLine, col: startCol })
const endOf = ({ endLine, endCol }: TextSpan): Place => ({ line: endLine, col: endCol })
const isEmpty = ({ startLine, startCol, endLine, endCol }: TextSpan): boolean => startLine === endLine && startCol === endCol

/** The cursor of copy mode on the text of a terminal, and what it selects (SEL-01 to SEL-05). Lines are numbered as in LineNumbers. */
export class Reader {
  /** On the first half of a wide character. */
  cursor: Place
  private readonly stand: Stand
  private picked: Picked | null = null
  /** Up and down come back to this column over shorter lines. */
  private wanted = 0
  private pressed: Press | null = null

  /** Begins at the cursor of the terminal when it is in view. What is selected and in view stays selected. */
  constructor(stand: Stand) {
    this.stand = stand
    const { baseY, cursorX, cursorY, viewportY } = this.buffer
    const { rows, cols } = stand.session.engine
    const cursorLine = baseY + cursorY
    this.cursor = this.numbered(cursorLine < viewportY + rows
      ? characterAt(this.buffer, { line: cursorLine, col: Math.min(cols - 1, cursorX) })
      : { line: viewportY + stand.view.rows - 1, col: 0 })
    this.wanted = this.cursor.col
    this.adopt()
  }

  /** What is selected, in numbered lines; null for nothing. */
  get span(): TextSpan | null {
    const { picked } = this
    if (picked === null) return null
    if (picked.kind === 'found') return picked.span
    if (picked.kind === 'loose') {
      const span = between(picked.anchor, picked.edge)
      return isEmpty(span) ? null : span
    }
    return this.unitsFrom(picked.anchor, this.cursor, picked.unit)
  }

  /** Call after output, when the stand is up to date. */
  update(): void {
    const { dropped } = this.stand.numbers
    const last = dropped + this.buffer.length - 1
    if (this.cursor.line < dropped) this.cursor = { line: dropped, col: 0 }
    else if (this.cursor.line > last) this.cursor = { line: last, col: 0 }
    // The terminal lets go of a selection when the text under it changes (INPUT-05).
    if (this.span !== null && this.stand.session.selection.span === null) this.picked = null
  }

  /** `isSelecting` with Shift. */
  move(motion: Motion, isSelecting: boolean): void {
    const isVertical = motion === 'up' || motion === 'down'
    if (isSelecting && this.picked?.kind !== 'held') this.stretch(motion)
    else this.moveTo(this.numbered(moved(this.buffer, this.local(this.cursor), motion, this.wanted)))
    if (!isVertical) this.wanted = this.cursor.col
  }

  /** Down by some lines, up by a negative number. */
  page(lines: number): void {
    const { buffer } = this
    const { line } = this.local(this.cursor)
    const wanted = Math.max(0, Math.min(Math.max(line, lastLine(buffer)), line + lines))
    this.moveTo(this.numbered(characterAt(buffer, { line: wanted, col: this.wanted })))
  }

  /** To the beginning of a line. */
  goTo(line: number): void {
    this.moveTo({ line, col: 0 })
    this.wanted = 0
  }

  /** To a match, which is selected unless the user is selecting already. */
  found(span: TextSpan): void {
    this.moveTo(startOf(span))
    this.wanted = this.cursor.col
    if (this.picked !== null) return
    this.picked = { kind: 'found', span }
    this.show()
  }

  /** `v` and `V`: begins to select, goes on with the other unit, or drops the selection. */
  toggle(unit: Unit): void {
    const { picked } = this
    if (picked?.kind === 'loose') this.hold(picked)
    if (picked?.kind === 'held' && picked.unit === unit) this.picked = null
    else this.picked = { kind: 'held', unit, anchor: this.picked?.kind === 'held' ? this.picked.anchor : this.cursor }
    this.show()
  }

  /** `o`: the cursor goes to the other end of the selection. */
  swap(): void {
    const { picked } = this
    if (picked === null) return
    if (picked.kind !== 'held') this.hold(picked)
    if (this.picked?.kind !== 'held') return
    const { anchor, unit } = this.picked
    this.picked = { kind: 'held', unit, anchor: this.cursor }
    this.cursor = anchor
    this.wanted = anchor.col
    this.show()
  }

  /** Lets go of what is selected. */
  drop(): void {
    this.picked = null
    this.show()
  }

  /** The cursor and the view stay where they are. */
  selectAll(): void {
    const span = contentSpan(this.buffer)
    this.picked = span === null ? null : { kind: 'found', span: shifted(span, this.stand.numbers.dropped) }
    this.show()
  }

  /** All that the command at a line has printed, by default the one that the cursor stands in (INPUT-19). */
  selectOutput(line = this.cursor.line): void {
    const { dropped } = this.stand.numbers
    const span = this.stand.session.outputSpan(line - dropped)
    if (span === null) return
    this.picked = { kind: 'found', span: shifted(span, dropped) }
    this.show()
  }

  /** A button of the mouse goes down over a cell of the screen. */
  press(cell: CellPosition, unit: PressedUnit): void {
    if (unit === 'output') {
      this.selectOutput(this.placeOf(cell).line)
      return
    }
    this.pressed = { unit, place: this.placeOf(cell) }
    this.picked = null
    if (unit === 'character') {
      this.cursor = this.pressed.place
      this.wanted = this.cursor.col
      this.show()
    } else this.extend(cell)
  }

  /** It is moved to another cell, still down. */
  extend(cell: CellPosition): void {
    if (this.pressed === null) return
    const { unit, place } = this.pressed
    const to = this.placeOf(cell)
    if (unit === 'word') {
      const { dropped } = this.stand.numbers
      const word = (at: Place): TextSpan => shifted(wordSpan(this.buffer, this.local(at)), dropped)
      const span = joinSpans(word(place), word(to))
      const [first, last] = [startOf(span), this.lastIn(span)]
      const isBackward = isBefore(to, startOf(word(place)))
      this.cursor = isBackward ? first : last
      this.picked = { kind: 'held', unit: 'character', anchor: isBackward ? last : first }
    } else {
      this.cursor = to
      this.picked = { kind: 'held', unit, anchor: place }
    }
    this.wanted = this.cursor.col
    this.show()
  }

  /** The view has gone somewhere else, and the cursor goes along unless it is selecting. */
  stayInView(): void {
    if (this.picked !== null) return
    const { firstLine, rows } = this.stand.view
    const line = Math.max(firstLine, Math.min(firstLine + rows - 1, this.cursor.line))
    if (line !== this.cursor.line) this.cursor = this.numbered(characterAt(this.buffer, this.local({ line, col: this.wanted })))
  }

  /** What `y` copies: the selection, else the word under the cursor; '' for neither. */
  get text(): string {
    const span = this.span ?? shifted(wordSpan(this.buffer, this.local(this.cursor)), this.stand.numbers.dropped)
    const text = this.stand.textOf(span)
    return this.picked === null && text.trim() === '' ? '' : text
  }

  /** What `Y` copies: the line under the cursor, however often it is wrapped. */
  get lineText(): string {
    return spanText(this.buffer, logicalLineSpan(this.buffer, this.local(this.cursor).line))
  }

  /** The beginning of what is selected; a row cannot be shorter than its line break. */
  excerpt(characters: number): string {
    const { span } = this
    if (span === null) return ''
    const endLine = span.startLine + characters
    const part = endLine < span.endLine ? { ...span, endLine, endCol: this.stand.session.engine.cols } : span
    return this.stand.textOf(part).slice(0, characters)
  }

  private get buffer(): TerminalEngine['buffer']['active'] {
    return this.stand.session.engine.buffer.active
  }

  private local({ line, col }: Place): Place {
    return { line: line - this.stand.numbers.dropped, col }
  }

  private numbered({ line, col }: Place): Place {
    return { line: line + this.stand.numbers.dropped, col }
  }

  private placeOf({ col, row }: CellPosition): Place {
    return this.numbered(characterAt(this.buffer, { line: this.buffer.viewportY + row, col }))
  }

  private unitsFrom(from: Place, to: Place, unit: Unit): TextSpan {
    const around = (place: Place): TextSpan => {
      const { line, col } = this.local(place)
      return unit === 'line' ? logicalLineSpan(this.buffer, line) : characterSpan(this.buffer, { line, col })
    }
    return shifted(joinSpans(around(from), around(to)), this.stand.numbers.dropped)
  }

  /** The last character of a selection. */
  private lastIn({ endLine, endCol }: TextSpan): Place {
    const { line } = this.local({ line: endLine, col: 0 })
    if (endCol > 0) return this.numbered(characterAt(this.buffer, { line, col: endCol - 1 }))
    const before = edgeMoved(this.buffer, { line, col: 0 }, 'left', 0)
    // Where the row above only wraps, that is its last character already; otherwise the end behind it.
    return this.numbered(line > 0 && continuation(this.buffer, line - 1) !== null ? before : characterAt(this.buffer, { ...before, col: Math.max(0, before.col - 1) }))
  }

  /** A selection of another kind is one of `v` from now on, with the cursor at the same end. A match begins anew, at the cursor. */
  private hold(picked: Picked): void {
    if (picked.kind === 'held') return
    const span = picked.kind === 'found' ? picked.span : between(picked.anchor, picked.edge)
    if (isEmpty(span)) {
      this.picked = null
      return
    }
    const [first, last] = [startOf(span), this.lastIn(span)]
    const isBackward = picked.kind === 'found' || isBefore(picked.edge, picked.anchor)
    this.cursor = isBackward ? first : last
    this.picked = { kind: 'held', unit: 'character', anchor: isBackward ? last : first }
  }

  private stretch(motion: Motion): void {
    const { picked } = this
    const isBackward = BACKWARD.has(motion)
    const [anchor, from] = picked?.kind === 'loose' ? [picked.anchor, picked.edge]
      : picked?.kind !== 'found' ? [this.cursor, this.cursor]
        : isBackward ? [endOf(picked.span), startOf(picked.span)] : [startOf(picked.span), endOf(picked.span)]
    const edge = this.numbered(edgeMoved(this.buffer, this.local(from), motion, this.wanted))
    this.picked = { kind: 'loose', anchor, edge }
    this.cursor = this.numbered(characterAt(this.buffer, this.local({ line: edge.line, col: Math.min(edge.col, this.stand.session.engine.cols - 1) })))
    this.show()
  }

  private moveTo(place: Place): void {
    this.cursor = place
    if (this.picked?.kind !== 'held') this.picked = null
    this.show()
  }

  private adopt(): void {
    const { selection } = this.stand.session
    const { span } = selection
    if (span === null) return
    const { view, numbers } = this.stand
    const numbered = shifted(span, numbers.dropped)
    const [first, last] = [startOf(numbered), this.lastIn(numbered)]
    const isSeen = ({ line }: Place): boolean => view.shows({ startLine: line, endLine: line })
    if (isSeen(last)) [this.picked, this.cursor] = [{ kind: 'held', unit: 'character', anchor: first }, last]
    else if (isSeen(first)) [this.picked, this.cursor] = [{ kind: 'held', unit: 'character', anchor: last }, first]
    this.wanted = this.cursor.col
    this.show()
  }

  /** The terminal draws the selection, and knows when its text changes. */
  private show(): void {
    const { selection } = this.stand.session
    const { span } = this
    if (span === null) selection.clear()
    else selection.range(shifted(span, -this.stand.numbers.dropped))
  }
}
