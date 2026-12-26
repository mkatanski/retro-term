/** `part` and `end` belong to the iTerm2 picture that `multipart` began. */
export type SequenceKind = 'file' | 'multipart' | 'part' | 'end' | 'kitty' | 'sixel'

/** Receives what one sequence carries. */
export interface PayloadReader {
  /** Characters the picture may still have; shared by all sequences of one picture. */
  readonly allowance: { left: number }
  /** Takes characters from `from` on; returns the index of the first one that cannot be part of the data, or `to`. */
  read(text: string, from: number, to: number): number
  /**
   * The sequence is complete. Returns what the terminal has to parse in its place. When that takes a while, everything
   * behind it waits, too.
   */
  end(): string | Promise<string>
  /** The sequence was cut off, damaged or too long. Returns what the terminal has to parse in its place. */
  drop(): string
}

export interface StreamScannerOptions {
  /** `header` is what stands between the introducer and the data. */
  readonly open: (kind: SequenceKind, header: string) => PayloadReader
  /** DECSDM (80) or the xterm mode that leaves the cursor right of a sixel picture (8452) was switched. */
  readonly setMode: (mode: 80 | 8452, on: boolean) => void
  /**
   * A program asks for a size: 14 the text area and 16 a cell in pixels, 18 the text area in cells. The terminal never
   * answers these and lets no handler do it, so they are taken out. Returns what it has to parse instead.
   */
  readonly answerSize: (what: number) => string
  /** The terminal is about to start over (RIS). */
  readonly reset: () => void
}

type Write = (text: string) => void

interface Introducer {
  readonly pattern: RegExp
  /** What a chunk may end with when the rest of the introducer is in the next one. */
  readonly unfinished: (end: string) => boolean
  readonly kind: (found: RegExpExecArray) => SequenceKind
}

interface Sequence {
  readonly kind: SequenceKind
  /** Not all of the header is here yet; null as soon as the data begins. */
  header: string | null
  /** Null while the header is read, and again once the sequence was given up but its data still flows. */
  reader: PayloadReader | null
  /** What may turn out to be text behind a sequence that was cut off: everything since the last line only data can be. */
  text: string | null
  /** Characters since the last line break. */
  column: number
}

const ESC = '\x1b'
const ESCAPE = 0x1b
const BEL = 0x07
const CAN = 0x18
const SUB = 0x1a
const DEL = 0x7f
const ST = 0x9c

const OSC = `(?:${ESC}\\]|\x9d)`
const APC = `(?:${ESC}_|\x9f)`
const DCS = `(?:${ESC}P|\x90)`

/** The one test ordinary output has to pass: anything here may be a picture, or its first characters. */
const INTERESTING = new RegExp(`${ESC}(?:[\\]P_c]|\\[(?:\\?8|1[468])|(?:\\[[?1]?)?$)|[\x90\x9d\x9f]`, 'g')

const FILE_KINDS: Readonly<Record<string, SequenceKind>> = {
  '1337;File=': 'file', '1337;MultipartFile=': 'multipart', '1337;FilePart=': 'part', '1337;FileEnd': 'end',
}
const FILE_COMMANDS = Object.keys(FILE_KINDS)
const OSC_START = new RegExp(`^${OSC}`)
const APC_START = new RegExp(`^${APC}$`)
const DCS_START = new RegExp(`^${DCS}[\\d;]{0,32}$`)

const INTRODUCERS: readonly Introducer[] = [
  {
    pattern: new RegExp(`${OSC}(${FILE_COMMANDS.join('|')})`, 'y'),
    unfinished: (end) => OSC_START.test(end) && FILE_COMMANDS.some((command) => command.startsWith(end.replace(OSC_START, ''))),
    kind: ([, command]) => FILE_KINDS[command ?? ''] ?? 'file',
  },
  { pattern: new RegExp(`${APC}G`, 'y'), unfinished: (end) => APC_START.test(end), kind: () => 'kitty' },
  { pattern: new RegExp(`${DCS}([\\d;]{0,32})q`, 'y'), unfinished: (end) => DCS_START.test(end), kind: () => 'sixel' },
]
/** No unfinished introducer is longer. */
const LONGEST_START = 40

const MODE = new RegExp(`${ESC}\\[\\?(80|8452)([hl])`, 'y')
const SIZE_QUERY = new RegExp(`${ESC}\\[(1[468])(?:;[\\d;]{0,8})?t`, 'y')
const COMMAND_START = new RegExp(`^${ESC}(?:\\[(?:\\?(?:80?|84|845|8452)?|1(?:[468](?:;[\\d;]{0,8})?)?)?)?$`)

