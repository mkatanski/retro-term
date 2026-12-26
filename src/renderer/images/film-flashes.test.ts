import { describe, expect, it } from 'vitest'
import { createFlashGate } from '../effects/flash-gate'
import { PLACEHOLDER } from '../terminal'
import { numberMark } from './diacritics'
import { FakeBitmap, itermPicture, kittyPicture, settle, setUp, type PictureSession } from './testing'

const ESC = '\x1b'
const command = (control: string): string => `${ESC}_G${control}${ESC}\\`
const [BLACK, WHITE] = [0, 255]
const STEP = 1 / 60

/** A screen of 1000 x 600 px and pictures that fill it, with the budget that everything shares. */
function cinema(): PictureSession {
  const gate = createFlashGate()
  return setUp({ cols: 200, rows: 60, mayChange: (t, since) => (since === undefined ? gate.allowShow(t) : gate.goesOn(since, t)) })
}
const lightOf = (test: PictureSession): number => {
  const source = test.see()[0]?.source
  return source instanceof FakeBitmap ? source.light : -1
}
/** When the screen became light while somebody watched for so many seconds. */
async function rises(test: PictureSession, seconds: number, each: (frame: number) => Promise<void> = () => Promise.resolve()): Promise<number[]> {
  const times: number[] = []
  let before = lightOf(test)
  for (let frame = 0; frame < seconds / STEP; frame += 1) {
    test.clock.time += STEP
    await each(frame)
    const light = lightOf(test)
    if (light > before) times.push(test.clock.time)
    before = light
  }
  return times
}
const mostInASecond = (times: readonly number[]): number => Math.max(0, ...times.map((from) => times.filter((time) => time >= from && time < from + 1).length))

const strobe = (first = 'a=T,i=1,q=2', more = 'z=40'): string =>
  `${kittyPicture(2000, 1200, first, BLACK)}${kittyPicture(2000, 1200, `a=f,i=1,q=2,${more}`, WHITE)}${command('a=a,i=1,r=1,z=40,s=3')}`

describe('films never flash more than three times a second (NFR-08)', () => {
  it('holds back a film of black and white, and goes on with what the budget allows', async () => {
    const test = cinema()
    await test.feed(strobe())
    const times = await rises(test, 6)
    expect(times.length).toBeGreaterThan(5)
    expect(mostInASecond(times)).toBeLessThanOrEqual(3)
  })

  it('always gets to the last picture', async () => {
    const test = cinema()
    await test.feed(strobe())
    await rises(test, 1.3)
    for (const [frame, light] of [[2, WHITE], [1, BLACK], [2, WHITE], [1, BLACK], [2, WHITE]] as const) {
      await test.feed(command(`a=a,i=1,s=1,c=${frame}`))
      await rises(test, 2)
      expect(lightOf(test)).toBe(light)
      expect(test.layer.nextChange()).toBe(Infinity)
    }
  })

  it('counts films in other places and other channels of the budget together', async () => {
    const test = cinema()
    await test.feed(`${strobe('a=T,i=1,q=2,c=100,r=60')}${ESC}[1;101H${strobe('a=T,i=2,q=2,c=100,r=60').replaceAll('i=1', 'i=2')}`)
    const seen: boolean[][] = []
    const times: number[] = []
    for (let frame = 0; frame < 300; frame += 1) {
      test.clock.time += STEP
      const lights = test.see().map(({ source }) => source instanceof FakeBitmap && source.light === WHITE)
      if (lights.some((light, index) => light && seen.at(-1)?.[index] === false)) times.push(test.clock.time)
      seen.push(lights)
    }
    // Both at once are one flash. What follows within a moment belongs to it.
    const flashes = times.filter((time, index) => time - (times[index - 1] ?? 0) > 0.3)
    expect(flashes.length).toBeGreaterThan(3)
    expect(mostInASecond(flashes)).toBeLessThanOrEqual(3)
  })

  it('holds for pictures that are sent anew as fast as they can be: in the same place, and as placeholders', async () => {
    const block = Array.from({ length: 60 }, (_, row) => PLACEHOLDER + numberMark(row) + numberMark(0) + PLACEHOLDER.repeat(199)).join('\r\n')
    for (const [name, picture, before] of [
      ['iTerm2', (light: number) => itermPicture(2000, 1160, '', light), ''],
      ['kitty', (light: number) => kittyPicture(2000, 1200, 'a=T,i=1,p=1,q=2,C=1', light), ''],
      ['placeholders', (light: number) => kittyPicture(2000, 1200, 'a=T,U=1,i=42,c=200,r=60,q=2', light), `${ESC}[38;5;42m${block}`],
    ] as const) {
      const test = cinema()
      await test.feed(`${before}${ESC}[H${picture(BLACK)}`)
      expect(lightOf(test), name).toBe(BLACK)
      const times = await rises(test, 3, async (frame) => {
        if (frame % 3 === 0) await test.feed(`${ESC}[H${picture(frame % 2 === 0 ? WHITE : BLACK)}`)
      })
      expect(times.length, name).toBeGreaterThan(2)
      expect(mostInASecond(times), name).toBeLessThanOrEqual(3)
      await test.feed(`${ESC}[H${picture(WHITE)}`)
      await rises(test, 2)
      expect(lightOf(test), name).toBe(WHITE)
    }
  })

  it('holds when several pictures of one name come at once, and one of them always is on the screen', async () => {
    const block = Array.from({ length: 60 }, (_, row) => PLACEHOLDER + numberMark(row) + numberMark(0) + PLACEHOLDER.repeat(199)).join('\r\n')
    for (const [name, control, before] of [['kitty', 'a=T,i=1,q=2,C=1', ''], ['placeholders', 'a=T,U=1,i=42,c=200,r=60,q=2', `${ESC}[38;5;42m${block}`]] as const) {
      const test = cinema()
      const pictures = (light: number): string => `${ESC}[H${kittyPicture(2000, 1200, control, light)}`.repeat(3)
      await test.feed(`${before}${pictures(BLACK)}`)
      let missing = 0
      const times = await rises(test, 3, async (frame) => {
        if (frame % 3 !== 0) return
        // As it is before anything of it is decoded.
        test.layer.receive(pictures(frame % 2 === 0 ? WHITE : BLACK), (text) => { void test.session.write(text) })
        await new Promise<void>((resolve) => { void test.session.write('', resolve) })
        if (test.see().length === 0) missing += 1
        for (let round = 0; round < 6; round += 1) await settle()
      })
      expect(missing, name).toBe(0)
      expect(times.length, name).toBeGreaterThan(2)
      expect(mostInASecond(times), name).toBeLessThanOrEqual(3)
    }
  })

  it('leaves small pictures and quiet films alone', async () => {
    const small = cinema()
    await small.feed(strobe('a=T,i=1,q=2,c=10,r=3'))
    expect((await rises(small, 2)).length).toBeGreaterThan(15)
    const quiet = cinema()
    await quiet.feed(`${kittyPicture(2000, 1200, 'a=T,i=1,q=2', 100)}${kittyPicture(2000, 1200, 'a=f,i=1,q=2,z=40', 110)}${command('a=a,i=1,r=1,z=40,s=3')}`)
    expect((await rises(quiet, 2)).length).toBeGreaterThan(15)
  })
})
