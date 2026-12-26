import type { DockProgress } from '@shared/ipc'
import type { Progress, ProgressWatch } from '../progress'
import type { LoopClock } from './frame-loop'

export interface DockFeedOptions {
  readonly clock: Pick<LoopClock, 'now' | 'later'>
  /** Of the channel shown. */
  readonly progress: () => Pick<ProgressWatch, 'at' | 'nextChange'>
  readonly send: (progress: DockProgress) => void
}

const inPercent = (progress: Progress | null): DockProgress => (progress === null ? null : progress.value ?? 'unknown')

/**
 * Tells main what the Dock is to show (TERM-15). Call it when progress has changed or another channel is shown. It
 * keeps its own time, because no frame is drawn while other windows hide the monitor, which is when the Dock matters.
 */
export function createDockFeed({ clock: { now, later }, progress, send }: DockFeedOptions): () => void {
  let sent: DockProgress = null
  let timer: { readonly at: number; readonly cancel: () => void } | null = null

  const look = (): void => {
    const t = now()
    const watch = progress()
    const next = inPercent(watch.at(t))
    if (next !== sent) {
      sent = next
      send(next)
    }
    const at = watch.nextChange(t)
    if (timer?.at === at) return
    timer?.cancel()
    timer = Number.isFinite(at) ? { at, cancel: later(alarm, at - t) } : null
  }

  const alarm = (): void => {
    timer = null
    look()
  }

  return look
}