/** Printable characters except the one that ends the header, which is the same for no two protocols. */
const HEADERS: Readonly<Partial<Record<SequenceKind, RegExp>>> = {
  file: /[\x21-\x39\x3b-\x7e]*/y, multipart: /[\x21-\x39\x3b-\x7e]*/y, kitty: /[\x21-\x3a\x3c-\x7e]*/y,
}
const HEADER_ENDS: Readonly<Partial<Record<SequenceKind, string>>> = { file: ':', multipart: ':', kitty: ';' }
/** iTerm2 headers carry a file name, which is long only when it is hostile. */
const MAX_HEADER = 8_192

const ANY_DATA = /[\x21-\x7e]*/y
/** A line of more base64 than this is data; encoders break it after 60, 64 or 76 characters, if at all. */
const MAX_LINE_OF_TEXT = 59
/** Lines of sixel data are shorter, but start with a command. */
const SIXEL_COMMAND = /[#!"$-]/
/** More than this many characters of text are not worth keeping: about two screens. */
const MAX_TEXT = 8_192

function matchLength(pattern: RegExp, text: string, at: number): number {
  pattern.lastIndex = at
  return pattern.exec(text)?.[0].length ?? 0
}

/** For the rest of a damaged picture. */
const skipping = (allowance: PayloadReader['allowance']): PayloadReader => ({
  allowance,
  read: (text, from, to) => Math.min(to, from + matchLength(ANY_DATA, text, from)),
  end: () => '',
  drop: () => '',
})

/**
 * Takes picture sequences out of the output of a program. Everything else passes untouched and in order.
 * It follows the terminal's own parser in the one rule that matters: an ESC, a C1 control, CAN or SUB ends any string
 * sequence, finished or not. So text can never be mistaken for a picture that the terminal would have shown.
 */
export class StreamScanner {
  private readonly options: StreamScannerOptions
  /** The end of the last chunk, when it may be the start of something. */
  private held = ''
  private sequence: Sequence | null = null
  private out = ''
  /** What the sequence that has just ended still has to find out. */
  private pause: Promise<string> | null = null
  /** The output stands still until that is known; what has arrived since is in the queue. */
  private isWaiting = false
  private isClosed = false
  private readonly queue: { readonly data: string; readonly write: Write }[] = []

  constructor(options: StreamScannerOptions) {
    this.options = options
  }

  /** Passes on what the terminal has to parse, once for each piece and in order: `data` itself where there is nothing to take out. */
  scan(data: string, write: Write): void {
    if (this.isWaiting) {
      this.queue.push({ data, write })
      return
    }
    if (this.sequence === null && this.held === '') {
      INTERESTING.lastIndex = 0
      if (!INTERESTING.test(data)) {
        write(data)
        return
      }
    }
    const text = this.held + data
    this.held = ''
    this.work(text, 0, write)
  }

  /** What still waits is not needed any more. */
  dispose(): void {
    this.isClosed = true
    this.queue.length = 0
  }

  private work(text: string, from: number, write: Write): void {
    let at = from
    while (at < text.length) {
      at = this.sequence === null ? this.search(text, at) : this.resume(text, at, this.sequence)
      const { pause } = this
      if (pause === null) continue
      this.pause = null
      this.isWaiting = true
      const next = at
      void pause.catch(() => '').then((result) => { this.goOn(result, text, next, write) })
      return
    }
    const { out } = this
    this.out = ''
    write(out)
  }

  private goOn(result: string, text: string, at: number, write: Write): void {
    if (this.isClosed) return
    this.isWaiting = false
    this.out += result
    this.work(text, at, write)
    // Whatever has to wait again goes back into the queue, in the same order.
    for (const waiting of this.queue.splice(0)) this.scan(waiting.data, waiting.write)
  }

  private search(text: string, from: number): number {
    INTERESTING.lastIndex = from
    const found = INTERESTING.exec(text)
    if (found === null) {
      this.out += text.slice(from)
      return text.length
    }
    this.out += text.slice(from, found.index)
    return this.begin(text, found.index)
  }

  private begin(text: string, at: number): number {
    for (const { pattern, kind } of INTRODUCERS) {
      pattern.lastIndex = at
      const match = pattern.exec(text)
      if (match === null) continue
      this.start(kind(match), match[1] ?? '')
      return at + match[0].length
    }
    MODE.lastIndex = at
    const mode = MODE.exec(text)
    if (mode !== null) {
      this.options.setMode(mode[1] === '80' ? 80 : 8452, mode[2] === 'h')
      this.out += mode[0]
      return at + mode[0].length
    }
    if (text.startsWith(`${ESC}c`, at)) {
      this.options.reset()
      this.out += text.slice(at, at + 2)
      return at + 2
    }
    SIZE_QUERY.lastIndex = at
    const query = SIZE_QUERY.exec(text)
    if (query !== null) {
      this.out += this.options.answerSize(Number(query[1]))
      return at + query[0].length
    }
    if (text.length - at <= LONGEST_START) {
      const end = text.slice(at)
      if (COMMAND_START.test(end) || INTRODUCERS.some(({ unfinished }) => unfinished(end))) {
        this.held = end
        return text.length
      }
    }
    this.out += text.charAt(at)
    return at + 1
  }

  private start(kind: SequenceKind, parameters: string): void {
    const hasHeader = HEADERS[kind] !== undefined
    this.sequence = {
      kind,
      header: hasHeader ? '' : null,
      reader: hasHeader ? null : this.options.open(kind, kind === 'sixel' ? parameters : ''),
      text: null,
      column: 0,
    }
  }

  private resume(text: string, at: number, sequence: Sequence): number {
    return sequence.header === null ? this.readData(text, at, sequence) : this.readHeader(text, at, sequence, sequence.header)
  }

  private readHeader(text: string, at: number, sequence: Sequence, before: string): number {
    const pattern = HEADERS[sequence.kind] ?? ANY_DATA
    const stop = at + matchLength(pattern, text, at)
    const header = before + text.slice(at, stop)
    if (header.length > MAX_HEADER) {
      sequence.header = null
      return stop
    }
    sequence.header = header
    if (stop === text.length) return stop
    if (text[stop] === HEADER_ENDS[sequence.kind]) {
      sequence.header = null
      sequence.reader = this.options.open(sequence.kind, header)
      return stop + 1
    }
    return this.stopAt(text, stop, sequence, () => { sequence.reader = this.options.open(sequence.kind, header) })
  }

  private readData(text: string, at: number, sequence: Sequence): number {
    const { reader } = sequence
    if (reader === null) {
      const stop = at + matchLength(ANY_DATA, text, at)
      return stop === text.length ? stop : this.stopAt(text, stop, sequence)
    }
    const stop = reader.read(text, at, Math.min(text.length, at + reader.allowance.left))
    reader.allowance.left -= stop - at
    if (sequence.text !== null) this.keepText(text, at, stop, sequence, sequence.text)
    if (stop === text.length) return stop
    const code = text.charCodeAt(stop)
    if (reader.allowance.left === 0 && code > 0x20 && code < DEL) {
      this.out += reader.drop()
      sequence.reader = null
      sequence.text = null
      return stop
    }
    return this.stopAt(text, stop, sequence)
  }

  private keepText(text: string, from: number, to: number, sequence: Sequence, before: string): void {
    const isData = sequence.column + to - from > MAX_LINE_OF_TEXT
      || (sequence.kind === 'sixel' && sequence.column === 0 && SIXEL_COMMAND.test(text.charAt(from)))
    sequence.column += to - from
    sequence.text = isData ? null : before + text.slice(from, to)
    if (isData || before.length <= 2 * MAX_TEXT) return
    const recent = before.slice(-MAX_TEXT)
    sequence.text = recent.slice(Math.max(0, recent.search(/[\r\n]/))) + text.slice(from, to)
  }

  /** The character at `at` is not part of the header or the data. Returns where to go on. */
  private stopAt(text: string, at: number, sequence: Sequence, open?: () => void): number {
    const code = text.charCodeAt(at)
    if (code === ESCAPE) {
      if (at + 1 === text.length) {
        this.held = text.slice(at)
        return text.length
      }
      if (text[at + 1] !== '\\') return this.giveUp(at)
      open?.()
      return this.finish(at + 2)
    }
    if (code === ST || (code === BEL && sequence.kind !== 'kitty' && sequence.kind !== 'sixel')) {
      open?.()
      return this.finish(at + 1)
    }
    const givenUp = sequence.reader === null
    if (code === CAN || code === SUB || code >= 0x80 || code === 0x20 || givenUp) return this.giveUp(at)
    if (code === 0x0d || code === 0x0a) {
      sequence.text = (sequence.text ?? '') + String.fromCharCode(code)
      sequence.column = 0
      return at + 1
    }
    // The terminal ignores other control characters inside a string.
    if (code < 0x20 || code === DEL) return at + 1
    // On a line that can only be data the picture is damaged, and what comes now is the rest of it.
    if (sequence.header !== null || sequence.text !== null || sequence.reader === null) return this.giveUp(at)
    this.out += sequence.reader.drop()
    sequence.reader = skipping(sequence.reader.allowance)
    return at
  }

  private finish(next: number): number {
    const result = this.sequence?.reader?.end() ?? ''
    if (typeof result === 'string') this.out += result
    else this.pause = result
    this.sequence = null
    return next
  }

  private giveUp(next: number): number {
    // A picture cut off by the end of its program: what came after the last line of data belongs to the next one.
    this.out += (this.sequence?.reader?.drop() ?? '') + (this.sequence?.text ?? '')
    this.sequence = null
    return next
  }
}
