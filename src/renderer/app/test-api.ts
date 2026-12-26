import type { ApiNotice } from '@shared/api'
import type { Settings } from '@shared/settings'
import type { Programs } from '../api'
import type { AudioEngine } from '../audio'
import type { ChannelBank } from '../channels'
import type { ChannelState, SignalState } from '../contracts/signal'
import type { RetroTermTestApi, ScreenKind } from '../contracts/test-api'
import type { EffectsDirector } from '../effects'
import { curvatureFor, sagFor } from '../gpu/frame-uniforms'
import type { Renderer } from '../gpu/renderer'
import type { EchoMeter } from './echo-meter'
import type { Painter } from './painter'
import type { RadarScreen } from './radar-screen'
import type { ScreenPicture } from './screen-pictures'
import { underlinedText } from './underlined-text'
import type { UserInput } from './user-input'
import type { View } from './view'

/** What the last look at the state has found. */
export interface LastTick {
  readonly picture: Pick<ScreenPicture, 'images' | 'metrics'>
  readonly channels: ChannelState
  readonly signal: SignalState
}

export interface TestApiOptions {
  readonly last: () => LastTick
  readonly shown: () => ScreenKind
  readonly view: () => View
  readonly settings: () => Settings
  readonly director: Pick<EffectsDirector, 'stats'>
  readonly bank: Pick<ChannelBank, 'calls' | 'open' | 'shown' | 'passTime'>
  readonly programs: Pick<Programs, 'scenes' | 'held' | 'request' | 'gone'>
  readonly notices: () => readonly ApiNotice[]
  readonly painter: Pick<Painter, 'frames' | 'repaint'>
  readonly audio: Pick<AudioEngine, 'contextsCreated'>
  readonly user: Pick<UserInput, 'latency'>
  readonly echo: Pick<EchoMeter, 'values'>
  readonly radar: Pick<RadarScreen, 'passTime'>
  readonly renderer: () => Pick<Renderer, 'loseDevice' | 'ageBurnIn'> | null
  readonly wake: () => void
}

/** `window.retroTermTest`, for e2e runs only. */
export function createTestApi(options: TestApiOptions): RetroTermTestApi {
  const { last, shown, view, settings, director, bank, programs, notices, painter, audio, user, echo, radar, renderer, wake } = options
  return {
    stats() {
      const { picture, channels, signal } = last()
      const { effects } = settings()
      return {
        ...director.stats(),
        frames: painter.frames,
        calls: bank.calls,
        channels,
        images: picture.images.map(({ id, width, height, x, y, revealed, part }) => ({ id, width, height, x, y, revealed, ...(part && { part }) })),
        screen: shown(),
        audioContexts: audio.contextsCreated,
        inputLatency: [...user.latency],
        echoLatency: [...echo.values],
        metrics: view().metrics,
        shownMetrics: picture.metrics,
        layout: view().layout,
        curvature: curvatureFor(effects),
        sag: sagFor(effects, signal.load),
        signal,
        scenes: programs.scenes,
        held: programs.held,
      }
    },
    underlined: () => underlinedText(bank.shown.session.grid),
    loseGpuDevice: () => renderer()?.loseDevice(),
    passTime(seconds) {
      radar.passTime(seconds)
      bank.passTime(seconds)
      renderer()?.ageBurnIn(seconds)
      painter.repaint()
      wake()
    },
    programs: {
      request(client, call, channel = bank.shown.number) {
        const session = bank.open.find(({ number }) => number === channel)?.id ?? ''
        return programs.request({ ticket: 0, client, session, call })
      },
      gone: programs.gone,
      notices: () => [...notices()],
    },
  }
}
