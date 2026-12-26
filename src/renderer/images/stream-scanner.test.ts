import { describe, expect, it } from 'vitest'
import { StreamScanner, type PayloadReader, type SequenceKind } from './stream-scanner'

const ESC = '\x1b'
const ST = `${ESC}\\`
const BEL = '\x07'
const LETTERS = /[A-Za-z0-9+/=]*/y

interface Recorder {
  readonly scanner: StreamScanner
  readonly log: string[]
}

/** Puts `<kind header|payload>` where a sequence was, and `<!kind>` where one was given up. */
function recorder(allowance = 1_000): Recorder {
  const log: string[] = []
  const open = (kind: SequenceKind, header: string): PayloadReader => {
    let payload = ''
    return {
      allowance: { left: allowance },
      read(text, from, to) {
        LETTERS.lastIndex = from
        const end = Math.min(to, from + (LETTERS.exec(text)?.[0].length ?? 0))
        payload += text.slice(from, end)
        return end
      },
      end() {
        log.push(`${kind} ${header}|${payload}`)
        return `<${kind}>`
      },
      drop() {
        log.push(`dropped ${kind}`)
        return `<!${kind}>`
      },
    }
  }
  const scanner = new StreamScanner({
    open,
    setMode: (mode, on) => { log.push(`mode ${mode} ${on ? 'on' : 'off'}`) },
    answerSize: (what) => `<size ${what}>`,
    reset: () => { log.push('reset') },
  })
  return { scanner, log }
}

/** What goes on to the terminal, when nothing has to wait. */
function pass(scanner: StreamScanner, data: string): string {
  const out: string[] = []
  scanner.scan(data, (text) => { out.push(text) })
  expect(out).toHaveLength(1)
  return out[0] ?? ''
}

const scan = (data: string, allowance?: number): { out: string; log: string[] } => {
  const { scanner, log } = recorder(allowance)
  return { out: pass(scanner, data), log }
}

