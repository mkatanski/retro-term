import type { PixelSize } from './picture-frame'

/** Pictures made up for the lab, so nothing in the repository was photographed by somebody else. */
export const TEST_PICTURES = ['planet', 'landscape', 'chart'] as const
export type TestPicture = (typeof TEST_PICTURES)[number]

type Rgb = readonly [number, number, number]

const mix = (a: number, b: number, share: number): number => a + (b - a) * share
const mixRgb = (a: Rgb, b: Rgb, share: number): Rgb => [mix(a[0], b[0], share), mix(a[1], b[1], share), mix(a[2], b[2], share)]
const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value))
const smooth = (from: number, to: number, value: number): number => {
  const share = clamp((value - from) / (to - from))
  return share * share * (3 - 2 * share)
}

function hash(x: number, y: number): number {
  let state = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263)
  state = Math.imul(state ^ (state >>> 13), 1_274_126_177)
  return ((state ^ (state >>> 16)) >>> 0) / 0xffffffff
}

function noise(x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)]
  const [u, v] = [smooth(0, 1, x - left), smooth(0, 1, y - top)]
  return mix(mix(hash(left, top), hash(left + 1, top), u), mix(hash(left, top + 1), hash(left + 1, top + 1), u), v)
}

/** Clouds, rock, water: noise of several sizes on top of each other, 0..1. */
function fractal(x: number, y: number, octaves = 6): number {
  let sum = 0
  let weight = 0.5
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += weight * noise(x * 2 ** octave, y * 2 ** octave)
    weight /= 2
  }
  return sum
}

/** A banded planet with a ring, lit from the left. */
function planet(x: number, y: number): Rgb {
  const star = hash(Math.floor(x * 220), Math.floor(y * 220))
  let color: Rgb = star > 0.9965 ? [0.9 * hash(Math.floor(x * 220), 7), 0.8, 0.9] : [0.01, 0.012, 0.03]
  const radius = 0.31
  const [px, py] = [x - 0.02, y]
  const distance = Math.hypot(px, py)
  const tilt = 0.32
  const [rx, ry] = [px * Math.cos(tilt) + py * Math.sin(tilt), (py * Math.cos(tilt) - px * Math.sin(tilt)) / 0.24]
  const ring = Math.hypot(rx, ry)
  const inFront = ry > 0
  const ringLight = smooth(0.4, 0.42, ring) * (1 - smooth(0.6, 0.63, ring)) * (0.45 + 0.55 * noise(ring * 90, 3)) * (Math.abs(ring - 0.52) < 0.008 ? 0.15 : 1)
  if (distance < radius) {
    const z = Math.sqrt(radius * radius - distance * distance) / radius
    const [nx, ny] = [px / radius, py / radius]
    const latitude = ny * Math.cos(tilt) - nx * Math.sin(tilt)
    const swirl = fractal(nx * 3 + z, latitude * 7, 5)
    const band = 0.5 + 0.5 * Math.sin(latitude * 17 + swirl * 5)
    const surface = mixRgb([0.78, 0.5, 0.3], [0.98, 0.88, 0.68], band * 0.8 + swirl * 0.3)
    const light = clamp(-0.62 * nx - 0.35 * ny + 0.7 * z)
    const shadow = 1 - 0.55 * smooth(0.0, 0.06, -ry) * smooth(0.36, 0.4, Math.hypot(rx, ry - 0.5))
    color = mixRgb([0, 0, 0], surface, (0.015 + light ** 1.2 * 1.05) * shadow)
  }
  if (ringLight > 0 && (inFront || distance >= radius)) color = mixRgb(color, [0.85, 0.75, 0.6], ringLight * 0.85)
  return color
}

