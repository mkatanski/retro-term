import type { ShownImage, StoredImage } from './image-store'

/** `loading` waits behind the last frame for more of them. */
export type FilmMode = 'stopped' | 'loading' | 'running'

export interface FilmControl {
  readonly mode?: FilmMode
  /** How often to play all of it; Infinity for ever. */
  readonly plays?: number
  /** The frame to go to, 1 is the first one. */
  readonly current?: number
}

/** How somebody looks at a film. */
export interface Look {
  /** Nothing is to move. */
  readonly still: boolean
  /** The beam is still writing the picture: it stays as it is until that is done. */
  readonly holds: boolean
  /** Asked before another picture takes the place of the one that is shown (NFR-08). */
  readonly may: (shown: ShownImage, next: ShownImage) => boolean
}

interface Frame {
  /** What it consists of now. It may still have to be made. */
  image: StoredImage
  /** The last of its pictures that was there. */
  ready: StoredImage | null
  /** Milliseconds until the next one; without any it is never shown while the film runs. */
  gap: number
}

/** Frames nearer to each other than this are left out (NFR-03). A little less than a thirtieth, so that none waits for one more frame of the display. */
const SHORTEST = 1 / 30 - 0.004
/** How soon to ask again for a frame that was refused. */
const RETRY = 1 / 30
/** Who has not looked for so many seconds has been away, and it goes on where it was. */
const AWAY = 0.5

/** A picture with several frames, or one that may get some. Its time comes from those who look at it: unseen it costs nothing. */
export class Film implements ShownImage {
  readonly width: number
  readonly height: number
  private frames: Frame[]
  private users = 1
  private shown: StoredImage
  /** Whether anybody has seen that. */
  private isSeen = false
  private mode: FilmMode = 'stopped'
  private plays = Number.POSITIVE_INFINITY
  private playsLeft = Number.POSITIVE_INFINITY
  private current = 0
  /** Since when that one is current; null until somebody looks. */
  private since: number | null = null
  /** The time of the last frame is over, and there was nothing after it. */
  private isAtEnd = false
  private seenAt = Number.NEGATIVE_INFINITY
  private changedAt = Number.NEGATIVE_INFINITY
  private isRefused = false
  private isStill = false

  /** Takes over the use of `first`. */
  constructor(first: StoredImage) {
    this.width = first.width
    this.height = first.height
    this.frames = [{ image: first, ready: null, gap: 0 }]
    first.retain()
    this.shown = first
  }

  get id(): number {
    return this.shown.id
  }

  get bitmap(): ImageBitmap | null {
    return this.shown.bitmap
  }

  get lost(): boolean {
    return this.users === 0 || this.shown.lost
  }

  get length(): number {
    return this.frames.length
  }

  retain(): void {
    this.users += 1
  }

  release(): void {
    this.users -= 1
    if (this.users > 0) return
    this.shown.release()
    for (const frame of this.frames) dismiss(frame)
    this.frames = []
  }

  /** What a frame consists of, once it is made. */
  image(number: number): StoredImage | undefined {
    return this.frames[number - 1]?.image
  }

  /** Takes over the use of `image`. */
  add(image: StoredImage, gap: number): void {
    this.frames.push({ image, ready: null, gap: Math.max(0, gap) })
  }

  /** The same for a frame that there is: what it was before stays until the new picture is there. */
  replace(number: number, image: StoredImage): void {
    const frame = this.frames[number - 1]
    if (frame === undefined) return
    settle(frame)
    frame.image.release()
    frame.image = image
  }

  setGap(number: number, gap: number): void {
    const frame = this.frames[number - 1]
    if (frame !== undefined) frame.gap = Math.max(0, gap)
  }

  /** Never the only one. */
  remove(number: number): void {
    const frame = this.frames[number - 1]
    if (frame === undefined || this.frames.length === 1) return
    this.frames.splice(number - 1, 1)
    dismiss(frame)
    if (this.current > number - 1 || this.current === this.frames.length) this.current -= 1
  }

