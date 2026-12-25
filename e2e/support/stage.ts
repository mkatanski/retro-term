import { expect } from '@playwright/test'
import type { Settings } from '../../src/shared/settings'
import { lightOf, type LightFrame, type LightWatch } from './light'
import type { Region } from './pixels'
import type { Terminal } from './terminal'

/** Without the knob's snow, hum and jitter only what a test provokes can move. */
export const STILL: Partial<Settings> = { interference: 0 }

/** Region of whole cells; `col` and `row` may be fractional. */
export async function cells(term: Terminal, col: number, row: number, cols: number, rows: number): Promise<Region> {
  const from = await term.cellPoint({ col: col - 0.5, row: row - 0.5 })
  const to = await term.cellPoint({ col: col + cols - 0.5, row: row + rows - 0.5 })
  return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y }
}

/** Runs a script that takes the screen for itself: no prompt, no cursor, one step per key. */
export async function play(term: Terminal, script: string): Promise<void> {
  await term.writeHome('play.zsh', `printf '\\e[2J\\e[H\\e[?25l'\n${script}\nprint -n done\nread -sk1\n`)
  await term.start('zsh play.zsh')
}

export async function framesFor(watch: LightWatch, seconds: number): Promise<LightFrame[]> {
  const from = await watch.now()
  await expect.poll(() => watch.frames.at(-1)?.time ?? 0).toBeGreaterThan(from + seconds)
  return watch.frames.filter(({ time }) => time >= from && time <= from + seconds)
}

/** The tube has warmed up and its supply no longer swings, which the picture shows. */
export async function warm(term: Terminal, watch: LightWatch): Promise<void> {
  await expect.poll(async () => (await term.stats()).signal.power).toBe(1)
  await framesFor(watch, 0.6)
}

export const peak = (frames: readonly LightFrame[]): number => Math.max(...frames.map(lightOf))
export const floor = (frames: readonly LightFrame[]): number => Math.min(...frames.map(lightOf))
