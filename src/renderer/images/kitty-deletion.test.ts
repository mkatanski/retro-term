import { describe, expect, it } from 'vitest'
import { kittyPicture, setUp } from './testing'

const ESC = '\x1b'
const ST = `${ESC}\\`
const command = (control: string): string => `${ESC}_G${control}${ST}`
const PLACEHOLDER = '\u{10EEEE}'

/**
 * On the screen: 1 at column 1 and row 1, 2 at column 5 and row 3 with z=5, 3 at column 9 and row 5, where the cursor is,
 * and 4 as a placeholder at column 1 and row 7. 5 has no place at all.
 */
const SCENE = [
  kittyPicture(20, 20, 'a=T,i=1,p=1,C=1,q=1'), `${ESC}[3;5H`, kittyPicture(20, 20, 'a=T,i=2,p=1,z=5,C=1,q=1'),
  `${ESC}[7;1H${ESC}[38;5;4m${PLACEHOLDER}${ESC}[m`, kittyPicture(10, 20, 'a=T,i=4,U=1,q=1'), kittyPicture(20, 20, 'a=t,i=5,q=1'),
  `${ESC}[5;9H`, kittyPicture(20, 20, 'a=T,i=3,I=8,p=1,C=1,q=1').replace('i=3,I=8', 'I=8'),
].join('')

/** The letter of each picture that is on the screen, and of each that can still be placed. */
async function after(commands: string): Promise<{ seen: string; known: string }> {
  const test = setUp()
  await test.feed(`${SCENE}${commands}`)
  const seen = (await test.spots()).map(([, row = 0]) => ({ 0: '1', 2: '2', 4: '3', 6: '4' })[row] ?? '?').sort().join('')
  test.sent.length = 0
  await test.feed([1, 2, 4, 5].map((id) => command(`a=p,i=${id},p=77,C=1`)).join('') + command('a=p,I=8,p=77,C=1'))
  const known = ['1', '2', '4', '5', '3'].filter((_, index) => test.sent[index]?.includes(';OK')).sort().join('')
  return { seen, known }
}

describe('the delete commands of the kitty protocol (IMG-13)', () => {
  const ALL = { seen: '1234', known: '12345' }

  it('has a scene to delete from', async () => {
    expect(await after('')).toEqual(ALL)
  })

  // What goes from the screen with a small letter, and which data a capital letter frees as well.
  it.each([
    ['nothing: all on the screen', '', '123', '123'],
    ['a: all on the screen, not the placeholders', 'd=a', '123', '123'],
    ['i: one picture', 'd=i,i=1', '1', '1'],
    ['i: one picture with a placeholder', 'd=i,i=4', '4', '4'],
    ['i: one that is not on the screen', 'd=i,i=5', '', '5'],
    ['i: one placement', 'd=i,i=2,p=1', '2', '2'],
    ['i: a placement there is not', 'd=i,i=2,p=9', '', ''],
    ['i: a picture there is not', 'd=i,i=99', '', ''],
    ['n: the newest of a number', 'd=n,I=8', '3', '3'],
    ['n: one placement of it', 'd=n,I=8,p=9', '', ''],
    ['c: under the cursor', 'd=c', '3', '3'],
    ['p: at a cell', 'd=p,x=5,y=3', '2', '2'],
    ['p: at an empty cell', 'd=p,x=1,y=3', '', ''],
    ['q: at a cell with that z-index', 'd=q,x=5,y=3,z=5', '2', '2'],
    ['q: at a cell with another z-index', 'd=q,x=5,y=3,z=4', '', ''],
    ['r: a range of ids', 'd=r,x=2,y=5', '24', '245'],
    ['x: in a column', 'd=x,x=6', '2', '2'],
    ['y: in a row', 'd=y,y=1', '1', '1'],
    ['z: with a z-index', 'd=z,z=5', '2', '2'],
    ['a letter that means nothing', 'd=k', '', ''],
  ])('%s', async (_, target, erased, freed) => {
    const without = (from: string, gone: string): string => [...from].filter((letter) => !gone.includes(letter)).join('')
    expect(await after(command(`a=d,${target}`))).toEqual({ seen: without(ALL.seen, erased), known: ALL.known })
    const capital = target === '' ? 'd=A' : target.replace(/d=(.)/, (_all, letter: string) => `d=${letter.toUpperCase()}`)
    expect(await after(command(`a=d,${capital}`)), capital).toEqual({ seen: without(ALL.seen, erased), known: without(ALL.known, freed) })
  })

  it('keeps the data of a picture that has another place', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(20, 20, 'a=T,i=1,p=1,q=1')}${command('a=p,i=1,p=2,q=1')}${command('a=d,d=I,i=1,p=1')}`)
    expect(await test.spots()).toHaveLength(1)
    await test.feed(`${command('a=p,i=1,p=3')}${command('a=d,d=I,i=1')}${command('a=p,i=1')}`)
    expect(test.sent).toEqual([`${ESC}_Gi=1,p=3;OK${ST}`, `${ESC}_Gi=1;ENOENT:no such image${ST}`])
  })

  it('gives up a picture that is still being sent', async () => {
    const test = setUp()
    await test.feed(`${ESC}_Ga=T,i=1,f=24,s=2,v=1,m=1;AAAA${ST}${command('a=d')}${ESC}_Gm=0;AAAA${ST}`)
    expect(await test.spots()).toEqual([])
  })
})
