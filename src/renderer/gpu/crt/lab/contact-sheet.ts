import type { Rect } from '../../../chassis/layout'

export interface ContactSheet {
  /** Copies a part of `source` (device px) into the next free field, with a caption under it. */
  add(source: HTMLCanvasElement, part: Rect, caption: string): void
}

const GAP = 8
const CAPTION = 22

/** A page-filling 2D canvas for scenes that show several moments or variants in one picture. */
export function createContactSheet(columns: number, rows: number, width: number, height: number, dpr: number): ContactSheet {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  canvas.style.cssText = `position:fixed;inset:0;width:${width}px;height:${height}px`
  document.body.append(canvas)
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('No 2D context for the contact sheet')
  context.fillStyle = '#111'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.scale(dpr, dpr)
  context.imageSmoothingQuality = 'high'
  context.font = '13px ui-monospace, monospace'

  const field = { width: (width - GAP * (columns + 1)) / columns, height: (height - GAP * (rows + 1)) / rows - CAPTION }
  let count = 0
  return {
    add(source, part, caption) {
      const left = GAP + (count % columns) * (field.width + GAP)
      const top = GAP + Math.floor(count / columns) * (field.height + CAPTION + GAP)
      const scale = Math.min(field.width / part.width, field.height / part.height)
      context.drawImage(source, part.x, part.y, part.width, part.height, left, top, part.width * scale, part.height * scale)
      context.fillStyle = '#ddd'
      context.fillText(caption, left + 2, top + part.height * scale + 15)
      count += 1
    },
  }
}
