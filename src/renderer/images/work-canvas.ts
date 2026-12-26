/** One canvas for work on pictures by the CPU, made when it is first needed: most channels never show a film. */
export function createWorkCanvas(): (width: number, height: number) => { readonly canvas: OffscreenCanvas; readonly context: OffscreenCanvasRenderingContext2D } {
  let own: { readonly canvas: OffscreenCanvas; readonly context: OffscreenCanvasRenderingContext2D } | null = null
  return (width, height) => {
    if (own === null) {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (context === null) throw new Error('There is no canvas for the frames of a film')
      own = { canvas, context }
    }
    // This also wipes it, and puts everything back that was set.
    own.canvas.width = width
    own.canvas.height = height
    return own
  }
}
