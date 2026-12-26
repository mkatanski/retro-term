import { describe, expect, it } from 'vitest'
import { indexOf, rank, type Searchable } from './match'

interface Thing extends Searchable {
  readonly name: string
}

const thing = (name: string, others: readonly string[] = [], isLast = false): Thing => ({ name, index: indexOf([name], others), isLast })
const names = (things: readonly Thing[]): string[] => things.map(({ name }) => name)
const THINGS = [
  thing('Find'), thing('Find Next'), thing('Find Previous'), thing('Next Prompt'), thing('New Channel', ['channels']), thing('Next Channel', ['channels']),
  thing('Close Channel', ['channels']), thing('Drop Down From Anywhere', ['window']), thing('Next Effect Level'), thing('Sound', ['monitor']), thing('Volume', ['sound', 'loudness']),
  thing('Wrocław'), thing('Ice'), thing('Voice'),
]

describe('PAL-02 typing narrows the list', () => {
  it.each([
    ['initials', 'nc', ['New Channel', 'Next Channel']],
    ['initials of words that follow each other', 'df', ['Drop Down From Anywhere']],
    ['but not of words apart', 'dra', []],
    ['initials of words in the middle', 'dfa', ['Drop Down From Anywhere']],
    ['the beginnings of several words written as one', 'newch', ['New Channel']],
    ['case does not count', 'NEW chan', ['New Channel']],
    ['nor do accents', 'ice', ['Ice', 'Voice']],
    ['nor do accents of what is listed', 'wroclaw', ['Wrocław']],
    ['nor do accents of what is typed', 'Volumę', ['Volume']],
    ['parts of words in any order', 'chan new', ['New Channel']],
    ['a part inside of a word', 'vel', ['Next Effect Level']],
    ['the whole name comes before a longer one', 'find', ['Find', 'Find Next', 'Find Previous']],
    ['a name before other words', 'sound', ['Sound', 'Volume']],
    ['every part has to be there', 'find channel', []],
    ['signs are only gaps', 'find-next', ['Find Next']],
    ['nothing', 'xyz', []],
  ])('%s: %s', (_, text, expected) => { expect(names(rank(THINGS, text) ?? [])).toEqual(expected) })

  it('is no question while there is no letter in it', () => {
    for (const text of ['', '  ', '/', '...']) expect(rank(THINGS, text)).toBeNull()
  })

  it('has the same order for the same text, whatever else happens', () => {
    const once = names(rank(THINGS, 'n') ?? [])
    expect(names(rank(THINGS, 'n') ?? [])).toEqual(once)
    expect(once.slice(0, 4)).toEqual(['Next Prompt', 'New Channel', 'Next Channel', 'Next Effect Level'])
  })

  it('things that are only about others come last, however well they are named', () => {
    const things = [thing('Copy', ['shortcut'], true), thing('Copy Mode'), thing('Programs may copy'), thing('Copy')]
    expect(rank(things, 'copy')?.map((found) => things.indexOf(found))).toEqual([3, 1, 2, 0])
  })

  it('stays fast with a text that nearly fits everywhere', () => {
    const long = thing(Array.from({ length: 200 }, () => 'aaaaaaaaab').join(' '))
    const from = performance.now()
    expect(rank([long], `${'a'.repeat(200)}c`)).toEqual([])
    expect(performance.now() - from).toBeLessThan(200)
  })
})
