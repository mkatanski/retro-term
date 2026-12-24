import type { LabScene } from '../lab-scene'
import { createChassisStage, inputFromParams } from './chassis-stage'

/**
 * The monitor's body alone, over the lab background, with a stand-in gradient for the picture.
 * Options: ?phosphor=amber|green|ice|color, ?knobs=0.6,0.4,0.2, ?pressed=0..3, ?sound=1, ?power=0..1, ?activity=0..1,
 * ?fault=0..1, ?highlight=<control id>, ?glow=0..1 (how bright the stand-in screen is), ?view=alpha.
 */
const scene: LabScene = {
  async render(context) {
    const stage = await createChassisStage(context)
    stage.draw(inputFromParams(context.params))
  },
}

export default scene
