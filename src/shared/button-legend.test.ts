import { describe, expect, it } from 'vitest'
import { cleanLegend, legendOf, nameOf } from './button-legend'
import { BUTTON_COMMANDS, DEFAULT_BUTTONS, LEGEND_LENGTH, MAX_BUTTON_TEXT, type ButtonAction } from './buttons'

const typed = (text: string, run = true): ButtonAction => ({ text, run })

describe('CTRL-10 the legend above a programmable key', () => {
  it('is NEW, FIND, RADAR, COIL and FULL from the factory', () => {
    expect(DEFAULT_BUTTONS.map(legendOf)).toEqual(['NEW', 'FIND', 'RADAR', 'COIL', 'FULL'])
  })

  it('has a word of its own for every command, short enough for the plate', () => {
    const legends = BUTTON_COMMANDS.map((command) => legendOf({ command }))
    for (const [index, legend] of legends.entries()) expect(legend, BUTTON_COMMANDS[index]).toMatch(/^[A-Z0-9][A-Z0-9 -]*$/)
    expect(Math.max(...legends.map((legend) => legend.length))).toBeLessThanOrEqual(LEGEND_LENGTH)
    expect(new Set(legends).size).toBe(BUTTON_COMMANDS.length)
  })

  it('is the first word of a typed text, in capitals and cut to six letters', () => {
    expect(legendOf(typed('git status'))).toBe('GIT')
    expect(legendOf(typed('git status', false))).toBe('GIT')
    expect(legendOf(typed('  docker-compose up'))).toBe('DOCKER')
    expect(legendOf(typed('top'))).toBe('TOP')
  })

  it('leaves out what cannot be stamped, and an accent rather than its letter', () => {
    expect(legendOf(typed('./build.sh --all'))).toBe('BUILDS')
    expect(legendOf(typed('żółw idzie'))).toBe('ZOLW')
    expect(legendOf(typed('日本 echo ok'))).toBe('ECHO')
    // The capital of ß is two letters: they are counted after they have grown.
    expect(legendOf(typed('straßen'))).toBe('STRASS')
    expect(cleanLegend('a\u0007b\u200bc')).toBe('ABC')
  })

  it('API-04 keeps a space between the words of a program, and none at the ends', () => {
    expect(cleanLegend('ch 1')).toBe('CH 1')
    expect(cleanLegend(' ! fire at will')).toBe('FIRE A')
    expect(cleanLegend('alarm now')).toBe('ALARM')
  })

  it('says TEXT where the text has nothing to stamp, so that a key that does something never looks empty', () => {
    for (const text of ['!!', '   ', '日本', '../..']) expect(legendOf(typed(text)), text).toBe('TEXT')
  })

  it('is empty for a key that does nothing', () => {
    expect(legendOf(null)).toBe('')
  })

  it('NFR-09 stays short for the longest text', () => {
    expect(legendOf(typed('x'.repeat(MAX_BUTTON_TEXT)))).toBe('XXXXXX')
    expect(legendOf(typed('\u0301'.repeat(MAX_BUTTON_TEXT)))).toBe('TEXT')
  })
})

describe('CTRL-09 the name of what a programmable key does', () => {
  it('is that of the command, what is typed, or Nothing', () => {
    expect(DEFAULT_BUTTONS.map(nameOf)).toEqual(['New Channel', 'Find', 'Process Radar', 'Degauss', 'Full Screen'])
    expect(nameOf(typed('git status'))).toBe('Runs git status')
    expect(nameOf(typed('ssh ', false))).toBe('Types ssh')
    expect(nameOf(null)).toBe('Nothing')
  })
})
