/** Knob values are whole numbers from 0 to 100 (CTRL-01). */
const DRAG_RANGE_PT = 200
const FINE_FACTOR = 0.2
const WHEEL_PT_PER_STEP = 20
const LINE_PT = 33

export const clampKnob = (value: number): number => Math.min(100, Math.max(0, value))

const gear = (fine: boolean): number => (fine ? FINE_FACTOR : 1)

/** `upwards` is how far the pointer moved up since the last event. */
export const dragChange = (upwards: number, fine: boolean): number => (upwards / DRAG_RANGE_PT) * 100 * gear(fine)

/** One notch of a mouse wheel is about 100 px of delta, and as much as one arrow press. */
export function wheelChange(event: WheelEvent): number {
  // macOS turns a Shift+wheel into a sideways one.
  const delta = event.deltaY || event.deltaX
  const points = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? delta * LINE_PT : delta
  return (-points / WHEEL_PT_PER_STEP) * gear(event.shiftKey)
}

/** The value a key asks for, or null when the key is not the knob's. */
export function keyValue(current: number, key: string, fine: boolean): number | null {
  const step = fine ? 1 : 5
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return clampKnob(current + step)
    case 'ArrowDown':
    case 'ArrowLeft':
      return clampKnob(current - step)
    case 'PageUp':
      return clampKnob(current + 10)
    case 'PageDown':
      return clampKnob(current - 10)
    case 'Home':
      return 0
    case 'End':
      return 100
    default:
      return null
  }
}
