/**
 * Lets a program in Retro-Term work the monitor and draw on it. docs/api.md explains every call.
 * That these types fit the monitor is checked in src/main/api/sdk-types.test.ts.
 */

// Values

export type Phosphor = 'color' | 'ice' | 'green' | 'amber' | 'p7'
export type EffectLevel = 'off' | 'subtle' | 'full'

/** What a program can hold. The user's own settings stay as they are underneath. */
export interface MonitorValues {
  readonly phosphor: Phosphor
  /** 0..1, like all knobs and sliders. */
  readonly brightness: number
  readonly glow: number
  readonly interference: number
  /** Never more than the user allows. */
  readonly effects: EffectLevel
  readonly burnIn: number
  readonly glass: number
  /** One of 12.5, 18.75, 25, 31.25, 37.5, 43.75, 50. */
  readonly fontSize: number
  readonly hum: number
  readonly keyClicks: boolean
  readonly slowScan: boolean
  /** Pretended load of the machine, 0..1; null while nobody holds it. */
  readonly load: number | null
  /** Minutes: 0 (never), 1, 3, 5, 10 or 30. */
  readonly idleMinutes: number
}

/** Null gives a value back to the user. */
export type MonitorPatch = { readonly [Key in keyof MonitorValues]?: MonitorValues[Key] | null }

export interface MonitorState {
  readonly channel: number
  /** The channel of this program is on the tube. */
  readonly shown: boolean
  readonly cols: number
  readonly rows: number
  /** Of one cell, in CSS px. */
  readonly cell: { readonly width: number; readonly height: number }
  /** The idle screen is on. */
  readonly idle: boolean
  /** The user wants nothing to move by itself. */
  readonly reducedMotion: boolean
  readonly sound: boolean
  readonly values: MonitorValues
}

export type Effect = 'glitch' | 'flash' | 'roll' | 'degauss'
export type Sound = 'click' | 'relay' | 'bell' | 'chime' | 'thump' | 'ping'
export type Lamp = 'activity' | 'fault'
/** 0..1; null gives a lamp back. */
export type LampPatch = { readonly [Name in Lamp]?: number | null }

export type KeyNumber = 1 | 2 | 3 | 4 | 5
export interface KeyClaim {
  /** Up to 6 letters above the key. */
  readonly legend?: string
  /** Its lamp, 0..1. */
  readonly light?: number
}
/** Null gives a key back; those left out stay as they are. */
export type KeyPatch = { readonly [Number in KeyNumber]?: KeyClaim | null }

// Scenes

/** Columns and rows of the area, or units of the scene's `view`. */
export type Position = readonly [x: number, y: number]

/** Cells of the terminal. A negative column or row counts from the right or lower edge. */
export interface SceneArea {
  readonly col: number
  readonly row: number
  readonly cols: number
  readonly rows: number
}

interface ElementBase {
  /** Needed to change the element later. */
  readonly id?: string
  /** Seconds of one on and one off together, from 0.5 and rounded to half seconds; 0 for steady. */
  readonly blink?: number
}

interface Drawn extends ElementBase {
  /** 1 is the light of text, up to 2 is hotter. */
  readonly light?: number
  /** Of the line, 0.5..16. */
  readonly width?: number
  /** Degrees a second, clockwise, -360..360. */
  readonly spin?: number
}

interface Filled extends Drawn {
  /** Light inside, 0..2. */
  readonly fill?: number
}

export interface TextElement extends ElementBase {
  readonly type: 'text'
  readonly at: Position
  readonly text: string
  readonly align?: 'left' | 'center' | 'right'
  readonly tone?: 'dim' | 'normal' | 'bright' | 'inverse'
}

export interface LineElement extends Drawn {
  readonly type: 'line'
  readonly points: readonly Position[]
}

export interface PolygonElement extends Filled {
  readonly type: 'polygon'
  readonly points: readonly Position[]
}

export interface RectElement extends Filled {
  readonly type: 'rect'
  readonly at: Position
  readonly size: Position
}

export interface CircleElement extends Filled {
  readonly type: 'circle'
  readonly center: Position
  readonly radius: number
}

