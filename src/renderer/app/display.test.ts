import { describe, expect, it, vi } from 'vitest'
import { createDisplay, type DisplayDevice } from './display'

interface FakeDevice extends DisplayDevice {
  lose(): void
  readonly dispose: ReturnType<typeof vi.fn<() => void>>
}

function createDevice(): FakeDevice {
  let lose: (reason: string) => void = () => undefined
  const lost = new Promise<string>((resolve) => { lose = resolve })
  return { lost, lose: () => { lose('driver reset') }, dispose: vi.fn<() => void>() }
}

/** `script` says which attempts to create a device fail; the last entry repeats. */
function setup(script: readonly ('works' | 'fails')[]) {
  let time = 0
  let timers: { readonly at: number; readonly run: () => void }[] = []
  const devices: FakeDevice[] = []
  let attempts = 0
  const onReady = vi.fn<(device: FakeDevice) => void>()
  const onError = vi.fn<(message: string) => void>()
  const display = createDisplay<FakeDevice>({
    create: () => {
      const outcome = script[Math.min(attempts, script.length - 1)]
      attempts += 1
      if (outcome === 'fails') return Promise.reject(new Error('No GPU adapter found'))
      const device = createDevice()
      devices.push(device)
      return Promise.resolve(device)
    },
    now: () => time,
    later: (run, seconds) => {
      timers.push({ at: time + seconds, run })
      return () => undefined
    },
    onReady,
    onError,
  })
  const settle = async (): Promise<void> => {
    for (let round = 0; round < 10; round += 1) await Promise.resolve()
  }
  const advance = async (seconds: number): Promise<void> => {
    for (const end = time + seconds; time < end - 1e-9;) {
      time += 0.05
      const due = timers.filter((timer) => timer.at <= time)
      timers = timers.filter((timer) => timer.at > time)
      due.forEach((timer) => { timer.run() })
      await settle()
    }
  }
  return { display, devices, onReady, onError, advance, settle, attempts: () => attempts }
}

describe('createDisplay', () => {
  it('hands over the device', async () => {
    const { display, devices, onReady } = setup(['works'])
    await display.start()
    expect(onReady).toHaveBeenCalledExactlyOnceWith(devices[0])
    expect(display.device).toBe(devices[0])
  })

  it('APP-07 reports at once when the machine has no adapter, and tries again when asked', async () => {
    const { display, onError, onReady } = setup(['fails', 'works'])
    await display.start()
    expect(onError).toHaveBeenCalledExactlyOnceWith('No GPU adapter found')
    expect(display.device).toBeNull()
    await display.start()
    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('APP-07 builds everything anew after the device is lost', async () => {
    const { display, devices, onReady, onError, advance } = setup(['works'])
    await display.start()
    await advance(60)
    devices[0]?.lose()
    await advance(0.1)
    expect(devices[0]?.dispose).toHaveBeenCalled()
    expect(onReady).toHaveBeenCalledTimes(2)
    expect(display.device).toBe(devices[1])
    expect(onError).not.toHaveBeenCalled()
  })

  it('APP-07 has no device to draw with while it rebuilds', async () => {
    const { display, devices, advance, settle } = setup(['works', 'fails', 'works'])
    await display.start()
    devices[0]?.lose()
    await settle()
    expect(display.device).toBeNull()
    await advance(1)
    expect(display.device).toBe(devices[1])
  })

  it('APP-07 gives up after three failed rebuilds, within 3 s', async () => {
    const { display, devices, onError, advance, attempts } = setup(['works', 'fails'])
    await display.start()
    devices[0]?.lose()
    await advance(3)
    expect(attempts()).toBe(4)
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('APP-07 a device that is lost again and again counts as failed', async () => {
    const { display, devices, onError, advance } = setup(['works'])
    await display.start()
    for (let round = 0; round < 10; round += 1) {
      devices.at(-1)?.lose()
      await advance(1.5)
    }
    expect(onError).toHaveBeenCalled()
    expect(devices.length).toBeLessThanOrEqual(4)
  })

  it('APP-07 losses that are far apart never add up', async () => {
    const { display, devices, onError, advance } = setup(['works'])
    await display.start()
    for (let round = 0; round < 6; round += 1) {
      await advance(30)
      devices.at(-1)?.lose()
      await advance(1)
    }
    expect(onError).not.toHaveBeenCalled()
    expect(devices).toHaveLength(7)
  })

  it('APP-07 builds one device however often Retry is pressed', async () => {
    const { display, devices, onReady, attempts } = setup(['fails', 'works'])
    await display.start()
    await Promise.all([display.start(), display.start(), display.start()])
    expect(attempts()).toBe(2)
    expect(devices).toHaveLength(1)
    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('APP-07 disposes of a device that a new one replaces', async () => {
    const { display, devices } = setup(['works'])
    await display.start()
    await display.start()
    expect(display.device).toBe(devices.at(-1))
    expect(devices.slice(0, -1).every((device) => device.dispose.mock.calls.length > 0)).toBe(true)
  })
})
