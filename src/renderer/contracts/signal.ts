/** State of the simulated video signal and tube, produced by effects/ and drawn by gpu/. All values 0..1 unless noted. */
export interface SignalState {
  /** Tube warmth: 0 is dark, 1 is fully warmed up. */
  readonly power: number
  /** Power-off collapse: 0 is a full picture, 0.5 a bright horizontal line, 1 a fading dot. */
  readonly collapse: number
  /** Horizontal tearing and colour separation after a failed command. */
  readonly glitch: number
  /** Vertical hold loss: the picture is shifted by this fraction of its height and wraps around. */
  readonly roll: number
  /** Extra snow on top of the interference knob. */
  readonly noise: number
  /** Whole-screen flash, e.g. the bell. */
  readonly flash: number
  /** Multiplier around 1 for supply-voltage flicker. */
  readonly flicker: number
}

export const STEADY_SIGNAL: SignalState = { power: 1, collapse: 0, glitch: 0, roll: 0, noise: 0, flash: 0, flicker: 1 }

/** LED brightness, 0..1. */
export interface LedState {
  readonly power: number
  readonly activity: number
  readonly fault: number
}
