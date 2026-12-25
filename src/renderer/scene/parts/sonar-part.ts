import type { SonarElement } from '@shared/api'
import { CellFlag } from '../../contracts/cell-grid'
import { boxAround, touches } from '../box'
import { splitText, type Run } from '../letters'
import type { Slot } from '../slot'
import type { Scope } from '../sonar/scope'
import { MOST_LABELS, createSonar, type SonarView } from '../sonar/sonar'
import { toX, toY, type Space } from '../space'
import { PLAIN_PART, type Part, type PartView } from './part'

/** To find room for one label takes about as long as so many strokes. */
const LABEL_STEPS = 32

/** Rows that the radius takes at least, for the numbers of the bearings to be worth their room. */
const ROWS_FOR_BEARINGS = 3.5

const runOf = ({ col, row, text }: Slot, flags: number): Run => ({ col, row, cells: splitText(text), flags })

export function createSonarPart(first: SonarElement, t: number): Part {
  let element = first
  const sonar = createSonar()
  sonar.set(t, first)
  const labelsOf = ({ echoes, rings }: SonarElement): number => Math.min(MOST_LABELS, echoes.filter(({ label }) => label !== '').length) + rings.length
  let labels = labelsOf(first)
  let fitted: { readonly space: Space; readonly element: SonarElement; readonly scope: Scope } | null = null

  const look = ({ space, metrics, still, tube, unit }: PartView): SonarView => {
    if (fitted?.space !== space || fitted.element !== element) {
      const radius = element.radius * space.length
      const scope = { cx: toX(space, element.center[0]), cy: toY(space, element.center[1]), radius, unit, bearings: radius >= ROWS_FOR_BEARINGS * metrics.cellHeight }
      fitted = { space, element, scope }
    }
    return { scope: fitted.scope, metrics, still, tube }
  }

  return {
    ...PLAIN_PART,
    get element() {
      return element
    },
    get letterVersion() {
      return sonar.labelVersion
    },
    become(next, now) {
      if (next.type !== 'sonar') return false
      sonar.set(now, next)
      element = next
      labels = labelsOf(next)
      return true
    },
    get steps() {
      return element.echoes.length
    },
    get letterSteps() {
      return LABEL_STEPS * labels
    },
    isSeen(_now, view) {
      const { cx, cy, radius } = look(view).scope
      return touches(view.space, boxAround(cx, cy, radius))
    },
    advance(now, { still }) {
      sonar.advance(now, still)
    },
    letter(now, view, board) {
      sonar.letter(now, look(view), board)
      return [...sonar.quiet.map((slot) => runOf(slot, CellFlag.Dim)), ...sonar.tags.map((slot) => runOf(slot, 0))]
    },
    draw(now, view, brush) {
      sonar.draw(now, look(view), brush)
      return !view.still && element.sweep > 0
    },
    painted() {
      sonar.painted()
    },
  }
}
