import type { TrustedServer } from '@shared/api'
import type { DropDownState, ShellList } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { ChassisLayout } from '../chassis/layout'
import type { CellGrid, CursorState } from '../contracts/cell-grid'
import type { VectorScene } from '../contracts/pictures'
import type { ControlId, GridMetrics } from '../contracts/render'
import type { ScreenGeometry } from '../input/point-to-cell'

export type PanelAction = 'degauss' | 'radar' | 'answer-call'

export interface PanelFacts {
  readonly version: string
  readonly electron: string
  readonly chrome: string
  readonly gpu: string
  readonly shell: string
  readonly openChannels: number
  /** Those with a shell that has not ended. */
  readonly runningChannels: number
  readonly calling: readonly number[]
  /** On the clock of `t`. */
  readonly startedAt: number
  readonly terminal: { readonly cols: number; readonly rows: number }
  /** What the monitor has to say just now, such as "COIL IS HOT"; '' for nothing. It goes into the help line. */
  readonly notice: string
}

export interface SettingsPanelOptions {
  /** Receives the dialog and the layer that takes the mouse. */
  readonly root: HTMLElement
  readonly settings: { readonly current: Settings; set(patch: Partial<Settings>): void }
  /** False where no script can reach the app; its row says so. */
  readonly hasScripting?: boolean
  run(action: PanelAction): void
  /** The user takes a server off the list of the trusted ones, by its number, or all of them (REMOTE-25). */
  forget(server: number | 'all'): void
  captureShortcut(on: boolean): void
  copy(text: string): void
  /** What is on the clipboard, for the text of a key. Without it Cmd+V does nothing there. */
  paste?(): Promise<string>
  /** Asked in frame(), like load(). */
  facts(): PanelFacts
  /** 0..1, for live instruments. */
  load(): number
  geometry(): Omit<ScreenGeometry, 'metrics'>
  reducedMotion(): boolean
  /** The user wants to leave; the app then calls close(). */
  onClose(): void
  /** Something visible changed: draw a frame. */
  onChange(): void
  /**
   * The time of an event, seconds on the clock of `t`. Without it the panel reckons from the last `t` it was given
   * and the time that has passed since, which is right as long as that clock runs like `performance.now()`.
   */
  now?(): number
}

export interface PanelFrame {
  readonly grid: CellGrid
  readonly vectors: VectorScene | null
  readonly cursor: CursorState
  readonly highlighted: ControlId | null
}

export interface SettingsPanel {
  readonly isOpen: boolean
  /** Takes the keyboard focus. Called while open, it only takes the focus back. */
  open(t: number): void
  /** The row of this id gets the focus, on whatever page it is; while closed, as soon as the screen opens. */
  goTo(row: string, t: number): void
  close(t: number): void
  setView(layout: ChassisLayout, dpr: number): void
  /** Its own, PANEL-07. */
  readonly fontSize: number
  readonly metrics: GridMetrics
  setDropDownState(state: DropDownState): void
  /** The shells of this machine, asked for whenever the screen opens. */
  setShells(shells: ShellList): void
  /** The servers that are trusted, whenever main tells them. */
  setServers(servers: readonly TrustedServer[]): void
  /** From anywhere, itself included. */
  settingsChanged(t: number): void
  frame(t: number): PanelFrame
  isAnimating(t: number): boolean
  /** When a live instrument needs the next frame; Infinity for never. */
  nextChange(t: number): number
  dispose(): void
}
