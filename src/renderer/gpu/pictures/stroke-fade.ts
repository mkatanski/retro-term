import { afterglow, type Tube } from '../crt/afterglow'
import { PHOSPHORS, type LinearRgb } from '../phosphor'
import { luminance } from '../text/color-space'

/**
 * The light with which a stroke has to be drawn now to look like one of `light` (at most 1) that was drawn `seconds`
 * ago. For things that move more than their own width from one frame to the next: without it their trail has steps.
 */
export function fadedLight(light: number, seconds: number, tube: Tube): number {
  const { dim, text } = PHOSPHORS[tube.phosphor]
  // As strokes.wgsl does it: the colour goes from dim to text while the light grows.
  const color = (channel: 0 | 1 | 2): number => (dim[channel] + (text[channel] - dim[channel]) * light) * light
  const drawn: LinearRgb = [color(0), color(1), color(2)]
  const left = luminance(afterglow(drawn, seconds, tube))
  const linear = luminance(dim)
  const square = luminance(text) - linear
  return Math.min(light, (Math.sqrt(linear * linear + 4 * square * left) - linear) / (2 * square))
}
