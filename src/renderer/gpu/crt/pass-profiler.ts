/**
 * Lets a lab scene time the passes with GPU timestamp queries. The app passes none.
 * A pass asks for the writes of each render pass it begins, in the order they run.
 */
export interface PassProfiler {
  timestampWrites(label: string): GPURenderPassTimestampWrites | undefined
}

export interface PassTiming {
  readonly label: string
  readonly milliseconds: number
}

export interface FrameProfiler extends PassProfiler {
  /** Call after the frame's passes were encoded and before the encoder is finished. */
  resolve(encoder: GPUCommandEncoder): void
  /** Call after submit. Per-pass times, and the span from the first pass's start to the last one's end. */
  read(): Promise<{ passes: PassTiming[]; span: number }>
  dispose(): void
}

const MAX_PASSES = 32

/** Null when the device has no timestamp queries. */
export function createFrameProfiler(device: GPUDevice): FrameProfiler | null {
  if (!device.features.has('timestamp-query')) return null
  const querySet = device.createQuerySet({ label: 'crt profiler', type: 'timestamp', count: MAX_PASSES * 2 })
  const bytes = MAX_PASSES * 2 * 8
  const resolved = device.createBuffer({ label: 'crt profiler resolve', size: bytes, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
  const readable = device.createBuffer({ label: 'crt profiler read', size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
  let labels: string[] = []
  let pending: string[] = []

  return {
    timestampWrites(label) {
      if (labels.length >= MAX_PASSES) return undefined
      const index = labels.length
      labels.push(label)
      return { querySet, beginningOfPassWriteIndex: index * 2, endOfPassWriteIndex: index * 2 + 1 }
    },
    resolve(encoder) {
      encoder.resolveQuerySet(querySet, 0, labels.length * 2, resolved, 0)
      encoder.copyBufferToBuffer(resolved, 0, readable, 0, labels.length * 16)
      pending = labels
      labels = []
    },
    async read() {
      await readable.mapAsync(GPUMapMode.READ, 0, pending.length * 16)
      const times = new BigInt64Array(readable.getMappedRange(0, pending.length * 16).slice(0))
      readable.unmap()
      const at = (index: number): bigint => times[index] ?? 0n
      const passes = pending.map((label, index) => ({ label, milliseconds: Number(at(index * 2 + 1) - at(index * 2)) / 1e6 }))
      const span = pending.length === 0 ? 0 : Number(at(pending.length * 2 - 1) - at(0)) / 1e6
      return { passes, span }
    },
    dispose() {
      querySet.destroy()
      resolved.destroy()
      readable.destroy()
    },
  }
}