describe('StreamScanner', () => {
  it('returns ordinary output as it is, the very same string', () => {
    const { scanner } = recorder()
    for (const data of ['ls -l\r\n', `${ESC}[1;34mdir${ESC}[0m\r\n`, 'zażółć 🙂', '', `${ESC}[?25l${ESC}[2J${ESC}[H`]) {
      expect(pass(scanner, data)).toBe(data)
    }
  })

  it('IMG-01: takes every kind of picture sequence out of the stream', () => {
    const cases: [string, string][] = [
      [`${ESC}]1337;File=inline=1;size=3:QUJD${BEL}`, 'file inline=1;size=3|QUJD'],
      [`${ESC}]1337;File=inline=1:QUJD${ST}`, 'file inline=1|QUJD'],
      [`${ESC}]1337;MultipartFile=inline=1${BEL}`, 'multipart inline=1|'],
      [`${ESC}]1337;FilePart=QUJD${BEL}`, 'part |QUJD'],
      [`${ESC}]1337;FileEnd${BEL}`, 'end |'],
      [`${ESC}_Ga=T,f=100;QUJD${ST}`, 'kitty a=T,f=100|QUJD'],
      [`${ESC}_Ga=d${ST}`, 'kitty a=d|'],
      [`${ESC}P0;1;0qAAAA${ST}`, 'sixel 0;1;0|AAAA'],
      [`${ESC}PqAAAA${ST}`, 'sixel |AAAA'],
      [`\x9d1337;File=inline=1:QUJD\x9c`, 'file inline=1|QUJD'],
      [`\x9fGa=q;QUJD\x9c`, 'kitty a=q|QUJD'],
      [`\x90qAAAA\x9c`, 'sixel |AAAA'],
    ]
    for (const [sequence, expected] of cases) {
      const { out, log } = scan(`before${sequence}after`)
      expect(log).toEqual([expected])
      expect(out).toBe(`before<${expected.split(' ')[0]}>after`)
    }
  })

  it('leaves every other string sequence to the terminal, order included', () => {
    const others = [
      `${ESC}]0;title${BEL}`, `${ESC}]133;D;0${ST}`, `${ESC}]1337;CurrentDir=/tmp${BEL}`, `${ESC}]1337;ReportCellSize${ST}`,
      `${ESC}]1337;Files=1${BEL}`, `${ESC}]8;;http://x${ST}link${ESC}]8;;${ST}`, `${ESC}P$qm${ST}`, `${ESC}P+q544e${ST}`,
      `${ESC}P1;2|x${ST}`, `${ESC}_other${ST}`, `${ESC}_${ST}`, `\x9d0;title\x9c`, `${ESC}${ESC}[0m`, `${ESC}(B`, `${ESC}[?81h${ESC}[?800h`,
    ]
    for (const data of [...others, others.join('x')]) expect(scan(`a${data}b`)).toEqual({ out: `a${data}b`, log: [] })
  })

  it('follows the sixel modes and passes them on', () => {
    const data = `${ESC}[?80h1${ESC}[?80l2${ESC}[?8452h3${ESC}[?8452l`
    expect(scan(data)).toEqual({ out: data, log: ['mode 80 on', 'mode 80 off', 'mode 8452 on', 'mode 8452 off'] })
  })

  it('takes out questions for a size, which the terminal would leave without an answer', () => {
    expect(scan(`a${ESC}[14tb${ESC}[16t${ESC}[18tc${ESC}[14;2t`).out).toBe('a<size 14>b<size 16><size 18>c<size 14>')
    const others = `${ESC}[14;3H${ESC}[11t${ESC}[1t${ESC}[1m${ESC}[16X${ESC}[8;24;80t`
    expect(scan(others).out).toBe(others)
  })

  it('gives the same result wherever the chunks are cut', () => {
    const stream = [
      'text', `${ESC}]1337;File=name=eA==;inline=1:QUJ\r\nDRA==${BEL}`, `${ESC}[31mred${ESC}[0m`, `${ESC}_Ga=T,m=1;QUJD${ST}${ESC}_Gm=0;RA==${ST}`,
      `${ESC}]0;title${ST}`, `${ESC}P0;1;8qAAAA${ST}\r\n`, `${ESC}[?80h`, `${ESC}P$qm${ST}`, `${ESC}_Ga=T;QUJD${ESC}[0mcut off`, `${ESC}]1337;FilePart=QUJD\r\nnot base64 at all`,
      `\x9d1337;FileEnd\x9c`, `${ESC}[14;10H${ESC}[16t${ESC}[1m`, `${ESC}${ESC}${ESC}]1337;CurrentDir=/${BEL}`, `${ESC}_Ga=T;AA\x18aborted`, `${ESC}]1337;File=no end here`, `${ESC}`, 'x',
    ].join('')
    const whole = scan(stream)
    expect(whole.log).toEqual([
      'file name=eA==;inline=1|QUJDRA==', 'kitty a=T,m=1|QUJD', 'kitty m=0|RA==', 'sixel 0;1;8|AAAA', 'mode 80 on',
      'dropped kitty', 'dropped part', 'end |', 'dropped kitty',
    ])
    expect(whole.out).toBe([
      'text', '<file>', `${ESC}[31mred${ESC}[0m`, '<kitty><kitty>', `${ESC}]0;title${ST}`, '<sixel>\r\n', `${ESC}[?80h`, `${ESC}P$qm${ST}`,
      `<!kitty>${ESC}[0mcut off`, '<!part>\r\nnot base64 at all', '<end>', `${ESC}[14;10H<size 16>${ESC}[1m`, `${ESC}${ESC}${ESC}]1337;CurrentDir=/${BEL}`, '<!kitty>\x18aborted',
      ' end here', `${ESC}x`,
    ].join(''))
    for (let cut = 0; cut <= stream.length; cut += 1) {
      const { scanner, log } = recorder()
      expect(pass(scanner, stream.slice(0, cut)) + pass(scanner, stream.slice(cut)), `cut at ${cut}`).toBe(whole.out)
      expect(log).toEqual(whole.log)
    }
    for (const size of [1, 2, 3, 7]) {
      const { scanner, log } = recorder()
      let out = ''
      for (let at = 0; at < stream.length; at += size) out += pass(scanner, stream.slice(at, at + size))
      expect(out).toBe(whole.out)
      expect(log).toEqual(whole.log)
    }
  })

  it('IMG-05: a sequence that was cut off does not eat the text behind it', () => {
    const start = `${ESC}]1337;File=inline=1:`
    const cases: [string, string][] = [
      [`QUJD\r\n$ ls -l\r\ntotal 48`, '\r\n$ ls -l\r\ntotal 48'],
      [`QUJD\r\nhello world`, '\r\nhello world'],
      [`QUJD\r\nhello${ESC}[0m`, `\r\nhello${ESC}[0m`],
      [`QUJD zażółć`, ' zażółć'],
      [`QUJD${ESC}[31mred`, `${ESC}[31mred`],
      [`QUJD${ESC}]0;title${BEL}x`, `${ESC}]0;title${BEL}x`],
      [`QUJD\x18text`, '\x18text'],
      [`QUJD\x9b31mred`, '\x9b31mred'],
    ]
    for (const [data, rest] of cases) expect(scan(start + data)).toEqual({ out: `<!file>${rest}`, log: ['dropped file'] })
  })

  it('IMG-05: a wrong character in the middle of a picture does not put the rest of it on the screen', () => {
    const line = 'QUJD'.repeat(19)
    const start = `${ESC}]1337;File=inline=1:`
    const cases: [string, string][] = [
      [`${line}QU*D${line}${BEL}text`, 'text'],
      [`QU*D${line}${ST}text`, 'text'],
      [`${line}\r\n${line}*${line}\r\n${line}\r\nQUJD${BEL}text`, 'text'],
      [`${line}\r\n${line}*D\r\nQUJD\r\n$ ls -l`, '\r\nQUJD\r\n$ ls -l'],
      [`${line}*${line} text`, ' text'],
      [`${line}\r\n*Good* news`, '\r\n*Good* news'],
    ]
    for (const [data, rest] of cases) {
      const text = start + data
      for (let cut = start.length; cut <= text.length; cut += 1) {
        const { scanner, log } = recorder()
        expect(pass(scanner, text.slice(0, cut)) + pass(scanner, text.slice(cut)), `${data} cut at ${cut}`).toBe(`<!file>${rest}`)
        expect(log).toEqual(['dropped file'])
      }
    }
  })

  it('IMG-05: gives back all the lines of text behind it, even those that could be data', () => {
    const start = `${ESC}]1337;File=inline=1:`
    const cases: [string, string][] = [
      ['QUJD\r\nREADME\r\nsrc\r\n\r\ntotal 48', '\r\nREADME\r\nsrc\r\n\r\ntotal 48'],
      [`QUJD\r\n${'QUJD'.repeat(19)}\r\nQUJD\r\nREADME\r\n$ `, '\r\nQUJD\r\nREADME\r\n$ '],
      [`QUJD\nsrc\n\nbuild\n${ESC}[0m`, `\nsrc\n\nbuild\n${ESC}[0m`],
    ]
    for (const [data, rest] of cases) {
      const text = start + data
      for (let cut = 0; cut <= text.length; cut += 1) {
        const { scanner } = recorder()
        expect(pass(scanner, text.slice(0, cut)) + pass(scanner, text.slice(cut)), `cut at ${cut}`).toBe(`<!file>${rest}`)
      }
    }
  })

  it('IMG-05: does not keep more text than anybody would read', () => {
    const lines = 'word\r\n'.repeat(200_000)
    const { out } = scan(`${ESC}]1337;File=inline=1:${lines}$ `, 1e9)
    expect(out.endsWith('word\r\nword\r\n$ ')).toBe(true)
    expect(out.length).toBeLessThan(20_000)
  })

  it('IMG-05: a line break ends a header, which never has one', () => {
    expect(scan(`${ESC}]1337;File=name=eA\r\nREADME\r\n$ ls`).out).toBe('\r\nREADME\r\n$ ls')
    expect(scan(`${ESC}_Ga=T\nREADME\n$ ls`).out).toBe('\nREADME\n$ ls')
  })

  it('tells of a full reset and passes it on', () => {
    const { out, log } = scan(`a${ESC}cb${ESC}_Ga=T;QUJD${ESC}c`)
    expect(out).toBe(`a${ESC}cb<!kitty>${ESC}c`)
    expect(log).toEqual(['reset', 'dropped kitty', 'reset'])
    expect(scan(`\x90c${ESC}[c${ESC}(c`)).toEqual({ out: `\x90c${ESC}[c${ESC}(c`, log: [] })
  })

  it('IMG-05: a sequence that starts inside another one replaces it', () => {
    const { out, log } = scan(`${ESC}_Ga=T;QUJD${ESC}_Ga=q;AAAA${ST}!`)
    expect(log).toEqual(['dropped kitty', 'kitty a=q|AAAA'])
    expect(out).toBe('<!kitty><kitty>!')
  })

  it('IMG-05: a sequence without an end is given up after its limit and the text behind it comes through', () => {
    const start = `${ESC}]1337;File=inline=1:`
    expect(scan(`${start}${'A'.repeat(500)}\r\nhello`, 100)).toEqual({ out: '<!file>\r\nhello', log: ['dropped file'] })
    expect(scan(`${start}${'A'.repeat(500)}${BEL}hello`, 100)).toEqual({ out: '<!file>hello', log: ['dropped file'] })
    expect(scan(`${start}${'A'.repeat(500)}${ST}hello`, 100)).toEqual({ out: '<!file>hello', log: ['dropped file'] })
    expect(scan(`${start}${'A'.repeat(500)} hello`, 100)).toEqual({ out: '<!file> hello', log: ['dropped file'] })
    expect(scan(`${start}${'A'.repeat(100)}${BEL}hello`, 100).log).toEqual([`file inline=1|${'A'.repeat(100)}`])
  })

  it('IMG-05: a header without an end is given up, too', () => {
    const header = `${ESC}]1337;File=${'name=x;'.repeat(3_000)}`
    expect(scan(`${header}\r\nhello`)).toEqual({ out: '\r\nhello', log: [] })
    expect(scan(`${ESC}_G${'a=T,'.repeat(5_000)} hello`)).toEqual({ out: ' hello', log: [] })
    expect(scan(`${ESC}P${'1;'.repeat(100)}qAAAA`).log).toEqual([])
  })

  it('costs ordinary output next to nothing: 50 MB pass in a fraction of the time a parser takes (IMG-04)', () => {
    const line = `${ESC}[38;5;12mdrwxr-xr-x${ESC}[0m  5 user  staff   160 Dec 24 12:00 ${ESC}[1;34msome-directory${ESC}[0m\r\n`
    const chunk = Buffer.from(line.repeat(Math.ceil(65_536 / line.length))).toString()
    const { scanner } = recorder()
    let same = true
    const started = performance.now()
    for (let sent = 0; sent < 50_000_000; sent += chunk.length) same = pass(scanner, chunk) === chunk && same
    const elapsed = performance.now() - started
    expect(same).toBe(true)
    // About 20 ms on the machine this was written on; xterm needs well over a second for the same text.
    expect(elapsed).toBeLessThan(500)
  })
})