/** Mountains behind a lake at sunset. */
function landscape(x: number, y: number): Rgb {
  const horizon = 0.16
  const reflected = y > horizon
  const height = reflected ? 2 * horizon - y : y
  const wobble = reflected ? (fractal(x * 9, y * 70, 3) - 0.45) * 0.05 * (y - horizon + 0.1) * 6 : 0
  const at = x + wobble
  const sun = Math.hypot(at - 0.22, height + 0.07)
  let color = mixRgb([1, 0.72, 0.38], [0.16, 0.26, 0.5], smooth(0.12, -0.5, height))
  color = mixRgb(color, [0.95, 0.85, 0.75], smooth(0.5, 0.75, fractal(at * 3 + 5, height * 11)) * 0.6)
  color = mixRgb(color, [1, 0.97, 0.85], Math.max(1 - smooth(0.045, 0.055, sun), 0.55 * Math.exp(-sun * 7)))
  const ridges: readonly (readonly [number, number, number, Rgb])[] = [
    [-0.13, 0.34, 1.7, [0.52, 0.46, 0.55]], [-0.02, 0.3, 2.9, [0.3, 0.29, 0.38]], [0.08, 0.16, 5.5, [0.1, 0.12, 0.14]],
  ]
  ridges.forEach(([base, size, scale, shade], index) => {
    const ridge = base - (fractal(at * scale + index * 17, index, 7) - 0.42) * size
    if (height <= ridge) return
    const snow = index === 0 ? smooth(0.055, 0.0, height - ridge) * smooth(0.42, 0.6, fractal(at * 24, height * 30, 4)) : 0
    const slope = 0.75 + 0.5 * fractal(at * 20 + index, height * 26 - at * 9, 4)
    color = mixRgb(mixRgb([shade[0] * slope, shade[1] * slope, shade[2] * slope], [1, 0.93, 0.86], snow), [0.95, 0.72, 0.5], 0.22 * smooth(-0.05, 0.16, height) * (2 - index) * 0.6)
  })
  if (!reflected) return color
  const glitter = Math.exp(-Math.abs(x - 0.22) * 9) * smooth(0.6, 0.72, noise(x * 40, y * 260))
  return mixRgb(mixRgb(color, [0.05, 0.1, 0.16], 0.35), [1, 0.9, 0.7], glitter * 0.8)
}

function shade(size: PixelSize, colorAt: (x: number, y: number) => Rgb): ImageData {
  const image = new ImageData(size.width, size.height)
  const scale = Math.min(size.width / 1.5, size.height)
  for (let y = 0; y < size.height; y += 1) {
    for (let x = 0; x < size.width; x += 1) {
      const color = colorAt((x - size.width / 2) / scale, (y - size.height / 2) / scale)
      image.data.set([...color.map((channel) => clamp(channel) * 255), 255], (y * size.width + x) * 4)
    }
  }
  return image
}

/** What a plotting program prints: a white page, ramps, lines and small letters. */
function chart(context: OffscreenCanvasRenderingContext2D, { width, height }: PixelSize): void {
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  const [left, top, right, bottom] = [width * 0.09, height * 0.08, width * 0.97, height * 0.62]
  context.strokeStyle = '#c8c8c8'
  context.lineWidth = Math.max(1, height / 500)
  context.fillStyle = '#202020'
  context.font = `${Math.round(height / 24)}px sans-serif`
  for (let step = 0; step <= 5; step += 1) {
    const y = mix(bottom, top, step / 5)
    context.strokeRect(left, y, right - left, 0)
    context.fillText(String(step * 20), width * 0.02, y + height / 70)
  }
  ;(['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728'] as const).forEach((color, index) => {
    context.strokeStyle = color
    context.lineWidth = Math.max(2, height / 130)
    context.beginPath()
    for (let step = 0; step <= 200; step += 1) {
      const value = 0.5 + 0.38 * Math.sin(step / (18 + index * 9) + index * 1.7) * Math.exp(-step / 260) + 0.08 * (noise(step / 5, index * 10) - 0.5)
      context.lineTo(mix(left, right, step / 200), mix(bottom, top, value))
    }
    context.stroke()
  })
  const ramps: readonly (readonly string[])[] = [['#000000', '#ffffff'], ['#0000ff', '#00ffff', '#00ff00', '#ffff00', '#ff0000', '#ff00ff'], ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']]
  ramps.forEach((colors, index) => {
    const gradient = context.createLinearGradient(left, 0, right, 0)
    colors.forEach((color, step) => { gradient.addColorStop(step / (colors.length - 1), color) })
    context.fillStyle = gradient
    context.fillRect(left, height * (0.69 + index * 0.1), right - left, height * 0.075)
  })
}

export function drawTestPicture(name: TestPicture, size: PixelSize): OffscreenCanvas {
  const canvas = new OffscreenCanvas(size.width, size.height)
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('No canvas to draw on')
  if (name === 'chart') chart(context, size)
  else context.putImageData(shade(size, name === 'planet' ? planet : landscape), 0, 0)
  return canvas
}
