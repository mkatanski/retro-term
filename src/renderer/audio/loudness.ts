const DECIBELS_AT_FULL_LOAD = 4.5
const CALM_CUTOFF = 280
const STRAINED_CUTOFF = 900

/** Coil, relay, bell and the strained hum all together just stay below what the output can take. */
const LOUDEST = 1.4

/** Gain for the VOLUME setting. The ear hears ratios, so a knob acts with its square. */
export const masterGain = (volume: number): number => LOUDEST * volume ** 2

/** Gain of the hum for the MAINS HUM setting: 1 in the middle, 12 dB more at the end. */
export const humGain = (hum: number): number => (2 * hum) ** 2

/** Further gain of the hum under load. What the filter lets through on top makes it 6 dB to the ear (LOAD-03). */
export const strainGain = (load: number): number => 10 ** ((DECIBELS_AT_FULL_LOAD * load) / 20)

/** Hz up to which the transformer's buzz is heard: the harder it works, the rougher it sounds. */
export const humCutoff = (load: number): number => CALM_CUTOFF * (STRAINED_CUTOFF / CALM_CUTOFF) ** load