  control({ mode, plays, current }: FilmControl): void {
    if (plays !== undefined) this.plays = plays
    if (mode !== undefined && mode !== this.mode) {
      if (this.mode === 'stopped') this.startAnew()
      this.mode = mode
    }
    if (plays !== undefined || mode === 'stopped') this.playsLeft = this.plays
    if (current !== undefined && this.frames[current - 1] !== undefined) {
      this.current = current - 1
      this.startAnew()
    }
  }

  /** Goes on to what has to be seen at `t`. */
  look(t: number, { still, holds, may }: Look): void {
    this.isStill = still
    if (!still) this.goOn(t, holds)
    const frame = this.frames[still && this.isPlaying ? this.firstShown() : this.current]
    this.isRefused = false
    if (frame === undefined) return
    settle(frame)
    if (frame.ready !== null && frame.ready !== this.shown) this.change(frame.ready, t, may)
    this.isSeen ||= this.shown.bitmap !== null
  }

  /** When there will be something else to see, for who has just looked; Infinity while it stands still. */
  nextChange(t: number): number {
    if (this.isRefused) return t + RETRY
    const { ready } = this.frames[this.current] ?? { ready: null }
    const soonest = this.changedAt + SHORTEST
    if (!this.isStill && ready !== null && ready !== this.shown) return Math.max(t, soonest)
    if (this.isStill || !this.isPlaying || this.following() === null) return Number.POSITIVE_INFINITY
    return Math.max((this.since ?? t) + this.gapOf(this.current), soonest)
  }

  private change(next: StoredImage, t: number, may: Look['may']): void {
    if (this.isSeen) {
      if (t - this.changedAt < SHORTEST) return
      this.isRefused = !may(this.shown, next)
      if (this.isRefused) return
    }
    next.retain()
    this.shown.release()
    this.shown = next
    this.changedAt = t
  }

  private get isPlaying(): boolean {
    return this.mode !== 'stopped' && this.frames.length > 1 && this.frames.some(({ gap }) => gap > 0)
  }

  /** Seconds. */
  private gapOf(index: number): number {
    return (this.frames[index]?.gap ?? 0) / 1000
  }

  private firstShown(): number {
    return Math.max(0, this.frames.findIndex(({ gap }) => gap > 0))
  }

  private goOn(t: number, holds: boolean): void {
    if (this.since !== null && t - this.seenAt > AWAY) this.since += t - this.seenAt
    this.seenAt = t
    if (this.since === null || holds) this.since = t
    if (!this.isPlaying) return
    this.skipRounds(t, this.since)
    for (let since = this.since; ;) {
      const gap = this.gapOf(this.current)
      // Sums of gaps are not exact.
      if (t - since < gap - 1e-6) break
      const next = this.following()
      if (next === null) {
        this.isAtEnd = true
        break
      }
      if (next <= this.current) this.playsLeft -= 1
      this.current = next
      // What it has waited does not count.
      since = this.isAtEnd ? t : since + gap
      this.since = since
      this.isAtEnd = false
    }
  }

  private startAnew(): void {
    this.since = null
    this.isAtEnd = false
  }

  /** Whole rounds that would have passed, so that what follows is less than one, or the last. */
  private skipRounds(t: number, since: number): void {
    if (this.mode !== 'running') return
    const round = this.frames.reduce((sum, { gap }) => sum + gap, 0) / 1000
    const rounds = Math.min(Math.floor((t - since) / round), this.playsLeft - 1)
    if (rounds < 1) return
    this.playsLeft -= rounds
    this.since = since + rounds * round
  }

  /** The next one that is to be seen; null at the end. */
  private following(): number | null {
    const isShown = ({ gap }: Frame): boolean => gap > 0
    const later = this.frames.findIndex((frame, index) => index > this.current && isShown(frame))
    if (later >= 0) return later
    return this.mode === 'loading' || this.playsLeft <= 1 ? null : this.firstShown()
  }
}

/** Shows from now on what the frame has become, if that is there. */
function settle(frame: Frame): void {
  const { image, ready } = frame
  if (image === ready || image.bitmap === null) return
  image.retain()
  ready?.release()
  frame.ready = image
}

function dismiss({ image, ready }: Frame): void {
  image.release()
  ready?.release()
}
