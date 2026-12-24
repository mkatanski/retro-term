import type { LabelAtlasLayout, LabelCell } from './labels'

const FONT_STACK = '"DIN Condensed", "Avenir Next Condensed", "Helvetica Neue", "Arial Narrow", sans-serif'
/** Letter spacing as a fraction of the font size. */
const TRACKING: Readonly<Record<LabelCell['style'], number>> = { plate: 0.2, legend: 0.12 }

function drawLabel(context: OffscreenCanvasRenderingContext2D, cell: LabelCell): void {
  // Capitals of these faces are about 0.72 em tall; the cell height is the height of the capitals.
  const fontSize = cell.height / 0.72
  const tracking = fontSize * TRACKING[cell.style]
  context.font = `700 ${fontSize}px ${FONT_STACK}`
  context.letterSpacing = `${tracking}px`
  context.textBaseline = 'alphabetic'
  context.textAlign = 'left'
  const metrics = context.measureText(cell.text)
  // The last letter's spacing trails after it and must not count.
  const width = Math.max(1, metrics.width - tracking)
  const capHeight = metrics.actualBoundingBoxAscent
  const squeeze = Math.min(1, cell.width / width)
  const scaleY = capHeight > 0 ? Math.min(1.25, cell.height / capHeight) : 1

  context.save()
  context.beginPath()
  context.rect(cell.atlasX, cell.atlasY, cell.width, cell.height)
  context.clip()
  context.translate(cell.atlasX + (cell.width - width * squeeze) / 2, cell.atlasY + cell.height)
  context.scale(squeeze, scaleY)
  context.fillText(cell.text, 0, 0)
  context.restore()
}

/** Rasterises the stamped texts once per layout, white on black, one cell per label. */
export function rasteriseLabels(atlas: LabelAtlasLayout): Uint8Array<ArrayBuffer> {
  const canvas = new OffscreenCanvas(atlas.width, atlas.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) throw new Error('No 2D context for the chassis labels')
  context.fillStyle = '#000'
  context.fillRect(0, 0, atlas.width, atlas.height)
  context.fillStyle = '#fff'
  for (const cell of atlas.cells) drawLabel(context, cell)

  const rgba = context.getImageData(0, 0, atlas.width, atlas.height).data
  const coverage = new Uint8Array(atlas.width * atlas.height)
  for (let index = 0; index < coverage.length; index += 1) coverage[index] = rgba[index * 4] ?? 0
  return coverage
}
