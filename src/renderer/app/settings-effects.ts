import type { Settings } from '@shared/settings'
import type { AudioEngine } from '../audio'
import type { Channel } from '../channels'
import type { EffectsDirector, Osd } from '../effects'
import type { SettingsPanel } from '../panel'
import type { Page } from './page'
import { settingNotice } from './setting-notice'
import type { ChangedBy } from './settings-store'

export interface SettingsEffectsOptions {
  readonly now: () => number
  readonly page: Pick<Page, 'setSettings'>
  readonly channels: () => readonly Pick<Channel, 'session'>[]
  readonly director: Pick<EffectsDirector, 'phosphorChanged' | 'setLoad'>
  readonly audio: Pick<AudioEngine, 'relay' | 'setLevels' | 'setEnabled' | 'setLoad'>
  readonly osd: Pick<Osd, 'show'>
  readonly panel: Pick<SettingsPanel, 'settingsChanged'>
  /** The size of the text may be another one. */
  readonly fitView: () => void
  /** The length of the history may be another one. */
  readonly fitHistory: () => void
}

/**
 * What settings and the load of the machine do outside the picture, which reads its settings anew in every frame.
 * The menu, the global shortcut and the Dock are main's part, and idle time and calls ask for their settings themselves.
 */
export interface SettingsEffects {
  /** At the start, before anything has changed. */
  begin(settings: Settings): void
  /** `program`: nobody turned a knob, so nothing clicks and nothing is announced (API-04). */
  changed(next: Settings, previous: Settings, by: ChangedBy | 'program'): void
  /** Main has measured the load, 0..1. */
  loaded(load: number, settings: Settings): void
  /** A program puts another load in its place; null gives it back. */
  pretendLoad(load: number | null, settings: Settings): void
  /** The last one main has told. */
  readonly load: number
}

export function createSettingsEffects({ now, page, channels, director, audio, osd, panel, fitView, fitHistory }: SettingsEffectsOptions): SettingsEffects {
  let load = 0
  let pretended: number | null = null

  const feelLoad = ({ loadReaction }: Settings): void => {
    const felt = loadReaction ? pretended ?? load : null
    director.setLoad(felt)
    audio.setLoad(felt)
  }

  const apply = (settings: Settings): void => {
    page.setSettings(settings)
    for (const { session } of channels()) session.setPhosphor(settings.phosphor)
    audio.setLevels(settings)
    void audio.setEnabled(settings.sound)
    feelLoad(settings)
    fitView()
    fitHistory()
  }

  return {
    begin: apply,
    changed(next, previous, by) {
      if (by === 'program') {
        apply(next)
        return
      }
      const t = now()
      // The settings screen shows its own changes (PANEL-03).
      const notice = by === 'panel' ? null : settingNotice(next, previous)
      if (notice !== null) osd.show(notice.label, notice.value, t)
      if (next.phosphor !== previous.phosphor) {
        director.phosphorChanged(t)
        audio.relay()
      }
      apply(next)
      panel.settingsChanged(t)
    },
    loaded(value, settings) {
      load = value
      feelLoad(settings)
    },
    pretendLoad(value, settings) {
      pretended = value
      feelLoad(settings)
    },
    get load() {
      return load
    },
  }
}
