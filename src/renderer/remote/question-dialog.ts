import type { RemoteVerdict } from '@shared/api'
import { pictureToPoint, type ScreenGeometry } from '../input'
import type { QuestionLine } from './question-line'

export interface QuestionElements {
  /** Has the role `alertdialog`, and never the focus. */
  readonly dialog: HTMLElement
  readonly text: HTMLElement
  readonly answers: Readonly<Record<RemoteVerdict, HTMLButtonElement>>
}

/** The question for the mouse and for a screen reader (REMOTE-18): a button over each answer that is drawn. */
export interface QuestionDialog {
  show(view: { readonly who: string; readonly line: QuestionLine; readonly row: number; readonly isReady: boolean; readonly geometry: ScreenGeometry }): void
  hide(): void
}

function boxOf(row: number, from: number, to: number, geometry: ScreenGeometry): string {
  const { originX, originY, cellWidth, cellHeight } = geometry.metrics
  const [left, top] = [originX + from * cellWidth, originY + row * cellHeight]
  const start = pictureToPoint({ x: left, y: top }, geometry)
  const end = pictureToPoint({ x: originX + to * cellWidth, y: top + cellHeight }, geometry)
  return `left: ${Math.round(start.x)}px; top: ${Math.round(start.y)}px; width: ${Math.round(end.x - start.x)}px; height: ${Math.round(end.y - start.y)}px;`
}

export function createQuestionDialog({ dialog, text, answers }: QuestionElements, onAnswer: (verdict: RemoteVerdict) => void): QuestionDialog {
  const buttons = [['once', answers.once], ['always', answers.always], ['no', answers.no]] as const
  for (const [verdict, button] of buttons) {
    // The keyboard stays with the program (REMOTE-11).
    button.addEventListener('mousedown', (event) => { event.preventDefault() })
    button.addEventListener('click', () => { onAnswer(verdict) })
  }

  return {
    show({ who, line, row, isReady, geometry }) {
      const words = `${who} asks for the monitor`
      if (text.textContent !== words) text.textContent = words
      const whole = boxOf(row, 0, line.text.length, geometry)
      if (dialog.style.cssText !== whole) dialog.style.cssText = whole
      for (const [verdict, button] of buttons) {
        const place = line.answers.find((answer) => answer.verdict === verdict)
        const box = place === undefined ? '' : boxOf(row, place.from, place.to, geometry)
        if (button.style.cssText !== box) button.style.cssText = box
        const isOffered = place !== undefined
        if (button.hidden === isOffered) button.hidden = !isOffered
        const isReadyFor = isReady && isOffered
        if (button.disabled === isReadyFor) button.disabled = !isReadyFor
      }
      dialog.hidden = false
    },
    hide() {
      dialog.hidden = true
    },
  }
}
