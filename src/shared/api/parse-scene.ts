import { API_LIMITS } from './limits'
import { ParamError, type Reader } from './reader'
import {
  CHART_KINDS, SCENE_PLACES, TEXT_ALIGNS, TEXT_TONES,
  type ElementType, type Position, type Scene, type SceneArea, type SceneElement, type SceneUpdate, type SonarEcho, type SonarRing,
} from './scene'

const FAR = 10_000
const MAX_CELLS = 4096
const { elements: MAX_ELEMENTS, points: MAX_POINTS, echoes: MAX_ECHOES, values: MAX_VALUES, text: MAX_TEXT, id: MAX_ID } = API_LIMITS

const position = (reader: Reader): Position => {
  const [x, y, ...rest] = reader.list(2)
  if (x === undefined || y === undefined || rest.length > 0) return reader.fail('a list of two numbers')
  return [x.number(-FAR, FAR), y.number(-FAR, FAR)]
}
const size = (reader: Reader): Position => {
  const [width, height] = position(reader)
  return width >= 0 && height >= 0 ? [width, height] : reader.fail('two numbers that are not negative')
}
const points = (reader: Reader, least: number): readonly Position[] => {
  const list = reader.list(MAX_POINTS).map(position)
  return list.length >= least ? list : reader.fail(`a list of at least ${least} positions`)
}

const BASE = ['type', 'id', 'blink'] as const
const DRAWN = [...BASE, 'light', 'width', 'spin'] as const
type BaseFields = Readonly<Record<(typeof BASE)[number], Reader>>
type DrawnFields = Readonly<Record<(typeof DRAWN)[number], Reader>>

const base = ({ id, blink }: BaseFields, index: number): { readonly id: string; readonly blink: number } => ({
  id: id.isMissing ? `#${index}` : id.name(MAX_ID),
  // Not faster than twice a second (NFR-08).
  blink: blink.isMissing || blink.number(0, 60) === 0 ? 0 : blink.number(0.5, 60),
})
const drawn = (fields: DrawnFields, index: number, width = 1.5) => ({
  ...base(fields, index),
  light: fields.light.number(0, 2, 1),
  width: fields.width.number(0.5, 16, width),
  spin: fields.spin.number(-360, 360, 0),
})
const fill = (reader: Reader): number => reader.number(0, 2, 0)

const ring = (reader: Reader): SonarRing => {
  const { at, label } = reader.fields(['at', 'label'])
  return { at: at.number(0, 1), label: label.text(8, '') }
}
const echo = (reader: Reader): SonarEcho => {
  const { id, bearing, distance, size: extent, light, label } = reader.fields(['id', 'bearing', 'distance', 'size', 'light', 'label'])
  return {
    id: id.name(MAX_ID), bearing: bearing.number(-FAR, FAR), distance: distance.number(0, 1),
    size: extent.number(0, 1, 0.3), light: light.number(0, 1, 0.5), label: label.text(32, ''),
  }
}

/** Two things with one name could not be told apart later. */
function unique<Item extends { readonly id: string }>(items: readonly Item[], reader: Reader): readonly Item[] {
  return new Set(items.map(({ id }) => id)).size === items.length ? items : reader.fail('a list in which every id is there once')
}

