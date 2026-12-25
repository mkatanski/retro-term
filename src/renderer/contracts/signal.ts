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
  /** Field of the degauss coil: 1 when it is switched on, falling to 0 as it dies away. */
  readonly degauss: number
  /** Seconds since the coil was switched on; drives the swirl. Meaningless while `degauss` is 0. */
  readonly degaussAge: number
  /** Smoothed load of the machine: pulls the picture in a little. Always 0 when the setting is off. */
  readonly load: number
}

export const STEADY_SIGNAL: SignalState = {
  power: 1, collapse: 0, glitch: 0, roll: 0, noise: 0, flash: 0, flicker: 1, degauss: 0, degaussAge: 0, load: 0,
}

/** LED brightness, 0..1. */
export interface LedState {
  readonly power: number
  readonly activity: number
  readonly fault: number
  /** Something finished or waits for an answer. */
  readonly call: number
}

/** The channel switch on the chassis. */
export interface ChannelState {
  /** The channel on the screen, 1..MAX_CHANNELS. */
  readonly active: number
  /** Light of the lamp at each position, 0..1: dark where no channel is open. MAX_CHANNELS entries. */
  readonly lamps: readonly number[]
}

/** Its lamp is as bright as that of any channel shown (CHAN-08). */
export const ONE_CHANNEL: ChannelState = { active: 1, lamps: [1, 0, 0, 0, 0, 0, 0, 0] }
