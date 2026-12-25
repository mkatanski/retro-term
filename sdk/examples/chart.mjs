// An animated chart of the load of this machine, with a gauge of its memory, in the upper right corner of the terminal.
// It leaves the rest alone: try `node sdk/examples/chart.mjs &` and go on working. Ctrl+C ends it, or `fg` first.
import { cpus, freemem, totalmem } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { run } from './run.mjs'

const STEP_MS = 250
/** Half a minute. */
const CAPACITY = (30 * 1000) / STEP_MS

const readTimes = () => {
  const times = cpus().map((cpu) => cpu.times)
  const idle = times.reduce((sum, time) => sum + time.idle, 0)
  return { idle, all: times.reduce((sum, time) => sum + time.idle + time.user + time.sys + time.nice + time.irq, 0) }
}

const text = (id, at, content, more) => ({ type: 'text', id, at, text: content, ...more })

/** A radius counts rows, and a row is more than two columns high. */
const gauge = () => ({
  type: 'gauge', id: 'memory', center: [37, 6], radius: 2.5, max: 100, value: 100 * (1 - freemem() / totalmem()), ticks: 4, label: 'MEM',
})

await run('chart', async (monitor) => {
  await monitor.show({
    id: 'load', opaque: true,
    // A column from the right edge and a row from the top.
    area: { col: -46, row: 1, cols: 45, rows: 11 },
    elements: [
      text('title', [1, 0], 'LOAD', { tone: 'bright' }),
      text('now', [29, 0], '  0 %', { align: 'right' }),
      { type: 'chart', id: 'load', at: [1, 1.5], size: [28, 9], kind: 'area', capacity: CAPACITY, min: 0, max: 100, grid: [3, 5] },
      gauge(),
    ],
  })

  let before = readTimes()
  for (;;) {
    await sleep(STEP_MS)
    const now = readTimes()
    const load = 100 * (1 - (now.idle - before.idle) / Math.max(1, now.all - before.all))
    before = now
    await monitor.update({
      id: 'load', push: { load: [load] },
      set: [gauge(), text('now', [29, 0], `${Math.round(load)} %`.padStart(5), { align: 'right', tone: load > 80 ? 'inverse' : 'normal' })],
    })
  }
})
