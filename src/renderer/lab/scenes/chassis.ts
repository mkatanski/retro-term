import type { LabScene } from '../lab-scene'
import { createChassisStage, inputFromParams } from './chassis-stage'

/**
 * The monitor's body alone, over the lab background, with a stand-in gradient for the picture.
 * Options: ?phosphor=amber|green|ice|color|p7, ?knobs=0.6,0.4,0.2, ?pressed=0..4 (a key), ?sound=1, ?power=0..1, ?activity=0..1,
 * ?fault=0..1, ?call=0..1, ?channel=1..8, ?open=1,2,5, ?calling=5, ?blink=0..1 (light of a calling lamp),
 * ?keys=NEW,FIND (words above the keys), ?lit=0,2 (which are lit), ?highlight=<control id>, ?glow=0..1 (how bright the stand-in screen is), ?view=alpha,
 * ?chassis=housing|compact|full-screen, ?size=0.6..1.5, ?drawer=0..1.
 */
const scene: LabScene = {
  async render(context) {
    const stage = await createChassisStage(context)
    stage.draw(inputFromParams(context.params))
  },
}

export default scene
