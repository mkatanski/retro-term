import type { Film, FilmMode } from './film'
import type { FilmEditor } from './film-editor'
import type { ImageSource, PixelRect } from './image-store'
import type { KittyControl } from './kitty-control'

/** The answer to a command: OK, or what is wrong. */
export type Verdict = string

export const OK: Verdict = 'OK'
/** Milliseconds for a frame that does not say how long it is to be seen. */
const DEFAULT_GAP = 40
const MODES: Readonly<Partial<Record<number, FilmMode>>> = { 1: 'stopped', 2: 'loading', 3: 'running' }

const NO_ROOM = 'ENOSPC:no room for another frame'
const NO_FRAME = 'ENOENT:no such frame'

const isWithin = ({ x, y, width, height }: PixelRect, film: Film): boolean => x + width <= film.width && y + height <= film.height

const overlap = (a: PixelRect, b: PixelRect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** a=f: a new frame, or a picture laid over one that there is. */
export function addFrame(editor: FilmEditor, film: Film, control: KittyControl, source: ImageSource): Verdict {
  // The keys have names of their own for frames.
  const { x, y, cols: base, rows: number, z: gap, offsetX: overwrites, offsetY: background } = control
  if (!isWithin({ x, y, width: source.width, height: source.height }, film)) return 'EINVAL:the frame reaches beyond the picture'
  const patch = { source, x, y, overwrites: overwrites === 1 }
  if (number > 0 && number <= film.length) {
    if (gap !== 0) film.setGap(number, gap)
    return editor.edit(film, patch, number) ? OK : NO_ROOM
  }
  if (base > film.length) return `EINVAL:there is no frame ${base} to begin with`
  return editor.add(film, patch, { background, base: base === 0 ? null : base }, gap === 0 ? DEFAULT_GAP : gap) ? OK : NO_ROOM
}

/** a=a: how the film runs. What does not exist is left alone, and nothing is answered. */
export function controlFilm(film: Film, { width: mode, height: loops, rows: number, cols: current, z: gap }: KittyControl): void {
  if (number > 0 && gap !== 0) film.setGap(number, gap)
  film.control({
    ...(MODES[mode] === undefined ? {} : { mode: MODES[mode] }),
    ...(loops === 0 ? {} : { plays: loops === 1 ? Number.POSITIVE_INFINITY : loops - 1 }),
    ...(current === 0 ? {} : { current }),
  })
}

/** a=c: lays a part of one frame over another. */
export function composeFrames(editor: FilmEditor, film: Film, control: KittyControl): Verdict {
  const { rows: source, cols: target, cropWidth, cropHeight, offsetX, offsetY, x, y, staysPut: overwrites } = control
  if (film.image(source) === undefined || film.image(target) === undefined) return NO_FRAME
  const size = { width: cropWidth === 0 ? film.width : cropWidth, height: cropHeight === 0 ? film.height : cropHeight }
  const [from, to] = [{ ...size, x: offsetX, y: offsetY }, { ...size, x, y }]
  if (!isWithin(from, film) || !isWithin(to, film)) return 'EINVAL:the part reaches beyond the picture'
  if (source === target && overlap(from, to)) return 'EINVAL:the parts of the frame overlap'
  return editor.compose(film, { number: source, rect: from }, { number: target, x, y }, overwrites) ? OK : NO_ROOM
}

/** a=d,d=f: without a number the first frame goes. False when it is the only one, which stays. */
export function removeFrame(film: Film, { rows: number }: KittyControl): boolean {
  if (film.length === 1) return false
  film.remove(Math.min(film.length, Math.max(1, number)))
  return true
}