describe('sequences that have to be waited for (IMG-08, IMG-11)', () => {
  const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

  function waiting() {
    const [out, answers]: [string[], ((text: string) => void)[]] = [[], []]
    const scanner = new StreamScanner({
      open: () => ({
        allowance: { left: 1_000 },
        read: (text, from, to) => {
          LETTERS.lastIndex = from
          return Math.min(to, from + (LETTERS.exec(text)?.[0].length ?? 0))
        },
        end: () => new Promise((resolve) => { answers.push(resolve) }),
        drop: () => '',
      }),
      setMode: () => undefined, answerSize: () => '', reset: () => undefined,
    })
    return { scanner, out, answers, send: (data: string) => { scanner.scan(data, (text) => { out.push(text) }) } }
  }
  const picture = `${ESC}_Ga=T;AAAA${ST}`

  it('keeps everything behind them back, in order, and passes on one piece for each that came', async () => {
    const { out, answers, send } = waiting()
    for (const data of [`a${picture}b`, 'c', `d${picture}`, '', 'e']) send(data)
    expect(out).toEqual([])
    answers[0]?.('<1>')
    await settle()
    expect(out).toEqual(['a<1>b', 'c'])
    answers[1]?.('<2>')
    await settle()
    expect(out).toEqual(['a<1>b', 'c', 'd<2>', '', 'e'])
  })

  it('waits for several in one piece, one after the other', async () => {
    const { out, answers, send } = waiting()
    send(`${picture}${picture}x`)
    expect(answers).toHaveLength(1)
    answers[0]?.('<1>')
    await settle()
    answers[1]?.('<2>')
    await settle()
    expect(out).toEqual(['<1><2>x'])
  })

  it('passes on nothing more once it is closed', async () => {
    const { scanner, out, answers, send } = waiting()
    send(picture)
    send('a')
    scanner.dispose()
    answers[0]?.('<1>')
    await settle()
    expect(out).toEqual([])
  })
})
