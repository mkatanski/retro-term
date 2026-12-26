import { describe, expect, it } from 'vitest'
import type { ScreenImage } from '../contracts/pictures'
import { PLACEHOLDER } from '../terminal'
import { numberMark } from './diacritics'
import { CELL, FakeBitmap, kittyPicture, setUp, type PictureSession } from './testing'

const ESC = '\x1b'
const ST = `${ESC}\\`
const command = (control: string): string => `${ESC}_G${control}${ST}`
/** A part of a picture with its row, its column and the highest byte of its number. */
const part = (...numbers: readonly number[]): string => PLACEHOLDER + numbers.map(numberMark).join('')
const id = (number: number): string => `${ESC}[38;2;${(number >> 16) & 0xff};${(number >> 8) & 0xff};${number & 0xff}m`
/** The rows of a picture below each other, as the examples of the protocol print them. */
const block = (rows: number, cols: number): string => Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_col, col) => part(row, col)).join('')).join('\r\n')

/** `[col, row, cols, rows]` on the screen and the part of the picture, in hundredths. */
const seen = async (test: PictureSession): Promise<number[][]> => (await test.pictures()).map(describeImage)
function describeImage({ x, y, width, height, part: share = { x: 0, y: 0, width: 1, height: 1 } }: ScreenImage): number[] {
  const round = (value: number): number => Math.round(value * 100) / 100
  return [x / CELL.width, y / CELL.height, width / CELL.width, height / CELL.height].map(round).concat([share.x, share.y, share.width, share.height].map((value) => Math.round(value * 100)))
}
const WHOLE = [0, 0, 100, 100]
/** 4 x 2 cells. */
const PICTURE = kittyPicture(40, 40, 'a=T,U=1,i=42,q=2')