/** Degrees; 0 is straight up, clockwise. */
export interface ArcElement extends Drawn {
  readonly type: 'arc'
  readonly center: Position
  readonly radius: number
  /** Degrees, 0 is straight up. */
  readonly from: number
  /** Degrees. Clockwise when it is more than `from`, counter-clockwise when it is less; once around at most. */
  readonly to: number
}

export interface DotElement extends Drawn {
  readonly type: 'dot'
  readonly at: Position
}

export interface SonarRing {
  /** 0..1 of the radius. */
  readonly at: number
  readonly label?: string
}

export interface SonarEcho {
  /** An echo with the same id moves when the beam strikes it next. */
  readonly id: string
  /** Degrees; 0 is straight up, clockwise. */
  readonly bearing: number
  /** 0..1 of the radius. */
  readonly distance: number
  readonly size?: number
  readonly light?: number
  readonly label?: string
}

export interface SonarElement extends ElementBase {
  readonly type: 'sonar'
  readonly center: Position
  readonly radius: number
  /** Seconds of one turn, 1..60; 0 for no beam. */
  readonly sweep?: number
  readonly rings?: readonly SonarRing[]
  readonly scale?: boolean
  readonly echoes?: readonly SonarEcho[]
}

export interface ChartElement extends Drawn {
  readonly type: 'chart'
  readonly at: Position
  readonly size: Position
  readonly kind?: 'line' | 'bars' | 'area'
  /** Oldest first; the newest is at the right. */
  readonly values?: readonly number[]
  /** So many values fit side by side, 2..1024. */
  readonly capacity?: number
  readonly min?: number | null
  readonly max?: number | null
  /** Lines across and down; null for no frame either. */
  readonly grid?: Position | null
}

export interface GaugeElement extends Drawn {
  readonly type: 'gauge'
  readonly center: Position
  readonly radius: number
  readonly value: number
  readonly min?: number
  readonly max?: number
  readonly ticks?: number
  readonly label?: string
}

export type SceneElement =
  | TextElement | LineElement | PolygonElement | RectElement | CircleElement | ArcElement | DotElement
  | SonarElement | ChartElement | GaugeElement

export interface Scene {
  readonly id: string
  /** Over the text of the channel, or instead of the process radar when nobody is there. */
  readonly place?: 'terminal' | 'idle'
  /** Left out or null for the whole screen. */
  readonly area?: SceneArea | null
  /** Own units, fitted into the area with one scale for both axes. */
  readonly view?: Position | null
  /** Hides the text under it. */
  readonly opaque?: boolean
  readonly elements?: readonly SceneElement[]
}

export interface SceneUpdate {
  readonly id: string
  /** New elements, and others in place of those with the same id. Each needs an id. */
  readonly set?: readonly (SceneElement & { readonly id: string })[]
  /** New values for charts, by the id of the chart, oldest first. */
  readonly push?: Readonly<Record<string, readonly number[]>>
  readonly remove?: readonly string[]
}

// In tmux

/** Which part of the screen a program has. `markPart` and `followMonitor` make one and tell it. */
export interface ScreenPart {
  /** 16 hexadecimal digits by chance: 8 for the mark in the first cell of the part, and 8 for the one in its last. */
  readonly marks: string
  readonly cols: number
  readonly rows: number
}

// Calls and events

export interface Played {
  /** False when sound is off, effects are off, or it would have been one flash too many. */
  readonly played: boolean
}

/** The parameters and the result of each call. */
export interface Calls {
  'monitor.get': { params?: undefined; result: MonitorState }
  'monitor.set': { params: MonitorPatch; result: null }
  'effect.play': { params: { readonly name: Effect }; result: Played }
  'sound.play': { params: { readonly name: Sound }; result: Played }
  'lamps.set': { params: LampPatch; result: null }
  'keys.set': { params: KeyPatch; result: null }
  'osd.show': { params: { readonly label: string; readonly value?: number | string }; result: null }
  'scene.show': { params: Scene; result: null }
  'scene.update': { params: SceneUpdate; result: null }
  'scene.remove': { params: { readonly id?: string | null }; result: null }
  /** Since protocol 2. Scenes over the text count from this part and never leave it; while its marks cannot be found they are not shown. */
  'part.set': { params: ScreenPart; result: null }
  'idle.set': { params: { readonly on: boolean }; result: null }
  release: { params?: undefined; result: null }
}