const ELEMENTS: Readonly<Record<ElementType, (reader: Reader, index: number) => SceneElement>> = {
  text(reader, index) {
    const fields = reader.fields([...BASE, 'at', 'text', 'align', 'tone'])
    return {
      type: 'text', ...base(fields, index), at: position(fields.at), text: fields.text.text(MAX_TEXT),
      align: fields.align.oneOf(TEXT_ALIGNS, 'left'), tone: fields.tone.oneOf(TEXT_TONES, 'normal'),
    }
  },
  line(reader, index) {
    const fields = reader.fields([...DRAWN, 'points'])
    return { type: 'line', ...drawn(fields, index), points: points(fields.points, 2) }
  },
  polygon(reader, index) {
    const fields = reader.fields([...DRAWN, 'points', 'fill'])
    return { type: 'polygon', ...drawn(fields, index), points: points(fields.points, 3), fill: fill(fields.fill) }
  },
  rect(reader, index) {
    const fields = reader.fields([...DRAWN, 'at', 'size', 'fill'])
    return { type: 'rect', ...drawn(fields, index), at: position(fields.at), size: size(fields.size), fill: fill(fields.fill) }
  },
  circle(reader, index) {
    const fields = reader.fields([...DRAWN, 'center', 'radius', 'fill'])
    return { type: 'circle', ...drawn(fields, index), center: position(fields.center), radius: fields.radius.number(0, FAR), fill: fill(fields.fill) }
  },
  arc(reader, index) {
    const fields = reader.fields([...DRAWN, 'center', 'radius', 'from', 'to'])
    return {
      type: 'arc', ...drawn(fields, index), center: position(fields.center), radius: fields.radius.number(0, FAR),
      from: fields.from.number(-FAR, FAR), to: fields.to.number(-FAR, FAR),
    }
  },
  dot(reader, index) {
    const fields = reader.fields([...DRAWN, 'at'])
    return { type: 'dot', ...drawn(fields, index, 3), at: position(fields.at) }
  },
  sonar(reader, index) {
    const fields = reader.fields([...BASE, 'center', 'radius', 'sweep', 'rings', 'scale', 'echoes'])
    return {
      type: 'sonar', ...base(fields, index), center: position(fields.center), radius: fields.radius.number(0, FAR),
      // Faster than a turn a second it would flicker (NFR-08).
      sweep: fields.sweep.isMissing ? 5 : fields.sweep.number(0, 60) === 0 ? 0 : fields.sweep.number(1, 60),
      rings: fields.rings.isMissing ? [] : fields.rings.list(12).map(ring),
      scale: fields.scale.boolean(true),
      echoes: fields.echoes.isMissing ? [] : unique(fields.echoes.list(MAX_ECHOES).map(echo), fields.echoes),
    }
  },
  chart(reader, index) {
    const fields = reader.fields([...DRAWN, 'at', 'size', 'kind', 'values', 'capacity', 'min', 'max', 'grid'])
    const values = fields.values.isMissing ? [] : numbers(fields.values)
    const [min, max] = [fields.min.orNull(amount), fields.max.orNull(amount)]
    if (min !== null && max !== null && min >= max) return fields.max.fail('more than min')
    return {
      type: 'chart', ...drawn(fields, index), at: position(fields.at), size: size(fields.size), kind: fields.kind.oneOf(CHART_KINDS, 'line'),
      values, capacity: fields.capacity.integer(2, MAX_VALUES, Math.max(2, values.length === 0 ? 60 : values.length)), min, max,
      grid: fields.grid.isMissing ? [0, 0] : fields.grid.orNull(gridLines),
    }
  },
  gauge(reader, index) {
    const fields = reader.fields([...DRAWN, 'center', 'radius', 'value', 'min', 'max', 'ticks', 'label'])
    const [min, max] = [fields.min.isMissing ? 0 : amount(fields.min), fields.max.isMissing ? 1 : amount(fields.max)]
    if (min >= max) return fields.max.fail('more than min')
    return {
      type: 'gauge', ...drawn(fields, index), center: position(fields.center), radius: fields.radius.number(0, FAR),
      value: amount(fields.value), min, max, ticks: fields.ticks.integer(1, 20, 5), label: fields.label.text(32, ''),
    }
  },
}

const amount = (reader: Reader): number => reader.number(-1e15, 1e15)
const numbers = (reader: Reader): readonly number[] => reader.list(MAX_VALUES).map(amount)
const gridLines = (reader: Reader): Position => {
  const [across, down] = size(reader)
  return Number.isInteger(across) && Number.isInteger(down) && across <= 40 && down <= 40 ? [across, down] : reader.fail('two whole numbers from 0 to 40')
}

const ELEMENT_TYPES = Object.keys(ELEMENTS) as ElementType[]

function parseElements(reader: Reader): readonly SceneElement[] {
  const list = reader.list(MAX_ELEMENTS).map((item, index) => {
    const type = item.names().includes('type') ? item.pick('type').oneOf(ELEMENT_TYPES) : item.fail(`an object with a type: ${ELEMENT_TYPES.join(', ')}`)
    return ELEMENTS[type](item, index)
  })
  const drawnPoints = list.reduce((sum, element) => sum + ('points' in element ? element.points.length : 0), 0)
  if (drawnPoints > MAX_POINTS) return reader.fail(`a list with at most ${MAX_POINTS} points in all its lines and polygons`)
  return unique(list, reader)
}

function parseArea(reader: Reader): SceneArea {
  const { col, row, cols, rows } = reader.fields(['col', 'row', 'cols', 'rows'])
  return {
    col: col.integer(-MAX_CELLS, MAX_CELLS), row: row.integer(-MAX_CELLS, MAX_CELLS),
    cols: cols.integer(1, MAX_CELLS), rows: rows.integer(1, MAX_CELLS),
  }
}

const parseView = (reader: Reader): Position => {
  const [width, height] = size(reader)
  return width > 0 && height > 0 ? [width, height] : reader.fail('two numbers above 0')
}

export function parseScene(reader: Reader): Scene {
  const { id, place, area, view, opaque, elements } = reader.fields(['id', 'place', 'area', 'view', 'opaque', 'elements'])
  return {
    id: id.name(MAX_ID), place: place.oneOf(SCENE_PLACES, 'terminal'), area: area.orNull(parseArea), view: view.orNull(parseView),
    opaque: opaque.boolean(false), elements: elements.isMissing ? [] : parseElements(elements),
  }
}

export function parseSceneUpdate(reader: Reader): SceneUpdate {
  const { id, set, push, remove } = reader.fields(['id', 'set', 'push', 'remove'])
  const values = push.isMissing ? [] : push.names().map((name) => ({ id: name, values: numbers(push.pick(name)) }))
  if (values.length > MAX_ELEMENTS) throw new ParamError(`push must name at most ${MAX_ELEMENTS} charts`)
  return {
    id: id.name(MAX_ID),
    set: set.isMissing ? [] : named(set),
    push: values,
    remove: remove.isMissing ? [] : remove.list(MAX_ELEMENTS).map((item) => item.name(MAX_ID)),
  }
}

/** In an update an element without a name would be a guess at which one is meant. */
function named(reader: Reader): readonly SceneElement[] {
  for (const item of reader.list(MAX_ELEMENTS)) if (!item.names().includes('id')) item.fail('an element with an id')
  return parseElements(reader)
}
