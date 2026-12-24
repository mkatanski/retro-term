import type { Page } from '@playwright/test'
import { luminance, type Region, type Rgb } from './pixels'

export interface LightFrame {
  /** Seconds on the page's clock. */
  readonly time: number
  /** Mean colour of each region, 0..255 per channel, averaged as light. */
  readonly colors: readonly Rgb[]
}

export interface LightWatch {
  /** Every frame since the watch began; grows while the page lives. */
  readonly frames: readonly LightFrame[]
  /** Seconds on the page's clock. */
  now(): Promise<number>
}

const MARKER = 'e2e-light '

/**
 * Measures the picture itself in every animation frame, which screenshots are too slow for. The frames come by way of
 * the console, so those of a window that closes are not lost. Regions are in window coordinates and must be small.
 */
export async function watchLight(page: Page, regions: readonly Region[]): Promise<LightWatch> {
  const frames: LightFrame[] = []
  page.on('console', (message) => {
    const text = message.text()
    if (text.startsWith(MARKER)) frames.push(JSON.parse(text.slice(MARKER.length)) as LightFrame)
  })
  await page.evaluate(({ areas, marker }) => {
    const canvas = document.querySelector('canvas')
    if (canvas === null) throw new Error('The page has no canvas')
    const left = Math.floor(Math.min(...areas.map(({ x }) => x)))
    const top = Math.floor(Math.min(...areas.map(({ y }) => y)))
    const width = Math.ceil(Math.max(...areas.map((area) => area.x + area.width))) - left
    const height = Math.ceil(Math.max(...areas.map((area) => area.y + area.height))) - top
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
    if (context === null) throw new Error('No 2D canvas')
    const toLight = Array.from({ length: 256 }, (_, code) => (code <= 10 ? code / 255 / 12.92 : ((code / 255 + 0.055) / 1.055) ** 2.4))
    const toCode = (light: number): number => 255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055)

    const meanColor = (area: (typeof areas)[number]): { r: number; g: number; b: number } => {
      const { data } = context.getImageData(Math.round(area.x - left), Math.round(area.y - top), Math.max(1, Math.round(area.width)), Math.max(1, Math.round(area.height)))
      const sum = [0, 0, 0]
      data.forEach((code, index) => {
        const channel = index % 4
        if (channel < 3) sum[channel] = (sum[channel] ?? 0) + (toLight[code] ?? 0)
      })
      const [r = 0, g = 0, b = 0] = sum.map((light) => toCode((light * 4) / data.length))
      return { r, g, b }
    }
    let colors: ReturnType<typeof meanColor>[] | null = null
    const report = (): void => {
      if (colors !== null) console.warn(marker + JSON.stringify({ time: performance.now() / 1000, colors }))
    }
    // The content of a WebGPU canvas can only be read reliably until the frame that drew it is over. So this waits for
    // the app to ask for a texture and looks as soon as the app is done with it.
    const canvasContext = GPUCanvasContext.prototype
    const original = Object.getOwnPropertyDescriptor(canvasContext, 'getCurrentTexture')?.value as (this: GPUCanvasContext) => GPUTexture
    let waiting = false
    canvasContext.getCurrentTexture = function getCurrentTexture(this: GPUCanvasContext): GPUTexture {
      if (!waiting) {
        waiting = true
        queueMicrotask(() => {
          waiting = false
          const dpr = canvas.width / canvas.clientWidth
          context.drawImage(canvas, left * dpr, top * dpr, width * dpr, height * dpr, 0, 0, width, height)
          colors = areas.map(meanColor)
          report()
        })
      }
      return original.call(this)
    }
    // While nothing is drawn, the picture stays as it is.
    const tick = (): void => {
      report()
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, { areas: regions.map(({ x, y, width, height }) => ({ x, y, width, height })), marker: MARKER })
  return { frames, now: () => page.evaluate(() => performance.now() / 1000) }
}

/** Mean relative luminance of all regions in one frame. */
export const lightOf = ({ colors }: LightFrame): number => colors.reduce((sum, color) => sum + luminance(color), 0) / colors.length

/** How far two frames differ, region by region, relative to the light of the first. */
export function changeBetween(first: LightFrame, second: LightFrame): number {
  const change = first.colors.reduce((sum, color, index) => sum + Math.abs(luminance(color) - luminance(second.colors[index] ?? color)), 0)
  return change / first.colors.length / lightOf(first)
}

/**
 * Times at which the light rose after it had fallen, both by at least `step` in relative luminance. WCAG 2.3.1 calls
 * that a flash from 0.1 on; half of it also catches what is only close to one.
 */
export function flashTimes(frames: readonly LightFrame[], step = 0.05): number[] {
  const times: number[] = []
  let extreme = frames[0] === undefined ? 0 : lightOf(frames[0])
  let rising = false
  for (const frame of frames) {
    const light = lightOf(frame)
    if (rising ? light > extreme : light < extreme) extreme = light
    else if (Math.abs(light - extreme) >= step) {
      rising = !rising
      extreme = light
      if (rising) times.push(frame.time)
    }
  }
  return times
}

/** The largest number of entries within any second. */
export const mostPerSecond = (times: readonly number[]): number =>
  Math.max(0, ...times.map((time) => times.filter((other) => other >= time && other < time + 1).length))
