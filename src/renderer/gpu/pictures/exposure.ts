import { originOf } from '../../images/bitmap-origin'
import { fitTone, widest, type Tone } from './picture-tone'

/** A copy this small shows all there is to know about the exposure. */
const TONE_SIDE = 64

const tones = new WeakMap<ImageBitmap, Tone>()
const measured = new WeakSet<ImageBitmap>()

function measureTone(source: ImageBitmap): Tone {
  const context = new OffscreenCanvas(TONE_SIDE, TONE_SIDE).getContext('2d', { willReadFrequently: true })
  if (context === null) return fitTone(new Uint8ClampedArray(0))
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, TONE_SIDE, TONE_SIDE)
  return fitTone(context.getImageData(0, 0, TONE_SIDE, TONE_SIDE).data)
}

/**
 * The exposure of a picture. All frames of a film have the same, or it would flicker: one that is wide enough for
 * everything that has been seen of it.
 */
export function toneOf(source: ImageBitmap): Tone {
  const origin = originOf(source)
  const known = tones.get(origin)
  if (known !== undefined && measured.has(source)) return known
  const own = measureTone(source)
  const tone = known === undefined ? own : widest(known, own)
  measured.add(source)
  tones.set(origin, tone)
  return tone
}
