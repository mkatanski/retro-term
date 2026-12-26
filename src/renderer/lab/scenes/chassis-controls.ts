import { MAX_CHANNELS } from '@shared/commands'
import { PHOSPHOR_IDS, type Settings } from '@shared/settings'
import { mountControls } from '../../chassis/controls'
import type { ChannelState } from '../../contracts/signal'
import type { LabScene } from '../lab-scene'
import { createChassisStage, inputFromParams } from './chassis-stage'

const OUTLINES = '.rt-control { outline: 1px solid #0ff; } .rt-lamp { outline: 1px dashed #f0f; }'

/**
 * The drawn chassis with the real widgets over it, both working: for judging how well they cover each other, and how
 * the focus ring and the highlights look. Takes the options of the scene `chassis`, and ?focus=<accessible name>,
 * ?outlines=1.
 */
const scene: LabScene = {
  async render(context) {
    const { params } = context
    const stage = await createChassisStage(context)
    const input = inputFromParams(params)
    const calling = (params.get('calling') ?? '').split(',').filter((item) => item !== '').map(Number)
    let settings: Settings = input.settings
    let channels: ChannelState = input.channels
    let settingsOpen = false

    const show = (active: number): void => {
      const lamps = channels.lamps.map((light, index) => (index + 1 === active ? 1 : index + 1 === channels.active ? 0.3 : light))
      channels = { active, lamps }
      draw()
    }
    const step = (direction: 1 | -1): void => {
      let next = channels.active
      do next = ((next - 1 + direction + MAX_CHANNELS) % MAX_CHANNELS) + 1
      while (channels.lamps[next - 1] === 0)
      show(next)
    }
    const change = (patch: Partial<Settings>): void => {
      settings = { ...settings, ...patch }
      draw()
    }
    const controls = mountControls(document.body, {
      onKnob: (id, value) => change({ [id]: value }),
      onPhosphor: (phosphor) => change({ phosphor }),
      onPhosphorStep: (direction) => {
        const next = PHOSPHOR_IDS.indexOf(settings.phosphor) + direction + PHOSPHOR_IDS.length
        change({ phosphor: PHOSPHOR_IDS[next % PHOSPHOR_IDS.length] ?? settings.phosphor })
      },
      onKeyDown: () => draw(),
      onKeyUp: () => draw(),
      onSound: (sound) => change({ sound }),
      onChannel: show,
      onChannelStep: step,
      onSettings: () => {
        settingsOpen = !settingsOpen
        draw()
      },
      onRelease: () => draw(),
    })
    function draw(): void {
      controls.update(stage.layout, settings, input.leds, channels, { calling, busy: [], settingsOpen, keys: input.keys, drawer: { isOpen: input.drawer > 0, out: input.drawer } })
      const { visuals } = controls
      stage.draw({
        ...input, settings, channels,
        controls: { ...visuals, highlighted: visuals.highlighted ?? input.controls.highlighted },
      })
    }

    if (params.get('outlines') === '1') {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(OUTLINES)
      document.adoptedStyleSheets.push(sheet)
    }
    draw()
    // As with Cmd+Shift+K and Tab, so that the ring for the keyboard shows.
    const focus = params.get('focus')
    if (focus !== null) document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(focus)}"]`)?.focus({ focusVisible: true })
    for (const type of ['pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout']) document.addEventListener(type, draw)
    draw()
  },
}

export default scene
