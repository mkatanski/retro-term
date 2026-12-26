import { describe, expect, it } from 'vitest'
import { FakeBitmap, itermPicture, kittyPicture, setUp, settle, type PictureSession } from './testing'

const ESC = '\x1b'
const ST = `${ESC}\\`
const command = (control: string): string => `${ESC}_G${control}${ST}`
const reply = (text: string): string => `${ESC}_G${text}${ST}`

/** Pictures of films are told apart by their light, 0 to 255. */
const frame = (light: number, control = '', width = 100, height = 60): string => kittyPicture(width, height, `a=f,i=1,q=1${control === '' ? '' : `,${control}`}`, light)
const lights = (test: PictureSession): number[] => test.see().map(({ source }) => (source instanceof FakeBitmap ? source.light : -1))
/** The light that is seen at each of these times, counted from now on. */
function watch(test: PictureSession, times: readonly number[]): number[] {
  const from = test.clock.time
  return times.map((time) => {
    test.clock.time = from + time
    return lights(test)[0] ?? -1
  })
}
const FIRST = kittyPicture(100, 60, 'a=T,i=1,q=1', 10)

describe('films of the kitty protocol (IMG-07)', () => {
  it('shows the first frame until the program lets the film run, and then each for its time', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${frame(30, 'z=200')}`)
    expect(watch(test, [0, 0.5, 1])).toEqual([10, 10, 10])
    expect(test.layer.nextChange()).toBe(Infinity)
    // The first frame has no time of its own until it gets one.
    await test.feed(command('a=a,i=1,r=1,z=100,s=3,v=1'))
    expect(watch(test, [0, 0.05, 0.11, 0.21, 0.39, 0.41, 0.51])).toEqual([10, 10, 20, 30, 30, 10, 20])
    expect(test.layer.nextChange()).toBeCloseTo(test.clock.time + 0.09)
    expect(test.sent).toEqual([])
  })

  it('stops at a frame, goes to one, and plays as often as it is told', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${frame(30, 'z=100')}${command('a=a,i=1,c=2')}`)
    expect(watch(test, [0, 1])).toEqual([20, 20])
    await test.feed(command('a=a,i=1,r=1,z=100,c=1,s=3,v=3'))
    expect(watch(test, [0, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 5])).toEqual([10, 20, 30, 10, 20, 30, 30, 30])
    expect(test.layer.nextChange()).toBe(Infinity)
    await test.feed(command('a=a,i=1,s=1'))
    expect(watch(test, [0, 1])).toEqual([30, 30])
  })

  it('waits for frames that are still on their way', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${command('a=a,i=1,r=1,z=100,s=2')}${frame(20, 'z=100')}`)
    expect(watch(test, [0, 0.15, 0.5])).toEqual([10, 20, 20])
    expect(test.layer.nextChange()).toBe(Infinity)
    await test.feed(frame(30, 'z=100'))
    expect(watch(test, [0, 0.05])).toEqual([30, 30])
  })

  it('lays a part over a colour, over another frame, or over the frame itself', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'x=10,y=20,Y=4278190335', 30, 10)}${frame(30, 'c=2,x=5,X=1', 30, 10)}${frame(40, 'r=1,x=1', 30, 10)}`)
    const layers = async (number: number): Promise<unknown> => {
      await test.feed(command(`a=a,i=1,c=${number}`))
      test.clock.time += 0.1
      const source = test.see()[0]?.source
      return source instanceof FakeBitmap ? source.layers.map(({ x, y, overwrites, bitmap }) => [x, y, overwrites, bitmap.width]) : null
    }
    expect(await layers(1)).toEqual([[0, 0, true, 100], [1, 0, false, 30]])
    expect(await layers(2)).toEqual([[10, 20, false, 30]])
    expect(await layers(3)).toEqual([[0, 0, true, 100], [5, 0, true, 30]])
    expect(test.sent).toEqual([])
  })

  it('copies a part of a frame to another one', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20)}${command('a=c,i=1,r=2,c=1,w=30,h=10,X=1,Y=2,x=3,y=4')}${command('a=c,i=1,r=2,c=1,C=1')}`)
    const source = test.see()[0]?.source
    expect(source instanceof FakeBitmap ? source.layers.slice(1) : null).toMatchObject([
      { from: { x: 1, y: 2, width: 30, height: 10 }, x: 3, y: 4, overwrites: false },
      { from: { x: 0, y: 0, width: 100, height: 60 }, x: 0, y: 0, overwrites: true },
    ])
    expect(test.sent).toEqual([reply('i=1;OK'), reply('i=1;OK')])
  })

  it.each([
    ['a=c,i=1,r=3,c=1', 'ENOENT'], ['a=c,i=1,r=1,c=3', 'ENOENT'], ['a=c,i=1,r=1,c=2,w=101', 'EINVAL'], ['a=c,i=1,r=1,c=2,w=50,x=51', 'EINVAL'], ['a=c,i=1,r=1,c=1', 'EINVAL'],
    ['a=c,i=9,r=1,c=2', 'ENOENT'], ['a=a,i=9,s=3', 'ENOENT'], ['a=f,i=9,f=24,s=1,v=1', 'ENOENT'], ['a=f,i=1,f=24,s=1,v=1,y=60', 'EINVAL'], ['a=f,i=1,f=24,s=1,v=1,x=100', 'EINVAL'],
    ['a=f,i=1,f=24,s=1,v=1,c=3', 'EINVAL'], ['a=f,i=1,f=24,s=2,v=1', 'ENODATA'],
  ])('refuses %s with %s', async (control, error) => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20)}${ESC}_G${control};AAAA${ST}`)
    expect(test.sent.map((text) => text.replace(/^.*;(\w+).*$/s, '$1'))).toEqual([error])
  })

  it('answers for a frame when its last chunk is there, under the number of its picture, too', async () => {
    const test = setUp()
    await test.feed(kittyPicture(20, 20, 'a=T,I=6,q=1'))
    await test.feed(`${ESC}_Ga=f,I=6,f=24,s=2,v=1,m=1;AAAA${ST}${ESC}_Ga=f,m=1;AA${ST}`)
    expect(test.sent).toEqual([])
    await test.feed(`${ESC}_Gm=0;AA${ST}${ESC}_Ga=f,I=6,f=24,s=1,v=1;AAAA${ST}${ESC}_Ga=a,I=6,s=3${ST}`)
    expect(test.sent.map((text) => text.replace(/i=\d+/, 'i=x'))).toEqual([reply('i=x,I=6;OK'), reply('i=x,I=6;OK')])
  })

  it('deletes single frames, and the picture with its last one when it is told so', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${frame(30, 'z=100')}${command('a=d,d=f,i=1,r=1')}`)
    expect(lights(test)).toEqual([20])
    await test.feed(command('a=d,d=F,i=1,r=2'))
    expect(lights(test)).toEqual([20])
    await test.feed(command('a=d,d=f,i=1'))
    expect(lights(test)).toEqual([20])
    await test.feed(`${command('a=d,d=F,i=1')}${command('a=p,i=1')}`)
    expect(lights(test)).toEqual([])
    expect(test.sent).toEqual([reply('i=1;ENOENT:no such image')])
  })

  it('shows the same moment of a film in all its places, and nothing new while a scan is on (IMG-04)', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${ESC}[5;20H${command('a=p,i=1,p=2,C=1,q=1')}${command('a=a,i=1,r=1,z=100,s=3')}`)
    test.see({ instantly: false })
    test.clock.time += 0.6
    const during = test.see({ instantly: false })
    expect(during.map(({ source, revealed }) => [source instanceof FakeBitmap && source.light, revealed < 1])).toEqual([[10, true], [10, true]])
    test.clock.time += 1
    test.see({ instantly: false })
    test.clock.time += 0.1
    expect(lights(test)).toEqual([20, 20])
  })

  it('NFR-03: neither runs nor asks for frames while nobody can see it, and then goes on where it was', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${frame(30, 'z=100')}${command('a=a,i=1,r=1,z=100,s=3')}`)
    expect(watch(test, [0, 0.12])).toEqual([10, 20])
    await test.feed('\r\n'.repeat(20))
    expect(test.see()).toEqual([])
    expect(test.layer.nextChange()).toBe(Infinity)
    test.clock.time += 60
    test.session.scrollLines(-100)
    expect(watch(test, [0, 0.05, 0.12])).toEqual([20, 20, 30])
  })

  it('stands still on its first frame for who has asked for less motion', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${command('a=a,i=1,r=1,z=100,s=3')}`)
    for (let look = 0; look < 3; look += 1) {
      test.clock.time += 0.15
      const [image] = test.see({ still: true })
      expect(image?.source instanceof FakeBitmap && image.source.light).toBe(10)
      expect(test.layer.nextChange()).toBe(Infinity)
    }
  })

  it('takes the film off the screen when its picture is sent anew', async () => {
    const test = setUp()
    await test.feed(`${FIRST}${frame(20, 'z=100')}${command('a=a,i=1,r=1,z=100,s=3')}${kittyPicture(20, 20, 'a=t,i=1,q=1', 50)}`)
    expect(lights(test)).toEqual([])
    await test.feed(command('a=p,i=1,q=1'))
    expect(watch(test, [0, 0.5])).toEqual([50, 50])
  })
})

