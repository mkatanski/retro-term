import type { SonarEcho, SonarRing } from '@shared/api'
import { LABELLED, type Reading } from './census'
import { echoName } from './echo-name'
import { RING_CPU, bearingOf, distanceOf, ringDistance, sizeOf } from './echo-place'

/** Resting light of an echo between two passes of the beam. */
const REST = { labelled: 0.75, busy: 0.5, idle: 0.3 } as const
const DEGREES = 180 / Math.PI

/** The range rings with the load they stand for. */
export const RINGS: readonly SonarRing[] = RING_CPU.map((cpu) => ({ at: ringDistance(cpu), label: String(cpu) }))

/** Cells for a name, by the width of the screen. */
export const nameCells = (cols: number): number => (cols >= 100 ? 14 : cols >= 80 ? 12 : 10)

/** RADAR-02: which echo stands for which process. The readings are in order, the busiest first. */
export const echoesOf = (readings: readonly Reading[], cellsForName: number): readonly SonarEcho[] =>
  readings.map(({ pid, name, cpu, memory }, index) => ({
    id: String(pid),
    bearing: bearingOf(pid) * DEGREES,
    distance: distanceOf(cpu, pid),
    size: sizeOf(memory),
    light: index < LABELLED ? REST.labelled : cpu >= 1 ? REST.busy : REST.idle,
    label: index < LABELLED ? `${echoName(name, cellsForName)} ${pid} ${Math.round(cpu)}%` : '',
  }))
