import type { DockProgress } from '@shared/ipc'
import type { DockTile } from './call-badge'
import type { DockProgressTile } from './dock-progress'

/** Stands in for the Dock in tests and writes down what it is asked for. */
export class RecordingDock implements DockTile, DockProgressTile {
  readonly calls: string[] = []

  bounce(): number {
    this.calls.push('bounce')
    return this.calls.length
  }

  cancelBounce(): void {
    this.calls.push('cancel bounce')
  }

  setBadge(text: string): void {
    this.calls.push(`badge ${text}`.trim())
  }

  setProgress(progress: DockProgress): void {
    this.calls.push(`progress ${progress ?? ''}`.trim())
  }
}
