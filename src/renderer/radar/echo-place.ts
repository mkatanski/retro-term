const TURN = 2 * Math.PI
const GOLDEN = 0.6180339887498949
const PLASTIC = 0.7548776662466927
/** Percent of one core; more than four busy cores is as near to the centre as it gets. */
const FULL_CPU = 400
const CORE = 0.1
const MB = 1024 * 1024
const SMALLEST_MEMORY = 4 * MB
const LARGEST_MEMORY = 8192 * MB

/** Where processes that do nothing lie, in parts of the scope's radius. */
export const BELT = { inner: 0.8, outer: 0.93 } as const

/** The range rings: percent of one core. */
export const RING_CPU = [1, 10, 100] as const

const fraction = (value: number): number => value - Math.floor(value)
const finite = (value: number, low: number, high: number): number => (Number.isNaN(value) ? low : Math.min(high, Math.max(low, value)))

/** Radians, 0 is straight up, clockwise. Neighbouring pids land far apart, and a pid always in the same place. */
export function bearingOf(pid: number): number {
  return fraction(finite(pid, 0, Number.MAX_SAFE_INTEGER) * GOLDEN) * TURN
}

/** Distance from the centre of a process that uses exactly this much, 0..1 of the radius. */
export function ringDistance(cpu: number): number {
  const busy = Math.log1p(finite(cpu, 0, FULL_CPU)) / Math.log1p(FULL_CPU)
  return CORE + (BELT.inner - CORE) * (1 - busy)
}

/** Busy ones near the centre. The idle ones would all share one circle, so each keeps a depth of its own in the belt. */
export function distanceOf(cpu: number, pid: number): number {
  const idle = 1 - finite(cpu, 0, 1)
  const depth = fraction(finite(pid, 0, Number.MAX_SAFE_INTEGER) * PLASTIC)
  return ringDistance(cpu) + depth * (BELT.outer - BELT.inner) * idle
}

/** 0..1 from the resident memory, by its order of magnitude. */
export function sizeOf(memory: number): number {
  const bytes = finite(memory, SMALLEST_MEMORY, LARGEST_MEMORY)
  return Math.log2(bytes / SMALLEST_MEMORY) / Math.log2(LARGEST_MEMORY / SMALLEST_MEMORY)
}
