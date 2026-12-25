/** The slice of WebAudio the synth uses. A real AudioContext satisfies it, and so does a fake. */
export interface AudioParamLike {
  value: number
  setValueAtTime(value: number, time: number): unknown
  linearRampToValueAtTime(value: number, time: number): unknown
  exponentialRampToValueAtTime(value: number, time: number): unknown
  setTargetAtTime(target: number, time: number, timeConstant: number): unknown
  cancelScheduledValues(time: number): unknown
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown
  disconnect(): void
}

export interface GainLike extends AudioNodeLike {
  readonly gain: AudioParamLike
}

export interface ScheduledLike extends AudioNodeLike {
  start(when?: number): void
  stop(when?: number): void
}

export interface OscillatorLike extends ScheduledLike {
  type: OscillatorType
  readonly frequency: AudioParamLike
}

export interface BufferLike {
  getChannelData(channel: number): Float32Array
}

export interface BufferSourceLike extends ScheduledLike {
  buffer: BufferLike | null
}

export interface FilterLike extends AudioNodeLike {
  type: BiquadFilterType
  readonly frequency: AudioParamLike
  readonly Q: AudioParamLike
}

export interface AudioContextLike {
  readonly currentTime: number
  readonly sampleRate: number
  readonly destination: AudioNodeLike
  createGain(): GainLike
  createOscillator(): OscillatorLike
  createBufferSource(): BufferSourceLike
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike
  createBiquadFilter(): FilterLike
  resume(): Promise<void>
  close(): Promise<void>
}