describe('limits of films (IMG-08)', () => {
  it('drops the oldest pictures when frames need their memory, always whole ones', async () => {
    const bytes = 100 * 60 * 4 + 9_000
    const test = setUp({ maxBytes: 4.5 * bytes })
    await test.feed(`${itermPicture(100, 60)}\r\n${FIRST}${frame(20)}${frame(30)}`)
    expect(await test.spots()).toHaveLength(2)
    await test.feed(frame(40))
    expect(lights(test)).toEqual([10])
    expect(test.sent).toEqual([])
    // There is nothing older left.
    await test.feed(frame(50))
    expect(test.sent).toEqual([reply('i=1;ENOSPC:no room for another frame')])
    expect(lights(test)).toEqual([10])
    await test.feed(command('a=a,i=1,c=4'))
    expect(lights(test)).toEqual([40])
  })

  it('NFR-09: answers only when frames are made, so that nobody can order them without end', async () => {
    const test = setUp({ cols: 40 })
    await test.feed(kittyPicture(3000, 3000, 'a=T,i=1,q=1'))
    const passedOn: string[] = []
    test.layer.receive(command('a=c,i=1,r=1,c=1,w=1500,h=1500,x=1500,y=1500,q=1').repeat(3), (text) => { passedOn.push(text) })
    test.layer.receive('after', (text) => { passedOn.push(text) })
    expect(passedOn).toEqual([])
    for (let round = 0; round < 10; round += 1) await settle()
    expect(passedOn).toEqual(['', 'after'])
  })
})
