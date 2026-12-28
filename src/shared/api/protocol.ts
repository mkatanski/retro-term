import type { EffectLevel, PhosphorId } from '../settings'
import type { ScreenPart } from './marks'
import type { Scene, SceneUpdate } from './scene'

/** 2: `part.set`. */
export const API_PROTOCOL = 2

/** Every shell gets both. The token says which channel a program belongs to. */
export const API_SOCKET_VARIABLE = 'RETRO_TERM_SOCKET'
export const API_TOKEN_VARIABLE = 'RETRO_TERM_TOKEN'

/** JSON-RPC 2.0, and ours from -32000 on. */
export const API_ERRORS = {
  parse: -32700,
  request: -32600,
  method: -32601,
  params: -32602,
  /** It makes no sense now, or the monitor cannot. */
  refused: -32000,
  /** The first call must be hello. */
  greeting: -32001,
  token: -32002,
  tooFast: -32003,
} as const
export type ApiErrorName = keyof typeof API_ERRORS

/** What a program can hold on the monitor. The user's own settings stay as they are underneath. */
export interface MonitorValues {
  readonly phosphor: PhosphorId
  /** Those of the knobs and sliders are 0..1. */
  readonly brightness: number
  readonly glow: number
  readonly interference: number
  /** Never more than the user allows. */
  readonly effects: EffectLevel
  readonly burnIn: number
  readonly glass: number
  /** One of FONT_SIZES. */
  readonly fontSize: number
  readonly hum: number
  readonly keyClicks: boolean
  /** Pictures appear line by line. */
  readonly slowScan: boolean
  /** Instead of the load of the machine, 0..1; the picture sags and the hum gets rougher. Null while nobody holds it. */
  readonly load: number | null
  /** One of IDLE_MINUTES. */
  readonly idleMinutes: number
}
export type MonitorKey = keyof MonitorValues

/** Null gives a value back to the user. */
export type MonitorPatch = { readonly [Key in MonitorKey]?: MonitorValues[Key] | null }

export const API_EFFECTS = ['glitch', 'flash', 'roll', 'degauss'] as const
export type ApiEffect = (typeof API_EFFECTS)[number]
export const API_SOUNDS = ['click', 'relay', 'bell', 'chime', 'thump', 'ping'] as const
export type ApiSound = (typeof API_SOUNDS)[number]
export const API_LAMPS = ['activity', 'fault'] as const
export type ApiLamp = (typeof API_LAMPS)[number]

/** A key on the chassis that belongs to a program for now. */
export interface ClaimedKey {
  /** Up to LEGEND_LENGTH letters above it; '' for none. */
  readonly legend: string
  /** Its lamp, 0..1. */
  readonly light: number
}

/** What a client asks for once main has checked it: every field is there and in range. */
export type ApiCall =
  /** `part`: only for programs that come through their terminal. Null when it has the whole screen. */
  | { readonly method: 'hello'; readonly name: string; readonly part: ScreenPart | null }
  | { readonly method: 'monitor.get' }
  | { readonly method: 'monitor.set'; readonly values: MonitorPatch }
  | { readonly method: 'effect.play'; readonly effect: ApiEffect }
  | { readonly method: 'sound.play'; readonly sound: ApiSound }
  /** Null gives a lamp back. */
  | { readonly method: 'lamps.set'; readonly lamps: Partial<Readonly<Record<ApiLamp, number | null>>> }
  /** By number, 1..BUTTON_COUNT. Null gives a key back; those left out stay as they are. */
  | { readonly method: 'keys.set'; readonly keys: Readonly<Record<number, ClaimedKey | null>> }
  /** A number is drawn as a bar, 0..100. */
  | { readonly method: 'osd.show'; readonly label: string; readonly value: number | string }
  | { readonly method: 'scene.show'; readonly scene: Scene }
  | { readonly method: 'scene.update'; readonly update: SceneUpdate }
  /** Null for all. */
  | { readonly method: 'scene.remove'; readonly id: string | null }
  /** Its scenes over the text count from there and never leave it. While it cannot be found they are not shown. */
  | { readonly method: 'part.set'; readonly part: ScreenPart }
  /** Shows the idle screen now, or goes back to the terminal. */
  | { readonly method: 'idle.set'; readonly on: boolean }
  /** Everything this client holds, claims or shows. */
  | { readonly method: 'release' }
export type ApiMethod = ApiCall['method']

/** The answer to hello and monitor.get. */
export interface MonitorState {
  readonly channel: number
  /** Its channel is on the tube, whatever covers it. */
  readonly shown: boolean
  readonly cols: number
  readonly rows: number
  /** A cell in CSS px. */
  readonly cell: { readonly width: number; readonly height: number }
  /** The idle screen is on. */
  readonly idle: boolean
  /** Nothing may move by itself. Widgets take care of that; a program should, too. */
  readonly reducedMotion: boolean
  readonly sound: boolean
  /** As they are now for this channel, held or not. */
  readonly values: MonitorValues
}

/** Null: done, and there is nothing to say. */
export type ApiResult = MonitorState | { readonly played: boolean } | null

/** What the monitor tells clients on its own. On the wire each is a notification with the name as its method. */
export type ApiEvent =
  | { readonly name: 'key'; readonly key: number; readonly action: 'press' | 'release' }
  | { readonly name: 'resize'; readonly cols: number; readonly rows: number }
  | { readonly name: 'shown'; readonly shown: boolean }
  | { readonly name: 'idle'; readonly idle: boolean }
  | { readonly name: 'values'; readonly values: MonitorValues }

/** Main to the page. */
export interface ApiRequest {
  readonly ticket: number
  /** Who asks. With `keep` it is the same number for every such client of a channel. */
  readonly client: number
  /** The shell whose token the client has: PtySession.id. */
  readonly session: string
  readonly call: ApiCall
}

/** The page to main, once for every request and in any order. */
export type ApiAnswer =
  | { readonly ticket: number; readonly result: ApiResult }
  | { readonly ticket: number; readonly refusal: string }

export interface ApiNotice {
  readonly client: number
  readonly event: ApiEvent
}
