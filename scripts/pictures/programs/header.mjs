// The name of the monitor over the whole width of the tube, and what it is.
import { wordmark } from '../lettering.mjs'
import { openTube, write } from './tube.mjs'

const LINE = 'A REAL TERMINAL INSIDE A WORN 1979 MONITOR'

const { monitor, rows, cell, width, height, options } = await openTube('header')
const letters = { height: 128, width: 88, gap: 17, step: 7.5, radius: 17, lights: [1.7, 1.25, 0.9, 0.6], stroke: 2.4, y: 0, ...options }
const { width: wide } = wordmark('RETRO-TERM', { ...letters, x: 0 })
const left = (width - wide) / 2
const row = rows - 1
// The letters stand in the middle of what the line of text leaves free.
const y = Math.max(0, ((row - 1) * cell.height - letters.height) / 2)
await monitor.show({ id: 'name', view: [width, height], elements: wordmark('RETRO-TERM', { ...letters, x: left, y }).elements })

write(row, left / cell.width + 1, LINE)
write(row, (left + wide) / cell.width - 6, 'ready> ')
process.stdout.write('\x1b[?25h\x1b[2 q')
