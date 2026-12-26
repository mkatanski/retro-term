import { describe, expect, it } from 'vitest'
import { screenText } from '../terminal/testing'
import { FakeBitmap, kittyPicture, setUp, type PictureSession } from './testing'

const ESC = '\x1b'
const ST = `${ESC}\\`
const command = (control: string): string => `${ESC}_G${control}${ST}`
const errors = ({ sent }: PictureSession): string[] => sent.map((text) => text.replace(/^.*;(\w+).*$/s, '$1'))

/** 1 is 10 x 3 cells, 2 is 2 x 1. */
const PICTURES = `${kittyPicture(100, 60, 'a=t,i=1,q=1')}${kittyPicture(20, 20, 'a=t,i=2,q=1')}`
const PARENT = `${ESC}[3;5H${command('a=p,i=1,p=1,q=1,C=1')}`

describe('pictures that are placed relative to others (IMG-09)', () => {
  it('lies so many cells from its parent, leaves the cursor and the text alone, and answers', async () => {
    const test = setUp()
    await test.feed(`${PICTURES}${PARENT}${ESC}[8;1Htext${command('a=p,i=2,p=1,P=1,Q=1,H=12,V=-2')}${command('a=p,i=2,p=2,P=1,H=-3,V=1,c=3,r=2')}`)
    expect(await test.spots()).toEqual([[4, 2, 10, 3], [16, 0, 2, 1], [1, 3, 3, 2]])
    expect(test.cursor()).toEqual([4, 7])
    test.session.sync()
    expect(screenText(test.session)[7]).toBe('text')
    expect(test.sent).toEqual([`${ESC}_Gi=2,p=1;OK${ST}`, `${ESC}_Gi=2,p=2;OK${ST}`])
  })

  it('goes where its parent goes: with the lines, to another place, and out of sight', async () => {
    const test = setUp()
    await test.feed(`${PICTURES}${PARENT}${command('a=p,i=2,p=1,P=1,Q=1,H=1,V=1,q=1')}${ESC}[10;1H\r\n`)
    expect(await test.spots()).toEqual([[4, 1, 10, 3], [5, 2, 2, 1]])
    await test.feed(`${ESC}[1;1H${command('a=p,i=1,p=1,q=1,C=1')}`)
    expect(await test.spots()).toEqual(expect.arrayContaining([[0, 0, 10, 3], [1, 1, 2, 1]]))
    await test.feed(`${ESC}[10;1H${'\r\n'.repeat(12)}`)
    expect(await test.spots()).toEqual([])
    test.session.scrollLines(-100)
    expect(await test.spots()).toHaveLength(2)
  })

  it('moves to another parent, and away from one that stays', async () => {
    const test = setUp()
    await test.feed(`${PICTURES}${PARENT}${ESC}[7;1H${command('a=p,i=1,p=2,q=1,C=1')}${command('a=p,i=2,p=1,P=1,Q=1,q=1')}${command('a=p,i=2,p=1,P=1,Q=2,V=1,q=1')}`)
    expect(await test.spots()).toEqual([[4, 2, 10, 3], [0, 6, 10, 3], [0, 7, 2, 1]])
    await test.feed(`${ESC}[1;21H${command('a=p,i=2,p=1,C=1,q=1')}`)
    expect(await test.spots()).toEqual([[4, 2, 10, 3], [0, 6, 10, 3], [20, 0, 2, 1]])
  })

  it('is gone with its parent, together with all that follow it, and its data where nothing else shows it', async () => {
    const chain = `${command('a=p,i=2,p=1,P=1,Q=1,q=1')}${kittyPicture(20, 20, 'a=T,i=3,p=1,P=2,Q=1,q=1')}`
    for (const [erase, left] of [[command('a=d,d=i,i=1,p=1'), 0], [`${ESC}[2J`, 0], [command('a=d,d=i,i=2'), 1]] as const) {
      const test = setUp()
      await test.feed(`${PICTURES}${PARENT}${chain}`)
      expect(await test.spots()).toHaveLength(3)
      await test.feed(erase)
      expect(await test.spots(), erase).toHaveLength(left)
      await test.feed(command('a=p,i=3'))
      expect(errors(test), erase).toEqual(['ENOENT'])
    }
  })

  it('stays while its parent has any row left, and goes when the text has written over all of them', async () => {
    const test = setUp()
    await test.feed(`${PICTURES}${ESC}[H${command('a=p,i=1,p=1,q=1,C=1')}${command('a=p,i=2,p=1,P=1,Q=1,H=20,q=1')}x\r\nx`)
    expect(await test.spots()).toEqual([[0, 2, 10, 1], [20, 0, 2, 1]])
    await test.feed('\r\nx')
    expect(await test.spots()).toEqual([])
  })

  it.each([
    ['an image that is not there', 'a=p,i=2,P=9', 'ENOPARENT'], ['a placement that is not there', 'a=p,i=2,P=1,Q=9', 'ENOPARENT'], ['no image of its own', 'a=p,i=9,P=1', 'ENOENT'],
    ['one that is a placeholder itself', 'a=p,i=2,P=1,U=1', 'EINVAL'], ['itself', 'a=p,i=1,p=1,P=1,Q=1', 'ECYCLE'],
  ])('refuses %s', async (_, control, error) => {
    const test = setUp()
    await test.feed(`${PICTURES}${PARENT}${command(control)}`)
    expect(errors(test)).toEqual([error])
    expect(await test.spots()).toHaveLength(1)
  })

  it('NFR-09: neither follows itself around a corner nor through more than eight others', async () => {
    const test = setUp()
    const links = Array.from({ length: 9 }, (_, index) => command(`a=p,i=2,p=${index + 2},P=${index === 0 ? 1 : 2},Q=${index + 1},q=1`)).join('')
    await test.feed(`${PICTURES}${PARENT}${links}`)
    expect(errors(test)).toEqual(['ETOODEEP'])
    test.sent.length = 0
    await test.feed(command('a=p,i=2,p=2,P=2,Q=5'))
    expect(errors(test)).toEqual(['ECYCLE'])
    expect(await test.spots()).toHaveLength(9)
  })

  it('NFR-09: the 257th picture takes the place of one that nothing follows', async () => {
    const test = setUp()
    await test.feed(`${PICTURES}${PARENT}${command('a=p,i=2,P=1,Q=1,q=1').repeat(300)}`)
    expect(await test.spots()).toHaveLength(256)
    expect((await test.spots())[0]).toEqual([4, 2, 10, 3])
  })

  it('frees a picture without a name that could not be placed', async () => {
    const bitmap = new FakeBitmap(20, 20)
    const test = setUp({ decode: () => Promise.resolve(bitmap) })
    await test.feed(kittyPicture(20, 20, 'a=T,P=7'))
    expect(bitmap.closed).toBe(true)
  })
})