describe('pictures that characters in the text stand for (IMG-10)', () => {
  it('shows nothing and leaves the cursor until the text asks for the picture', async () => {
    const test = setUp()
    await test.feed(kittyPicture(40, 40, 'a=T,U=1,i=42'))
    expect(await seen(test)).toEqual([])
    expect(test.cursor()).toEqual([0, 0])
    expect(test.sent).toEqual([`${ESC}_Gi=42;OK${ST}`])
    await test.feed(`${ESC}[3;5H${id(42)}${part(0, 0)}${part(0, 1)}${part(0, 2)}${part(0, 3)}${ESC}[4;5H${part(1, 0)}${part(1, 1)}${part(1, 2)}${part(1, 3)}`)
    expect(await seen(test)).toEqual([[4, 2, 4, 2, ...WHOLE]])
  })

  it('also finds one that is transmitted after the text, and one of the 256 colours', async () => {
    const test = setUp()
    await test.feed(`${ESC}[38;5;42m${block(2, 4)}`)
    expect(await seen(test)).toEqual([])
    await test.feed(PICTURE)
    expect(await seen(test)).toEqual([[0, 0, 4, 2, ...WHOLE]])
  })

  it('shows what the text shows: parts, in any order and as often as it likes', async () => {
    const test = setUp()
    await test.feed(`${PICTURE}${id(42)}${part(1, 2)}${part(1, 3)}x${part(0, 0)}${part(0, 0)}`)
    expect(await seen(test)).toEqual([[0, 0, 2, 1, 50, 50, 50, 50], [3, 0, 1, 1, 0, 0, 25, 50], [4, 0, 1, 1, 0, 0, 25, 50]])
  })

  it('follows from the cell on the left what a cell leaves out', async () => {
    const test = setUp()
    // Without any mark; with the row only; and a cell that begins anew because its colour is another one.
    await test.feed(`${PICTURE}${id(42)}${part(1)}${part()}${part(1)}${part()}\r\n${part()}${part()}${id(43)}${part()}`)
    expect(await seen(test)).toEqual([[0, 0, 4, 1, 0, 50, 100, 50], [0, 1, 2, 1, 0, 0, 50, 50]])
    await test.feed(`${ESC}[2J${ESC}[H${id(42)}${part(0, 2)}${part()}${part(1, 3)}${part(1)}`)
    // The last one would be the fifth column of four.
    expect(await seen(test)).toEqual([[0, 0, 2, 1, 50, 0, 50, 50], [2, 0, 1, 1, 75, 50, 25, 50]])
  })

  it('takes the highest byte of a number from the third mark, and lets it go on to the right', async () => {
    const test = setUp()
    const large = 42 + 2 * 0x1000000
    await test.feed(`${PICTURE}${kittyPicture(20, 20, `a=T,U=1,i=${large},q=2`, 200)}${id(42)}${part(0, 0, 2)}${part(0, 1)} ${part(0, 0)}`)
    const pictures = await test.pictures()
    expect(pictures.map(({ source, x }) => [source instanceof FakeBitmap && source.light, x / CELL.width])).toEqual([[0, 3], [200, 0]])
  })

  it('tells placements apart by the colour of the underline', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(40, 40, 'a=t,i=42,q=2')}${command('a=p,U=1,i=42,p=1,c=4,r=2,q=2')}${command('a=p,U=1,i=42,p=300,c=2,r=1,q=2')}`)
    await test.feed(`${id(42)}${ESC}[58;5;1m${part(0, 0)}${ESC}[58;2;0;1;44m${part(0, 0)}${ESC}[58;5;9m${part(0, 0)}${ESC}[59m${part(0, 0)}`)
    // The third is none, the fourth any of them: the newest.
    expect(await seen(test)).toEqual([[0, 0, 1, 1, 0, 0, 25, 50], [1, 0, 1, 1, 0, 0, 50, 100], [3, 0, 1, 1, 0, 0, 50, 100]])
  })

  it('fits the picture into its box and leaves the rest of the box as it is', async () => {
    const test = setUp()
    // 40 x 40 px into 8 x 2 cells: 4 cells wide, in the middle.
    await test.feed(`${kittyPicture(40, 40, 'a=T,U=1,i=42,c=8,r=2,q=2')}${id(42)}${block(2, 8)}`)
    expect(await seen(test)).toEqual([[2, 0, 4, 2, ...WHOLE]])
  })

  it('crops the picture before it is put there', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(40, 40, 'a=T,U=1,i=42,x=20,w=20,h=20,q=2')}${id(42)}${part(0, 0)}`)
    expect(await seen(test)).toEqual([[0, 0, 1, 1, 50, 0, 25, 50]])
  })

  it('goes with the text: scrolling, erasing, the other screen, a narrower window', async () => {
    const test = setUp()
    await test.feed(`${PICTURE}${id(42)}${block(2, 4)}${ESC}[m${'\r\n'.repeat(9)}`)
    expect(await seen(test)).toEqual([[0, 0, 4, 1, 0, 50, 100, 50]])
    test.session.scrollLines(-1)
    expect(await seen(test)).toEqual([[0, 0, 4, 2, ...WHOLE]])
    await test.feed(`${ESC}[?1049h`)
    expect(await seen(test)).toEqual([])
    await test.feed(`${ESC}[2;2H${id(42)}${part(0, 0)}`)
    expect(await seen(test)).toEqual([[1, 1, 1, 1, 0, 0, 25, 50]])
    await test.feed(`${ESC}[?1049l`)
    test.session.scrollLines(-1)
    expect(await seen(test)).toEqual([[0, 0, 4, 2, ...WHOLE]])
    test.session.scrollLines(100)
    await test.feed(`${ESC}[2J${ESC}[H${id(42)}${block(2, 4)}${ESC}[1;1H `)
    expect(await seen(test)).toEqual([[1, 0, 3, 1, 25, 0, 75, 50], [0, 1, 4, 1, 0, 50, 100, 50]])
  })

  it('only goes with the commands that name it, and with a full reset', async () => {
    for (const [erase, left] of [[`${ESC}[2J`, 0], [command('a=d'), 1], [command('a=d,d=C'), 1], [command('a=d,d=i,i=42'), 0], [`${ESC}c${id(42)}${block(2, 4)}`, 0]] as const) {
      const test = setUp()
      await test.feed(`${PICTURE}${id(42)}${block(2, 4)}${ESC}[H${erase}`)
      expect(await seen(test), erase).toHaveLength(left)
    }
  })

  it('shows films, and takes a picture sent anew under the same number without a gap', async () => {
    const test = setUp()
    await test.feed(`${PICTURE}${kittyPicture(40, 40, 'a=f,i=42,z=100,q=2', 50)}${command('a=a,i=42,r=1,z=100,s=3')}${id(42)}${block(2, 4)}`)
    const light = (): (number | false)[] => test.see().map(({ source }) => source instanceof FakeBitmap && source.light)
    expect(light()).toEqual([0])
    test.clock.time += 0.12
    expect(light()).toEqual([50])
    test.clock.time += 0.12
    await test.feed(kittyPicture(40, 40, 'a=T,U=1,i=42,q=2', 90))
    expect(light()).toEqual([90])
  })

  it('can be followed by another picture (IMG-09)', async () => {
    const test = setUp()
    await test.feed(`${PICTURE}${kittyPicture(20, 20, 'a=T,i=7,P=42,H=5,V=1,q=1')}`)
    expect(test.sent).toEqual([])
    expect(await seen(test)).toEqual([])
    await test.feed(`${ESC}[3;5H${id(42)}${part(0, 0)}`)
    expect(await seen(test)).toEqual([[4, 2, 1, 1, 0, 0, 25, 50], [9, 3, 2, 1, ...WHOLE]])
    await test.feed(command('a=d,d=i,i=42'))
    expect(await seen(test)).toEqual([])
  })

  it('keeps what follows it when it is placed anew under its name (IMG-09)', async () => {
    const test = setUp()
    const parent = command('a=p,U=1,i=42,p=5,c=4,r=2,q=2')
    await test.feed(`${kittyPicture(40, 40, 'a=t,i=42,q=2')}${kittyPicture(20, 20, 'a=t,i=7,q=2')}${parent}${command('a=p,i=7,P=42,Q=5,H=5,q=1')}`)
    await test.feed(`${ESC}[3;5H${id(42)}${part(0, 0)}`)
    expect(await seen(test)).toHaveLength(2)
    await test.feed(parent)
    expect(await seen(test)).toEqual([[4, 2, 1, 1, 0, 0, 25, 50], [9, 2, 2, 1, ...WHOLE]])
    await test.feed(command('a=p,i=7'))
    expect(test.sent).toEqual([`${ESC}_Gi=7;OK${ST}`])
  })

  it('draws the slow scan down the picture, not down the cells (IMG-04)', async () => {
    const test = setUp()
    await test.feed(`${PICTURE}${id(42)}${block(2, 4)}${ESC}[1;1H `)
    test.see({ instantly: false })
    test.clock.time += 0.45
    const [upper, lower] = test.see({ instantly: false })
    expect(upper?.revealed).toBeGreaterThan(0.1)
    expect(lower?.revealed).toBeLessThan(upper?.revealed ?? 0)
  })

  it('NFR-09: a screen full of odd parts costs little, and no more than 512 are drawn', async () => {
    const test = setUp({ cols: 200, rows: 60 })
    await test.feed(`${PICTURE}${id(42)}`)
    // Never two next to each other that belong together.
    const row = Array.from({ length: 200 }, (_, col) => part(col % 2, 0)).join('')
    await test.feed(Array.from({ length: 60 }, () => row).join('\r\n'))
    const from = performance.now()
    expect((await test.pictures()).length).toBeLessThanOrEqual(512)
    expect(performance.now() - from).toBeLessThan(200)
    const again = test.see()
    expect(test.see()).toBe(again)
  })

  it('NFR-09: keeps the newest 256 of them', async () => {
    const test = setUp()
    await test.feed(kittyPicture(40, 40, 'a=t,i=42,q=2') + Array.from({ length: 300 }, (_, index) => command(`a=p,U=1,i=42,p=${index + 1},q=2`)).join(''))
    await test.feed(`${id(42)}${ESC}[58;5;44m${part(0, 0)}${ESC}[58;5;45m${part(0, 0)}`)
    expect(await seen(test)).toEqual([[1, 0, 1, 1, 0, 0, 25, 50]])
  })
})
