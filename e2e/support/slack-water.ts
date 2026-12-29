import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { expect } from '@playwright/test'
import type { Terminal } from './terminal'

// The example game in the real app. The rules themselves are tested beside the game, in sdk/examples/slack-water.

export const FOLDER = resolve('sdk/examples/slack-water')
export const TABLE = /SHIP {8}BRG {2}RNG {2}CRS SPD {2}TO/

export interface Start {
  readonly options?: string
  /** How long a sweep takes; the game's own four seconds are too long for a test. */
  readonly sweepMs?: number
  /** Without anything of Retro-Term: neither the variables, nor an answer when it asks through the terminal. */
  readonly isElsewhere?: boolean
  readonly program?: string
  /** The way to another monitor than that of the channel. */
  readonly socket?: string
}

/** Starts the game and leaves its first page, which explains it. */
export async function begin(term: Terminal, { options = '', sweepMs = 1500, isElsewhere = false, program = `'${process.execPath}' '${join(FOLDER, 'main.mjs')}'`, socket }: Start = {}): Promise<void> {
  if (isElsewhere) await term.page.evaluate(() => window.retroTerm.settings.set({ remotePrograms: 'off' }))
  const without = isElsewhere ? '-u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN ' : ''
  const other = socket === undefined ? '' : `RETRO_TERM_SOCKET='${socket}' `
  await term.start(`env ${without}${other}SLACK_WATER_SWEEP_MS=${sweepMs} ${program} ${options}`.trimEnd())
  await term.waitForText('ENTER: YOUR WATCH BEGINS', 15_000)
  await term.press('Enter')
  await term.waitForText(TABLE)
}

export async function order(term: Terminal, line: string): Promise<void> {
  await term.typeText(line)
  await term.press('Enter')
}

export const clock = async (term: Terminal): Promise<string> => /SLACK WATER {3}(\d\d:\d\d)/.exec(await term.screenText())?.[1] ?? ''

/** The first ship of the table: its letter, its name and its course. */
export async function firstShip(term: Terminal): Promise<{ letter: string; name: string; course: number }> {
  const [, letter = '', name = '', course = ''] = /([A-Z]) (\1[A-Z ]{8}) \d{3} +[\d.]+ {2}(\d{3}) (?:STOP|SLOW|HALF|FULL)/.exec(await term.screenText()) ?? []
  expect(letter, 'a ship in the table').not.toBe('')
  return { letter, name: name.trim(), course: Number(course) }
}

export const threeDigits = (course: number): string => String((course + 360) % 360).padStart(3, '0')

/** Asks the rules of the game what a watch without any order comes to. */
export const ask = (script: string): unknown => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
  import { createWatch, sweep } from ${JSON.stringify(join(FOLDER, 'harbour', 'world.mjs'))}
  const play = (seed, isDone) => { let world = createWatch(seed); while (!world.over && !isDone(world)) world = sweep(world).world; return world }
  console.log(JSON.stringify((${script})()))`], { encoding: 'utf8' }))
