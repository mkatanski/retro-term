import { pictureToPoint, type ScreenGeometry } from '../input'
import type { PlacedWord } from './look-at'

/** A word and the picture that it is drawn in. */
export interface WordOnGlass {
  readonly word: PlacedWord
  readonly geometry: ScreenGeometry
}

/** CSS px of the window. */
export interface WordPlace {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  /** How wide the word is when it does not wrap. */
  readonly whole: number
}

/**
 * The tube shows its text as a picture, and macOS finds no word in one. This is the same word as text of the page, at the
 * same place, for as long as macOS may ask for it (APP-16).
 */
export interface UnseenWord {
  place(shown: WordOnGlass | null): void
  readonly select: () => void
  /** Nothing else has been selected since. */
  readonly isSelected: boolean
}

/** Of the font below, in em. */
const USUAL_ADVANCE = 0.602

/** Where the cells of a word are drawn, as an upright box: the glass bends no word by more than a pixel or two. */
export function placeOf({ row, from, to, cells }: PlacedWord, geometry: ScreenGeometry): WordPlace {
  const { originX, originY, cellWidth, cellHeight } = geometry.metrics
  const at = (col: number, line: number) => pictureToPoint({ x: originX + col * cellWidth, y: originY + line * cellHeight }, geometry)
  const left = at(from, row + 0.5)
  const right = at(to, row + 0.5)
  const top = at((from + to) / 2, row)
  const bottom = at((from + to) / 2, row + 1)
  const width = right.x - left.x
  const height = bottom.y - top.y
  return { left: left.x, top: (left.y + right.y - height) / 2, width, height, whole: (width * cells) / (to - from) }
}

export interface UnseenWordOptions {
  /** The pointer finds it, not what lies below: a force click looks for its word that way. */
  readonly isUnderPointer?: boolean
}

export function createUnseenWord(parent: HTMLElement | ShadowRoot, { isUnderPointer = false }: UnseenWordOptions = {}): UnseenWord {
  const document = parent.ownerDocument
  const box = document.createElement('div')
  const text = document.createElement('span')
  box.append(text)
  box.hidden = true
  // The mirror is what a screen reader reads.
  box.setAttribute('aria-hidden', 'true')
  Object.assign(box.style, {
    position: 'fixed', overflow: 'hidden', whiteSpace: 'pre', fontFamily: 'Menlo, monospace', userSelect: 'text',
    // macOS draws the word anew in the colour it has; without one, black on its own yellow.
    opacity: '0', color: 'transparent', pointerEvents: isUnderPointer ? 'auto' : 'none',
  })
  parent.append(box)
  let shown = ''

  return {
    place(next) {
      const place = next === null ? null : placeOf(next.word, next.geometry)
      const facts = place === null ? '' : JSON.stringify([next?.word.text, place.left, place.top, place.width, place.height, place.whole])
      if (facts === shown) return
      shown = facts
      box.hidden = place === null
      text.textContent = next?.word.text ?? ''
      if (place === null) return
      const { left, top, width, height, whole } = place
      const guess = height / 2
      Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, lineHeight: `${height}px`, fontSize: `${guess}px` })
      // As wide as the drawn one, whatever its letters are: the pointer must be on it, and macOS draws its own over it.
      const natural = text.getBoundingClientRect().width || USUAL_ADVANCE * guess * (next?.word.cells ?? 1)
      box.style.fontSize = `${(guess * whole) / natural}px`
    },
    select() {
      document.getSelection()?.selectAllChildren(text)
    },
    get isSelected() {
      const anchor = document.getSelection()?.anchorNode ?? null
      return anchor !== null && text.contains(anchor)
    },
  }
}
