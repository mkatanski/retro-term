import { computeLayout, HOUSING, type ChassisForm, type Size } from '../chassis/layout'
import type { GridMetrics } from '../contracts/render'
import type { RenderView } from '../gpu/renderer'
import { computeGridMetrics } from '../gpu/text'

/** Where everything is right now. */
export interface View extends RenderView {
  readonly form: ChassisForm
  readonly metrics: GridMetrics
}

/** The view for a window; parts that stay the same keep their identity, so that others can tell what changed. */
export function nextView(previous: View | null, window: Size, dpr: number, fontSize: number, form: ChassisForm = HOUSING): View {
  const isSame = previous?.layout.window.width === window.width && previous.layout.window.height === window.height &&
    previous.form.mode === form.mode && previous.form.size === form.size
  if (isSame && previous.dpr === dpr && previous.fontSize === fontSize) return previous
  const layout = isSame ? previous.layout : computeLayout(window, form)
  return { layout, form, dpr, fontSize, metrics: computeGridMetrics(layout.screen, fontSize, dpr, layout.scale) }
}
