/** Test helper: a tmux as far as a program in it can tell, by hand. The real one is in follow-in-tmux.test.ts, too. */
export class FakeTmux {
  /** What it was told to do, without its questions. */
  readonly orders: string[] = []
  isInstalled = true
  /** Since tmux 3.3. Older ones let everything through. */
  knowsPassthrough = true
  /** What `show -p` says, '' for nothing. */
  own = ''
  global: 'off' | 'on' | 'all' = 'off'
  /** The terminal that shows it, by its TERM; '' for none. */
  client = 'xterm-256color'
  isUtf8 = true
  isActive = true
  isAlternate = false
  /** Where the cursor is, from 0. `x` is the number of columns when the next letter goes into the next row. */
  cursor = { x: 0, y: 0 }
  /** What it says of the bytes that it has sent to its terminal, one after the other. */
  sent: number[] = []
  /** What `capture-pane` says of the pane. */
  text = ''
  /** So many orders come before it has read what the program has written last. */
  readsLate = 0
  /** It takes too long, so that whoever waits gives up. */
  isStuck = false
  /** What was left to it without waiting for an answer. */
  readonly left: string[] = []
  /** The tmux on the side of the player, if there is one, and whether that lets anything through. */
  around: 'none' | 'open' | 'closed' = 'none'
  /** Gets lost on the way, as while it draws anew. */
  loses: (text: string) => boolean = () => false
  readonly env: Readonly<Record<string, string>>
  readonly side: 'here' | 'there'

  /** `there`: only on the side of the player, where nobody can be asked. */
  constructor(side: 'here' | 'there' = 'here') {
    this.side = side
    if (side === 'there') this.around = 'open'
    this.env = side === 'here' ? { TERM: 'tmux-256color', TMUX: '/nowhere/default,1,0', TMUX_PANE: '%7' } : { TERM: 'tmux-256color' }
  }

  run(args: readonly string[]): string {
    if (!this.isInstalled) throw new Error('spawn tmux ENOENT')
    const [command, ...rest] = args
    if (rest[rest.indexOf('-t') + 1] !== '%7') throw new Error(`Not our pane: ${args.join(' ')}`)
    if (command === 'display-message') return `${this.#fill(rest.at(-1) ?? '')}\n`
    if (command === 'show-options') return this.#show(rest)
    // Only once it has read the mode that the program has set behind its last word.
    if (command === 'if-shell') {
      if (rest[0] !== '-F' || rest[3] !== '#{origin_flag}') throw new Error(`Unknown: ${args.join(' ')}`)
      if (this.readsLate > 0) {
        this.readsLate -= 1
        return ''
      }
      return (rest[4] ?? '').split(' ; ').map((order) => order === 'display-message -p done' ? 'done\n' : this.run(order.split(' '))).join('')
    }
    if (command === 'capture-pane') return this.text
    if (command !== 'set-option' || !rest.includes('allow-passthrough')) throw new Error(`Unknown: ${args.join(' ')}`)
    this.orders.push(args.join(' '))
    if (!this.knowsPassthrough) throw new Error('invalid option: allow-passthrough')
    this.own = rest.includes('-pu') ? '' : rest.at(-1) ?? ''
    return ''
  }

  /** What of all that is written gets as far as the terminal of the player. */
  pass(text: string): string {
    const isHere = this.side === 'here'
    if (isHere && !this.#isOpen) return ''
    const passed = (isHere ? unwrap(text) : [text]).filter((one) => !this.loses(one))
    if (this.around === 'none') return passed.join('')
    return this.around === 'open' ? passed.flatMap(unwrap).filter((one) => !this.loses(one)).join('') : ''
  }

  get #isOpen(): boolean {
    const counts = this.own === '' ? this.global : this.own
    return this.isActive && (!this.knowsPassthrough || counts === 'on' || counts === 'all')
  }

  #show(options: readonly string[]): string {
    if (!options.includes('-pqv') && !options.includes('-Apqv')) throw new Error(`Unknown: ${options.join(' ')}`)
    if (!this.knowsPassthrough) return ''
    const value = options.includes('-Apqv') && this.own === '' ? this.global : this.own
    return value === '' ? '' : `${value}\n`
  }

  #fill(format: string): string {
    const values: Readonly<Record<string, string>> = {
      client_termname: this.client, client_utf8: this.isUtf8 ? '1' : '0', pane_active: this.isActive ? '1' : '0', window_active: '1',
      session_attached: this.client === '' ? '0' : '1', alternate_on: this.isAlternate ? '1' : '0', pane_in_mode: '0', window_zoomed_flag: '0', cursor_x: `${this.cursor.x}`, cursor_y: `${this.cursor.y}`,
    }
    return format.replaceAll("'", '').replaceAll(/#\{(\w+)\}/g, (_, name: string) => name === 'client_written' ? String(this.sent.shift() ?? '') : values[name] ?? '')
  }
}

const [OPEN, ESC, CLOSE] = ['\x1bPtmux;', '\x1b', '\x1b\\']

/** What is wrapped for one tmux, as that would hand it on. */
export function unwrap(text: string): string[] {
  const found: string[] = []
  for (let start = text.indexOf(OPEN); start !== -1;) {
    let content = ''
    let at = start + OPEN.length
    while (at < text.length && !text.startsWith(CLOSE, at)) {
      const isDoubled = text.startsWith(ESC, at)
      content += text[isDoubled ? at + 1 : at] ?? ''
      at += isDoubled ? 2 : 1
    }
    found.push(content)
    start = text.indexOf(OPEN, at)
  }
  return found
}
