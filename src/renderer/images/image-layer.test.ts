import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { screenText } from '../terminal/testing'
import {
  base64, FakeBitmap, itermPicture, kittyPicture, pngHeader, SCANNED, settle, setUp, sixelPicture, tiffFile, type PictureSession,
} from './testing'

const ESC = '\x1b'
const ST = `${ESC}\\`

const text = ({ session }: PictureSession): string[] => {
  session.sync()
  return screenText(session)
}

const rgba = (width: number, height: number, control = '', depth = 4): string =>
  `${ESC}_Gf=${depth * 8},s=${width},v=${height},${control};${base64(new Uint8Array(width * height * depth))}${ST}`

describe('pictures of the three protocols (IMG-01)', () => {
  it('shows an iTerm2 picture at its size and goes on right behind it', async () => {
    const test = setUp()
    await test.feed(`one\r\n${itermPicture(100, 60)}two\r\nthree`)
    expect(await test.spots()).toEqual([[0, 1, 10, 3]])
    expect(text(test).slice(0, 5)).toEqual(['one', '', '', '          two', 'three'])
  })

  it('shows an iTerm2 picture that comes in parts', async () => {
    const test = setUp()
    const data = base64(pngHeader(100, 60))
    await test.feed(`${ESC}]1337;MultipartFile=inline=1;width=20\x07`)
    for (let at = 0; at < data.length; at += 10) await test.feed(`${ESC}]1337;FilePart=${data.slice(at, at + 10)}\x07`)
    expect(await test.spots()).toEqual([])
    await test.feed(`${ESC}]1337;FileEnd\x07`)
    expect(await test.spots()).toEqual([[0, 0, 20, 6]])
  })

  it('shows the plain TIFF files chafa sends', async () => {
    const test = setUp()
    const pixels = Array.from({ length: 100 * 60 * 4 }, () => 255)
    const file = tiffFile({ pixels, change: [[256, 4, 1, 100], [257, 4, 1, 60]] })
    await test.feed(`${ESC}]1337;File=inline=1;width=20;height=5;preserveAspectRatio=0:${base64(file)}\x07`)
    expect(await test.spots()).toEqual([[0, 0, 20, 5]])
  })

  it('does not take downloads: without inline=1 nothing is shown and nothing is kept', async () => {
    const test = setUp()
    await test.feed(`a${ESC}]1337;File=name=eA==:${base64(pngHeader(100, 60))}\x07b`)
    expect(await test.spots()).toEqual([])
    expect(text(test)[0]).toBe('ab')
  })

  it('makes a picture fit when little of the line is left', async () => {
    const test = setUp()
    await test.feed(`\x1b[1;31H${itermPicture(200, 80)}`)
    expect(await test.spots()).toEqual([[30, 0, 10, 2]])
    expect(test.cursor()).toEqual([40, 1])
  })

  it('shows sixels where xterm does and leaves the cursor under their left edge', async () => {
    const test = setUp()
    await test.feed(`ab${sixelPicture(105, 50)}`)
    expect(await test.spots()).toEqual([[2, 0, 10.5, 2.5]])
    expect(test.cursor()).toEqual([2, 2])
  })

  it('keeps the room a sixel picture asks for, but draws only what is there', async () => {
    const test = setUp()
    await test.feed(`${ESC}Pq"1;1;105;100#0!30~-!40~${ST}`)
    expect(await test.spots()).toEqual([[0, 0, 4, 0.6]])
    expect(test.cursor()).toEqual([0, 4])
    expect(await test.pictures()).toMatchObject([{ source: { width: 40, height: 12 } }])
  })

  it('obeys the sixel modes: right of the picture, and display mode', async () => {
    const test = setUp()
    await test.feed(`${ESC}[?8452h${sixelPicture(105, 50)}`)
    expect(test.cursor()).toEqual([11, 2])
    await test.feed(`${ESC}[?80h${ESC}[6;8H${sixelPicture(200, 40)}`)
    expect(test.cursor()).toEqual([7, 5])
    expect(await test.spots()).toEqual([[0, 2, 10.5, 0.5], [0, 0, 20, 2]])
  })

  it('shows kitty pictures: a file, RGB, RGBA and compressed pixels', async () => {
    for (const picture of [
      kittyPicture(100, 60, 'a=T'), rgba(100, 60, 'a=T'), rgba(100, 60, 'a=T', 3),
      `${ESC}_Ga=T,f=24,s=100,v=60,o=z;${base64(deflateSync(new Uint8Array(100 * 60 * 3)))}${ST}`,
    ]) {
      const test = setUp()
      await test.feed(`${picture}x`)
      expect(await test.spots()).toEqual([[0, 0, 10, 3]])
      expect(text(test)[2]).toBe('          x')
      expect(test.sent).toEqual([])
    }
  })

  it('puts a kitty picture together from chunks', async () => {
    const test = setUp()
    const data = base64(pngHeader(100, 60))
    const chunks = [`${ESC}_Ga=T,f=100,i=9,m=1;${data.slice(0, 12)}${ST}`, `${ESC}_Gm=1;${data.slice(12, 24)}${ST}`, `${ESC}_Gm=0;${data.slice(24)}${ST}`]
    await test.feed(chunks.join(''))
    expect(await test.spots()).toEqual([[0, 0, 10, 3]])
    expect(test.sent).toEqual([`${ESC}_Gi=9;OK${ST}`])
  })

  it('transmits once and places often, scaled and cropped', async () => {
    const test = setUp()
    await test.feed(kittyPicture(100, 60, 'a=t,i=3'))
    expect(await test.spots()).toEqual([])
    await test.feed(`${ESC}_Ga=p,i=3,p=1,c=4,r=2,C=1${ST}${ESC}[1;11H${ESC}_Ga=p,i=3,p=2,x=20,y=20,w=50,h=40,C=1${ST}`)
    expect(await test.spots()).toEqual([[0, 0, 4, 2], [10, 0, 5, 2]])
    expect((await test.pictures())[1]?.part).toEqual({ x: 0.2, y: 20 / 60, width: 0.5, height: 40 / 60 })
    expect(test.sent).toEqual([`${ESC}_Gi=3;OK${ST}`, `${ESC}_Gi=3,p=1;OK${ST}`, `${ESC}_Gi=3,p=2;OK${ST}`])
  })

  it('moves a kitty placement that is put somewhere else', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(100, 60, 'a=T,i=3,p=7,C=1')}${ESC}[5;5H${ESC}_Ga=p,i=3,p=7,C=1${ST}`)
    expect(await test.spots()).toEqual([[4, 4, 10, 3]])
  })

  it('leaves the cursor alone with C=1 and doNotMoveCursor', async () => {
    const test = setUp()
    await test.feed(`${ESC}[2;3H${kittyPicture(100, 60, 'a=T,C=1')}`)
    expect(test.cursor()).toEqual([2, 1])
    await test.feed(`${ESC}[2;20H${itermPicture(100, 60, 'doNotMoveCursor=1')}`)
    expect(test.cursor()).toEqual([19, 1])
    expect(await test.spots()).toEqual([[2, 1, 10, 3], [19, 1, 10, 3]])
  })

  it('keeps the lines and the inversion of the text out of the picture, and puts them back behind it', async () => {
    const looks = CellFlag.Inverse | CellFlag.Underline | CellFlag.Strikethrough | CellFlag.Overline
    const pictures = {
      iterm: itermPicture(100, 60), sixel: sixelPicture(100, 60), kitty: kittyPicture(100, 60, 'a=T,C=1'), behind: kittyPicture(100, 60, 'a=T,z=-1'),
      atTheEdge: `${ESC}[1;40H${itermPicture(100, 60)}`,
    }
    for (const [name, picture] of Object.entries(pictures)) {
      for (const [sgr, flags] of [
        ['7', CellFlag.Inverse], ['4', CellFlag.Underline], ['9', CellFlag.Strikethrough], ['53', CellFlag.Overline], ['7;4;9;53', looks], ['8', 0], ['0', 0],
      ] as const) {
        const test = setUp()
        await test.feed(`${ESC}[${sgr}m${picture}${ESC}[8;1Hx`)
        expect(await test.spots(), name).toHaveLength(1)
        test.session.sync()
        const { grid } = test.session
        const seen = [...grid.flags].map((cell) => cell & looks)
        expect(seen.slice(0, 7 * grid.cols).filter((cell) => cell !== 0), `${name} ${sgr}`).toEqual([])
        expect(seen[7 * grid.cols], `${name} ${sgr}`).toBe(flags)
        expect(((grid.flags[7 * grid.cols] ?? 0) & CellFlag.Invisible) !== 0, `${name} ${sgr}`).toBe(sgr === '8')
      }
    }
  })

  it('draws pictures behind the text without erasing it', async () => {
    const test = setUp()
    await test.feed(`hello${ESC}[H${kittyPicture(100, 60, 'a=T,i=1,z=-1,C=1')}`)
    expect(text(test)[0]).toBe('hello')
    expect(await test.spots()).toEqual([[0, 0, 10, 3]])
    await test.feed(`${ESC}[2J`)
    expect(await test.spots()).toEqual([])
  })

  it('deletes kitty pictures by every selector', async () => {
    const three = `${kittyPicture(20, 20, 'a=T,i=1,p=1,C=1,q=2')}${ESC}[3;5H${kittyPicture(20, 20, 'a=T,i=2,p=1,z=5,C=1,q=2')}${ESC}[5;9H${kittyPicture(20, 20, 'a=T,I=8,C=1,q=2')}`
    const cases: [string, number][] = [
      ['a=d', 0], ['a=d,d=A', 0], ['a=d,d=i,i=1', 2], ['a=d,d=I,i=2,p=1', 2], ['a=d,d=i,i=1,p=9', 3], ['a=d,d=n,I=8', 2], ['a=d,d=c', 2],
      ['a=d,d=p,x=5,y=3', 2], ['a=d,d=p,x=1,y=3', 3], ['a=d,d=q,x=5,y=3,z=5', 2], ['a=d,d=q,x=5,y=3,z=4', 3], ['a=d,d=x,x=6', 2],
      ['a=d,d=y,y=1', 2], ['a=d,d=z,z=5', 2], ['a=d,d=r,x=1,y=2', 1], ['a=d,d=f,i=1', 3],
    ]
    for (const [command, left] of cases) {
      const test = setUp()
      await test.feed(`${three}${ESC}_G${command}${ST}`)
      expect(await test.spots(), command).toHaveLength(left)
    }
  })

  it('forgets a picture deleted with a capital letter, and only then', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(20, 20, 'a=T,i=1,q=1')}${ESC}_Ga=d,d=i,i=1${ST}${ESC}_Ga=p,i=1${ST}${ESC}_Ga=d,d=I,i=1${ST}${ESC}_Ga=p,i=1${ST}`)
    expect(test.sent).toEqual([`${ESC}_Gi=1;OK${ST}`, `${ESC}_Gi=1;ENOENT:no such image${ST}`])
  })

  it('works the way timg shows a film: two ids that take turns', async () => {
    const test = setUp()
    for (const id of [1, 2, 1, 2]) {
      await test.feed(`${ESC}[H${kittyPicture(100, 60, `a=T,i=${id},q=2`)}\n`)
      test.clock.time += 0.1
    }
    expect(await test.spots()).toEqual([[0, 0, 10, 3]])
  })

  it('works the way yazi shows a preview: between saved cursors, erased with blanks', async () => {
    const test = setUp()
    await test.feed(`left${ESC}7${ESC}[2;21H${itermPicture(200, 60, 'width=200px;height=60px;doNotMoveCursor=1')}${ESC}8right`)
    expect(await test.spots()).toEqual([[20, 1, 20, 3]])
    expect(text(test)[0]).toBe('leftright')
    await test.feed(`${ESC}7${[2, 3, 4].map((row) => `${ESC}[${row};21H${' '.repeat(20)}`).join('')}${ESC}8`)
    expect(await test.spots()).toEqual([])
  })
})

describe('questions programs ask first (IMG-01)', () => {
  it('says that sixels work and how large the cells are', async () => {
    const test = setUp()
    await test.feed(`${ESC}[c${ESC}[0c${ESC}[14t${ESC}[16t${ESC}[18t${ESC}]1337;ReportCellSize\x07`)
    expect(test.sent).toEqual([
      `${ESC}[?62;4;9;22c`, `${ESC}[?62;4;9;22c`, `${ESC}[4;200;400t`, `${ESC}[6;20;10t`, `${ESC}[8;10;40t`, `${ESC}]1337;ReportCellSize=10.00;5.00;2.0${ST}`,
    ])
  })

  it('leaves other reports to the terminal', async () => {
    const test = setUp()
    await test.feed(`${ESC}[>c${ESC}[5n${ESC}[6n${ESC}[11t`)
    expect(test.sent).toEqual([`${ESC}[>0;276;0c`, `${ESC}[0n`, `${ESC}[1;1R`])
  })

  it('tells what sixel pictures may be like', async () => {
    const test = setUp()
    await test.feed(`${ESC}[?1;1;0S${ESC}[?2;1;0S${ESC}[?2;4;0S${ESC}[?3;1;0S${ESC}[?1;9;0S`)
    expect(test.sent).toEqual([`${ESC}[?1;0;4096S`, `${ESC}[?2;0;400;200S`, `${ESC}[?2;0;4096;4096S`, `${ESC}[?3;1S`, `${ESC}[?1;2S`])
  })

  it('answers a kitty query before the question that follows it', async () => {
    const test = setUp()
    await test.feed(`${ESC}_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA${ST}${ESC}[c`)
    expect(test.sent).toEqual([`${ESC}_Gi=31;OK${ST}`, `${ESC}[?62;4;9;22c`])
    expect(await test.spots()).toEqual([])
  })

  it('answers with the number and the id it gave, and names what is wrong', async () => {
    const test = setUp()
    await test.feed(kittyPicture(10, 10, 'a=t,I=5'))
    expect(test.sent.join('').replace(/i=\d+/, 'i=id')).toBe(`${ESC}_Gi=id,I=5;OK${ST}`)
    test.sent.length = 0
    await test.feed([
      rgba(4, 4, 'a=t,i=1').replace(/;.*/, `;AAAA${ST}`), `${ESC}_Ga=t,i=1,f=24;AAAA${ST}`, `${ESC}_Ga=t,i=1,f=8,s=1,v=1;AAAA${ST}`,
      `${ESC}_Ga=t,i=1,f=100;AAAA${ST}`, `${ESC}_Ga=p,i=99${ST}`, `${ESC}_Ga=t,i=1,I=2,f=24,s=1,v=1;AAAA${ST}`, `${ESC}_Ga=p,U=1,P=1,i=1${ST}`, `${ESC}_Ga=x,i=1${ST}`,
    ].join(''))
    expect(test.sent.map((reply) => reply.replace(/:.*/, ''))).toEqual([
      `${ESC}_Gi=1;ENODATA`, `${ESC}_Gi=1;EINVAL`, `${ESC}_Gi=1;EINVAL`, `${ESC}_Gi=1;EBADPNG`, `${ESC}_Gi=99;ENOENT`, `${ESC}_Gi=1,I=2;EINVAL`, `${ESC}_Gi=1;EINVAL`, `${ESC}_Gi=1;EINVAL`,
    ])
  })

  it('keeps quiet when asked to', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(10, 10, 'a=t,i=1,q=1')}${kittyPicture(10, 10, 'a=t,i=1,q=2')}${ESC}_Ga=p,i=99,q=2${ST}${kittyPicture(10, 10, 'a=T')}`)
    expect(test.sent).toEqual([])
    await test.feed(`${ESC}_Ga=p,i=99,q=1${ST}`)
    expect(test.sent).toHaveLength(1)
  })

  it('IMG-11: refuses shared memory, and files where they are switched off', async () => {
    const test = setUp()
    for (const medium of ['f', 't', 's']) await test.feed(`${ESC}_Ga=T,i=4,f=100,t=${medium};${base64(new TextEncoder().encode('/etc/passwd'))}${ST}`)
    expect(test.sent.map((reply) => reply.slice(0, 12))).toEqual(Array.from({ length: 3 }, () => `${ESC}_Gi=4;EINVA`))
    expect(await test.spots()).toEqual([])
  })
})

describe('a picture belongs to its lines (IMG-02)', () => {
  it('scrolls with them and comes back from the scrollback', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(100, 60)}\r\n${'line\r\n'.repeat(8)}`)
    expect(await test.spots()).toEqual([[0, -2, 10, 3]])
    await test.feed('line\r\n'.repeat(20))
    expect(await test.spots()).toEqual([])
    test.session.scrollLines(-22)
    expect(await test.spots()).toEqual([[0, 0, 10, 3]])
  })

  it('is gone when its lines leave the scrollback', async () => {
    const test = setUp({ scrollback: 5 })
    await test.feed(`${itermPicture(100, 60)}\r\n${'line\r\n'.repeat(40)}`)
    test.session.scrollLines(-100)
    expect(await test.spots()).toEqual([])
  })

  it('TERM-16 stays with them in a history of another length, and goes with those that are dropped', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(100, 60)}\r\n${'line\r\n'.repeat(30)}`)
    test.session.setHistory(500)
    test.session.scrollLines(-100)
    expect(await test.spots()).toEqual([[0, 0, 10, 3]])
    // The first of its three rows is dropped.
    test.session.setHistory(23)
    expect(await test.spots()).toEqual([[0, 0, 10, 2]])
    await test.feed('line\r\n')
    test.session.setHistory(500)
    expect(await test.spots()).toEqual([[0, 0, 10, 1]])
    test.session.setHistory(20)
    expect(await test.spots()).toEqual([])
  })

  it('stays with a picture higher than the screen and its scrollback', async () => {
    const test = setUp({ rows: 5, scrollback: 3 })
    await test.feed(itermPicture(100, 400, 'height=20'))
    // 8 of its 20 rows are left.
    expect(await test.spots()).toEqual([[0, -3, 10, 8]])
  })

  it('is gone when it is erased, cleared or the terminal is reset', async () => {
    for (const erase of [`${ESC}[H${ESC}[J`, `${ESC}[2J`, `${ESC}c`, `${ESC}[H${`${ESC}[K\r\n`.repeat(4)}`, `${ESC}[H${ESC}[4M`]) {
      const test = setUp()
      await test.feed(`${itermPicture(100, 60)}\r\n${erase}`)
      expect(await test.spots()).toEqual([])
    }
  })

  it('starts over after a full reset: no picture has a name, no upload goes on, no mode is left', async () => {
    const test = setUp()
    await test.feed(`${kittyPicture(20, 20, 'a=t,i=1,q=1')}${ESC}[?80h${ESC}]1337;MultipartFile=inline=1\x07${ESC}_Ga=T,f=100,m=1;AAAA${ST}${ESC}c`)
    await test.feed(`${ESC}_Ga=p,i=1${ST}${ESC}[3;3H${sixelPicture(20, 20)}${ESC}]1337;FileEnd\x07`)
    expect(test.sent).toEqual([`${ESC}_Gi=1;ENOENT:no such image${ST}`])
    expect(await test.spots()).toEqual([[2, 2, 2, 1]])
  })

  it('keeps what follows a full reset in the same piece of output', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(100, 60)}${ESC}c${ESC}[?80h${ESC}[5;5H${kittyPicture(20, 20, 'a=T,i=1,q=2')}${sixelPicture(20, 20)}`)
    expect(await test.spots()).toEqual([[4, 4, 2, 1], [0, 0, 2, 1]])
  })

  it('loses the rows that are written over and keeps the rest', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(100, 100)}${ESC}[3;4Hx`)
    expect(await test.spots()).toEqual([[0, 0, 10, 2], [0, 3, 10, 2]])
    const [upper, lower] = await test.pictures()
    expect(upper?.part).toEqual({ x: 0, y: 0, width: 1, height: 0.4 })
    expect(lower?.part).toEqual({ x: 0, y: 0.6, width: 1, height: 0.4 })
    expect(upper?.source).toBe(lower?.source)
    await test.feed(`${ESC}[4;1Hx${ESC}[5;1H${ESC}[K`)
    expect(await test.spots()).toEqual([[0, 0, 10, 2]])
  })

  it('makes way for a new picture in the same place', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(100, 100)}${ESC}[H${itermPicture(10, 20)}${ESC}[4;1H${itermPicture(10, 20)}`)
    expect(await test.spots()).toEqual([[0, 1, 10, 2], [0, 4, 10, 1], [0, 0, 1, 1], [0, 3, 1, 1]])
  })

  it('stays where it is when a line of it is written over, though a small picture next to it looks the same in the text', async () => {
    const test = setUp({ rows: 30 })
    const picture = (row: number): string => `${ESC}[${row};1H${itermPicture(60, 60)}`
    await test.feed(`${picture(2)}${picture(6)}${picture(10)}`)
    expect(await test.spots()).toEqual([[0, 1, 6, 3], [0, 5, 6, 3], [0, 9, 6, 3]])
    await test.feed(`${ESC}[10;1Hx`)
    expect(await test.spots()).toEqual([[0, 1, 6, 3], [0, 5, 6, 3], [0, 10, 6, 2]])
    // Nothing is left of it, and it does not appear in the place of another one.
    await test.feed(`${ESC}[11;1Hx${ESC}[12;1Hx`)
    expect(await test.spots()).toEqual([[0, 1, 6, 3], [0, 5, 6, 3]])
  })

  it('moves with a scroll region, which has no markers', async () => {
    const test = setUp()
    await test.feed(`${ESC}[2;9r${ESC}[4;1H${itermPicture(100, 60)}${ESC}[2S`)
    expect(await test.spots()).toEqual([[0, 1, 10, 3]])
    await test.feed(`${ESC}[1S`)
    expect(await test.spots()).toEqual([[0, 1, 10, 2]])
    await test.feed(`${ESC}[5T`)
    expect(await test.spots()).toEqual([[0, 6, 10, 2]])
  })

  it('moves with a scroll region when it is small, too', async () => {
    const test = setUp({ rows: 12 })
    await test.feed(`${ESC}[2;11r${ESC}[7;1H${itermPicture(30, 40)}${ESC}[3S`)
    expect(await test.spots()).toEqual([[0, 3, 3, 2]])
  })

  it('tells pictures apart that scroll below each other', async () => {
    const test = setUp({ rows: 12 })
    await test.feed(`${ESC}[?1049h${ESC}[2;11r${ESC}[2;1H${itermPicture(110, 80)}\r\n${itermPicture(110, 80)}${ESC}[3S`)
    expect(await test.spots()).toEqual([[0, 1, 11, 1], [0, 2, 11, 4]])
  })

  it('never shows on the other screen', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(100, 60)}${ESC}[?1049h`)
    expect(await test.spots()).toEqual([])
    await test.feed(`${ESC}[H${itermPicture(50, 20)}`)
    expect(await test.spots()).toEqual([[0, 0, 5, 1]])
    await test.feed(`${ESC}[?1049l`)
    expect(await test.spots()).toEqual([[0, 0, 10, 3]])
    await test.feed(`${ESC}[?1049h`)
    expect(await test.spots()).toEqual([])
  })

  it('stays in its place when the window changes its size', async () => {
    const test = setUp()
    const long = 'word '.repeat(12)
    await test.feed(`${long}\r\n${itermPicture(300, 60)}\r\n${long}\r\n`)
    expect(await test.spots()).toEqual([[0, 2, 30, 3]])
    test.session.resize(20, 10)
    // The line above takes three rows now, one less in a wide window.
    expect(await test.spots()).toEqual([[0, 3 - test.session.engine.buffer.active.viewportY, 30, 3]])
    test.session.resize(60, 10)
    expect(await test.spots()).toEqual([[0, 1, 30, 3]])
  })
})

describe('synchronized output (TERM-07)', () => {
  const BEGIN = `${ESC}[?2026h`
  const END = `${ESC}[?2026l`

  it('shows the pictures of the last whole frame until the update ends', async () => {
    const test = setUp()
    const { see } = test
    const rows = (): number[] => see().map(({ y }) => y / 10)
    await test.feed(itermPicture(100, 60))
    expect(rows()).toEqual([0])
    // The picture before the update has moved since the last frame, together with the text.
    await test.feed(`\r\n${ESC}[H${ESC}M${BEGIN}${ESC}[2J${ESC}[6;1H${itermPicture(50, 20)}`)
    expect(rows()).toEqual([1])
    await test.feed(`${ESC}[8;1H${itermPicture(50, 20)}`)
    expect(rows()).toEqual([1])
    await test.feed(END)
    expect(rows()).toEqual([5, 7])
  })

  it('does not wait for an update that never ends, nor after a reset or a change of size', async () => {
    const test = setUp()
    const { see, clock } = test
    const count = (): number => see().length
    await test.feed(itermPicture(100, 60))
    expect(count()).toBe(1)
    await test.feed(`${BEGIN}${ESC}[2J`)
    clock.time += 0.9
    expect(count()).toBe(1)
    clock.time += 0.1
    expect(count()).toBe(0)
    for (const reset of [`${ESC}c`, `${ESC}[!p`]) {
      await test.feed(`${ESC}[H${itermPicture(100, 60)}`)
      expect(count()).toBe(1)
      await test.feed(`${BEGIN}${ESC}[2J${reset}`)
      expect(count()).toBe(0)
    }
    await test.feed(`${ESC}[H${itermPicture(100, 60)}`)
    expect(count()).toBe(1)
    await test.feed(`${BEGIN}${ESC}[2J`)
    test.session.resize(30, 10)
    expect(count()).toBe(0)
  })
})

describe('the slow scan (IMG-04)', () => {
  it('draws a picture from the top once it is decoded, and only once', async () => {
    const test = setUp()
    const { layer, clock, see } = test
    await test.feed(itermPicture(100, 60))
    const revealed = (): number | undefined => see(SCANNED)[0]?.revealed
    expect(revealed()).toBe(0)
    expect(layer.isAnimating(clock.time)).toBe(true)
    clock.time += 0.6
    expect(revealed()).toBeCloseTo(0.5)
    await test.feed('\r\n'.repeat(30))
    expect(see(SCANNED)).toEqual([])
    expect(layer.isAnimating(clock.time)).toBe(false)
    clock.time += 5
    test.session.scrollLines(-100)
    expect(revealed()).toBe(1)
    expect(layer.isAnimating(clock.time)).toBe(false)
  })

  it('shows it at once without motion', async () => {
    const { feed, layer, clock, see } = setUp()
    await feed(itermPicture(100, 60))
    expect(see()[0]?.revealed).toBe(1)
    expect(layer.isAnimating(clock.time)).toBe(false)
    expect(see(SCANNED)[0]?.revealed).toBe(1)
  })

  it('returns the same array while nothing changes', async () => {
    const { feed, clock, see } = setUp()
    expect(see()).toBe(see())
    await feed(itermPicture(100, 60))
    const images = see()
    clock.time += 1
    expect(see()).toBe(images)
    await feed('\r\ntext')
    clock.time += 1
    expect(see()).toBe(images)
  })

  it('does not hold up the text behind the picture', async () => {
    const test = setUp({ decode: () => new Promise(() => undefined) })
    await test.feed(`${itermPicture(100, 60)}\r\nafter`)
    expect(text(test)[3]).toBe('after')
    expect(await test.spots()).toEqual([])
  })

  it('says when a picture has been decoded', async () => {
    const test = setUp()
    const before = test.changes.count
    await test.feed(itermPicture(100, 60))
    expect(test.changes.count).toBeGreaterThan(before)
  })

  it('NFR-08: the next frame of a film neither starts the scan again nor leaves a gap', async () => {
    const jobs: ((bitmap: ImageBitmap) => void)[] = []
    const test = setUp({ decode: () => new Promise((resolve) => { jobs.push(resolve) }) })
    const { clock, see } = test
    const show = (): (readonly [number, number])[] => see(SCANNED).map(({ source, revealed }) => [source.width, revealed])
    const decoded = async (width: number): Promise<void> => {
      jobs.shift()?.(new FakeBitmap(width, 60))
      for (let round = 0; round < 3; round += 1) await settle()
    }
    for (const command of [`${ESC}[H`, `${ESC}[2J${ESC}[H`, `${ESC}_Ga=d,d=I,i=5${ST}${ESC}[H`]) {
      await test.feed(`${ESC}[H${ESC}[J${kittyPicture(101, 60, 'a=T,i=5,q=2')}`)
      await decoded(101)
      expect(show()).toEqual([[101, 0]])
      clock.time += 0.6
      expect(show()[0]?.[1]).toBeCloseTo(0.5)
      await test.feed(`${command}${kittyPicture(102, 60, 'a=T,i=5,q=2')}`)
      expect(show()[0]?.[0]).toBe(101)
      expect(show()[0]?.[1]).toBeCloseTo(0.5)
      await decoded(102)
      expect(show()[0]?.[0]).toBe(102)
      clock.time += 0.3
      expect(show()[0]?.[1]).toBeCloseTo(0.75)
      clock.time += 10
    }
  })

  it('draws a new picture from the top when the old one stood for a while', async () => {
    const { feed, clock, see } = setUp()
    await feed(itermPicture(100, 60))
    see(SCANNED)
    clock.time += 3
    await feed(`${ESC}[H${itermPicture(100, 60)}`)
    expect(see(SCANNED).map(({ revealed }) => revealed)).toEqual([0])
  })
})

describe('limits (IMG-05)', () => {
  it('shows nothing of a picture that is too large, broken or none at all', async () => {
    const test = setUp()
    await test.feed(`${itermPicture(5000, 10)}a${ESC}]1337;File=inline=1:AAAA\x07b${sixelPicture(5000, 5)}c${kittyPicture(10, 5000, 'a=T')}d`)
    expect(await test.spots()).toEqual([])
    expect(text(test)[0]).toBe('abcd')
  })

  it('leaves the room empty when a file turns out to be broken', async () => {
    const test = setUp({ decode: () => Promise.reject(new Error('broken')) })
    await test.feed(`${itermPicture(100, 60)}\r\nafter`)
    expect(await test.spots()).toEqual([])
    expect(text(test)[3]).toBe('after')
  })

  it('drops the oldest pictures when the memory runs out', async () => {
    const test = setUp({ maxBytes: 2.5 * (100 * 20 * 4 + 5_000) })
    for (let index = 0; index < 3; index += 1) await test.feed(`${itermPicture(100, 20)}\r\n`)
    expect(await test.spots()).toEqual([[0, 1, 10, 1], [0, 2, 10, 1]])
  })

  it('NFR-09: endless placements neither fill the memory nor keep it busy', async () => {
    const test = setUp()
    await test.feed(kittyPicture(100, 20, 'a=t,i=1,q=2'))
    const started = performance.now()
    await test.feed(`${ESC}_Ga=p,i=1,q=2,r=1000,c=1000${ST}`.repeat(100) + `${ESC}_Ga=p,i=1,q=2,C=1${ST}`.repeat(1000))
    expect((await test.pictures()).length).toBeLessThanOrEqual(256)
    expect(performance.now() - started).toBeLessThan(5_000)
  })

  it('NFR-09: a flood of placements gets no more room than the scrollback has, until time has passed', async () => {
    const { feed, spots, layer, clock } = setUp()
    await feed(kittyPicture(10, 20, 'a=t,i=1,q=2'))
    const place = '\x1b_Ga=p,i=1,q=2,c=512,r=512\x1b\\'
    const passedOn: string[] = []
    for (const data of [place.repeat(10_000), place]) layer.receive(data, (text) => { passedOn.push(text) })
    expect(passedOn[0]?.length).toBeLessThan(5e6)
    expect(passedOn[1]).toBe('')
    clock.time += 1
    await feed(`\x1b[2J\x1b[H${kittyPicture(10, 20, 'a=T,i=2,q=2')}`)
    expect(await spots()).toEqual([[0, 0, 1, 1]])
  })

  it('NFR-09: a program cannot set off what waits for its place in the output', async () => {
    const test = setUp()
    // The first thing to wait has always had the number 1.
    const forged = Array.from({ length: 50 }, (_, index) => `${ESC}]7717;${index}\x07`).join('')
    await test.feed(`${forged}ab\r\n${itermPicture(100, 60)}`)
    expect(await test.spots()).toEqual([[0, 1, 10, 3]])
  })

  it('frees a picture whose place the terminal never got to', async () => {
    const bitmap = new FakeBitmap(100, 60)
    const test = setUp({ decode: () => Promise.resolve(bitmap) })
    test.layer.receive(itermPicture(100, 60), () => undefined)
    await settle()
    expect(bitmap.closed).toBe(false)
    test.layer.dispose()
    expect(bitmap.closed).toBe(true)
  })

  it('leaves nothing behind when it is closed', async () => {
    const bitmaps: FakeBitmap[] = []
    const test = setUp({
      decode: () => {
        const bitmap = new FakeBitmap(100, 60)
        bitmaps.push(bitmap)
        return Promise.resolve(bitmap)
      },
    })
    await test.feed(`${itermPicture(100, 60)}${kittyPicture(100, 60, 'a=T,i=1')}${kittyPicture(100, 60, 'a=t,i=2')}${sixelPicture(100, 60)}`)
    expect(bitmaps).toHaveLength(4)
    test.layer.dispose()
    expect(bitmaps.every(({ closed }) => closed)).toBe(true)
  })
})