export interface Events {
  key: { readonly key: number; readonly action: 'press' | 'release' }
  resize: { readonly cols: number; readonly rows: number }
  shown: { readonly shown: boolean }
  idle: { readonly idle: boolean }
  values: { readonly values: MonitorValues }
  /** The connection has ended; `expected` after `close()`. */
  close: { readonly expected: boolean }
}

/** For names that are newer than this file; those it knows have types of their own. */
type Newer<Name extends string, Known> = Name extends Known ? never : Name

type Params<Method extends keyof Calls> = undefined extends Calls[Method]['params'] ? [] : [params: Calls[Method]['params']]

export interface Monitor {
  /** The version of the protocol the monitor knows. */
  readonly protocol: number
  /** What is known of the monitor; events keep it up to date, `get()` asks for all of it. */
  readonly state: MonitorState
  readonly isOpen: boolean

  get(): Promise<MonitorState>
  /** Holds values; null gives one back. */
  set(values: MonitorPatch): Promise<null>
  effect(name: Effect): Promise<Played>
  sound(name: Sound): Promise<Played>
  lamps(lamps: LampPatch): Promise<null>
  /** Claims keys on the chassis; presses come as the event `key`. */
  keys(keys: KeyPatch): Promise<null>
  /** Writes on the glass. A number, 0..100, is drawn as a bar. */
  osd(label: string, value?: number | string): Promise<null>
  /** Shows a scene, in place of the one with the same id. */
  show(scene: Scene): Promise<null>
  update(update: SceneUpdate): Promise<null>
  /** Without an id all scenes of this program. */
  remove(id?: string): Promise<null>
  /** Shows the idle screen now, or goes back to the terminal. */
  idle(on: boolean): Promise<null>
  /** Gives everything back. */
  release(): Promise<null>

  call<Method extends keyof Calls>(method: Method, ...params: Params<Method>): Promise<Calls[Method]['result']>
  call<Method extends string>(method: Newer<Method, keyof Calls>, params?: object): Promise<unknown>
  /**
   * Without an answer: nobody hears whether it worked, and nothing is thrown when the monitor has gone. It is the one for what
   * is said often: in tmux a call with an answer waits for it as long as another pane is active, and beyond 10,000 of them the
   * oldest reject with `CLOSED`.
   */
  tell<Method extends keyof Calls>(method: Method, ...params: Params<Method>): void
  tell<Method extends string>(method: Newer<Method, keyof Calls>, params?: object): void

  /** Returns a function that ends it. */
  on<Event extends keyof Events>(event: Event, listener: (params: Events[Event]) => void): () => void
  on<Event extends string>(event: Newer<Event, keyof Events>, listener: (params: unknown) => void): () => void

  /** Leaves once everything that was asked for is answered. Unless `keep` was set, all this program held is given back. */
  close(): Promise<void>
}

export interface ConnectOptions {
  /** Who is there, up to 32 characters. */
  readonly name?: string
  /** What is set stays until the shell ends, not only while this program is connected. */
  readonly keep?: boolean
  /** Where RETRO_TERM_SOCKET and RETRO_TERM_TOKEN are; process.env if left out. */
  readonly env?: Readonly<Record<string, string | undefined>>
}

export declare function connect(options?: ConnectOptions): Promise<Monitor>

// Wherever the monitor is

/** With the types of Node its keyboard, `process.stdin`; without them what is needed of it. */
type Keyboard = typeof globalThis extends { process: { stdin: infer Stream extends object } } ? Stream : PlainInput

interface PlainInput {
  /** Bytes, or text when an encoding is set. */
  on<Keys extends Uint8Array | string = Uint8Array>(event: 'data', listener: (keys: Keys) => void): this
  on(event: 'end' | 'close', listener: () => void): this
  on(event: 'error', listener: (error: Error) => void): this
  setEncoding(encoding: string): this
  pause(): this
  resume(): this
}

/** What the player types: a `Readable` of Node. */
export type PlayerInput = Pick<Keyboard, Extract<keyof Keyboard,
  | 'on' | 'once' | 'off' | 'addListener' | 'removeListener' | 'removeAllListeners' | 'prependListener' | 'prependOnceListener' | 'emit'
  | 'listenerCount' | 'listeners' | 'rawListeners' | 'eventNames' | 'setMaxListeners' | 'getMaxListeners'
  | 'read' | 'setEncoding' | 'pause' | 'resume' | 'isPaused' | 'pipe' | 'unpipe' | 'unshift' | 'wrap' | 'readable' | 'readableEncoding' | symbol>>

