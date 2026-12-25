import type { SceneElement } from '@shared/api'
import { createChartPart } from './chart-part'
import { createGaugePart } from './gauge-part'
import type { Part } from './part'
import { createShapePart } from './shape-part'
import { createSonarPart } from './sonar-part'
import { createTextPart } from './text-part'

/** `t`: when the element comes on; what moves starts then. */
export function createPart(element: SceneElement, t: number): Part {
  switch (element.type) {
    case 'text':
      return createTextPart(element)
    case 'sonar':
      return createSonarPart(element, t)
    case 'chart':
      return createChartPart(element, t)
    case 'gauge':
      return createGaugePart(element, t)
    default:
      return createShapePart(element, t)
  }
}
