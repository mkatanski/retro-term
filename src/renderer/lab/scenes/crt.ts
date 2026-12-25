import { createCrtRig } from '../../gpu/crt/lab/crt-rig'
import { REFERENCE_TEXT, TUI_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'

/**
 * The CRT passes on stand-in text and chassis, laid out like docs/reference/target-look.png.
 * Options: ?phosphor=amber|green|ice|p7|color, ?effects=off|subtle|full (or 0, 0.5, 1),
 * ?brightness= ?glow= ?interference= ?glass= ?burn= (0..100), ?glitch= ?roll= ?power= ?collapse= ?noise= ?flash= ?load=
 * ?degauss= (0..1), ?degauss-age= (seconds), ?x= ?y= (place of the window, -1..1), ?flicker= (multiplier), ?hdr= (display headroom), ?motion=reduced, ?font= (device px per font pixel),
 * ?text=reference|tui|none, ?time= (seconds).
 */
const scene: LabScene = {
  async render(context) {
    const rig = await createCrtRig(context)
    const text = context.params.get('text')
    rig.setText(text === 'none' ? [] : text === 'tui' ? TUI_TEXT : REFERENCE_TEXT)
    // Two frames: the afterglow starts from the text, and the second one proves that it stays there.
    rig.frame(1 / 120)
    rig.frame(1 / 120)
  },
}

export default scene