/** Where the player types; `process.stdin` is one. */
export interface KeyboardStream {
  readonly isTTY?: boolean
  /** Nothing is asked before this is true, since the answers come as if they had been typed: call `setRawMode(true)`. */
  readonly isRaw?: boolean
  on(event: string, listener: (...values: unknown[]) => void): unknown
  off(event: string, listener: (...values: unknown[]) => void): unknown
  pause(): unknown
}

/** Where the program draws; `process.stdout` is one. */
export interface ScreenStream {
  readonly isTTY?: boolean
  /** In tmux the size has to be known, and `resize` to be told, as `process.stdout` does it. */
  readonly columns?: number
  readonly rows?: number
  write(text: string): unknown
  prependListener?(event: string, listener: (...values: unknown[]) => void): unknown
  off?(event: string, listener: (...values: unknown[]) => void): unknown
}

export interface FollowOptions {
  /** Who is there, up to 32 characters. The player is not shown it: the question names the server. */
  readonly name?: string
  /**
   * Where the variables of Retro-Term and of tmux are, and TERM; process.env if left out. A server that has one stream for each
   * player gives what it knows of the terminal of that player. For any `stdout` but `process.stdout` only TERM is read, since
   * players may have sent the rest themselves; without it nothing is known of their terminal.
   */
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly stdin?: KeyboardStream
  readonly stdout?: ScreenStream
}

export interface Following {
  /** Read the keyboard here and nowhere else: what the monitor answers comes the same way, and is taken out. */
  readonly input: PlayerInput
  /** Leaves the monitor, gives everything back and asks for no other. `input` goes on. */
  close(): Promise<void>
}

/**
 * Finds the monitor wherever it is: in a channel of Retro-Term at once, and on another machine by asking through the
 * terminal, where the player has to say yes. Everywhere else nothing happens.
 *
 * `listener` gets a monitor each time there is one, and undefined when it has gone, because the line was dead for a while
 * or the player has taken it back. A new one holds nothing, so show everything again. After `monitor.close()` no other is
 * looked for, and nothing is said.
 *
 * In tmux the first and the last cell of the pane belong to the monitor while there is one: marks stand there, by which it
 * finds the place of the program. They are put back behind whatever the program writes to `stdout`, and in the end these two
 * cells are blank. Until the player has said yes nothing is written there. While the program goes on, `allow-passthrough`
 * of tmux is on for its pane. Better draw on the alternate screen there: on the main one tmux takes a row with a mark for a
 * full one, and wraps it when the pane gets narrower.
 */
export declare function followMonitor(options: FollowOptions, listener: (monitor: Monitor | undefined) => void): Following

export interface PartOptions {
  /** Where the variables of tmux are, and TERM; process.env if left out. For any `stdout` but `process.stdout` only TERM is read, as with `followMonitor`. */
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly stdout?: ScreenStream
}

/**
 * For programs that use `connect`: in tmux it tells the monitor which part of the screen this program has, so that scenes
 * lie there, and marks the first and the last cell of it, as `followMonitor` does by itself. Outside of tmux it does nothing.
 *
 * Gives a function that takes the marks away, at any time and as often as one likes. The end of the program and of the
 * connection do so as well. Null when the monitor is too old to know of parts (`protocol` 1): then scenes would lie
 * anywhere on the screen, so better do without them.
 */
export declare function markPart(monitor: Monitor, options?: PartOptions): (() => void) | null

/** Whether this program was started in a channel of Retro-Term. */
export declare function isRetroTerm(env?: Readonly<Record<string, string | undefined>>): boolean

export declare class RetroTermError extends Error {
  /** The code of the monitor (docs/api.md), or what kept the call from getting there. */
  readonly code: number | 'OUTSIDE' | 'UNREACHABLE' | 'CLOSED' | 'TOO_LONG'
  constructor(message: string, code: RetroTermError['code'])
}

export declare const PROTOCOL: number
export declare const MAX_MESSAGE: number
