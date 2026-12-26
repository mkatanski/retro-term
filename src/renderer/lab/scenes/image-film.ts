import { encodeKitty } from '../../images/picture-encoders'
import { drawTestPicture } from '../../images/test-pictures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'
import { showPictures } from '../pictures'

const WIDTH = 900
const HEIGHT = 600
const FRAMES = 12

/** A comet with a tail, the same size in every frame and clear around it. */
function comet(): ImageData {
  const context = new OffscreenCanvas(180, 60).getContext('2d')
  if (context === null) throw new Error('No canvas to draw on')
  const tail = context.createLinearGradient(0, 0, 160, 0)
  tail.addColorStop(0, 'rgb(255 255 255 / 0)')
  tail.addColorStop(1, 'rgb(255 240 210 / 0.9)')
  context.fillStyle = tail
  context.beginPath()
  context.moveTo(0, 30)
  context.lineTo(155, 14)
  context.lineTo(155, 46)
  context.fill()
  context.fillStyle = '#ffffff'
  context.beginPath()
  context.arc(155, 30, 18, 0, 7)
  context.fill()
  return context.getImageData(0, 0, 180, 60)
}

/**
 * A film of a comet over a landscape, of which only the comet is sent for each frame (IMG-07). at=0.5: seconds after
 * the start, a frame has a tenth of one. Other options: see settingsFromParams.
 */
const scene: LabScene = {
  async render(context) {
    const { params } = context
    const ground = drawTestPicture('landscape', { width: WIDTH, height: HEIGHT }).getContext('2d')?.getImageData(0, 0, WIDTH, HEIGHT)
    if (ground === undefined) throw new Error('No canvas to read')
    const patch = comet()
    const frames = Array.from({ length: FRAMES }, (_, index) => encodeKitty(patch, `a=f,i=1,c=1,z=100,q=2,x=${index * 60},y=${60 + Math.round((index - 6) ** 2 * 1.5)}`))
    await showPictures(context, settingsFromParams(params), {
      output: () => `~ $ play comet\r\n${encodeKitty(ground, 'a=T,i=1,q=2')}${frames.join('')}\x1b_Ga=a,i=1,r=1,z=-1,s=3,v=1\x1b\\\r\n~ $ `,
      at: Number(params.get('at') ?? 0.5),
    })
  },
}

export default scene
