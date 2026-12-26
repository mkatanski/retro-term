import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChassisForm } from '../chassis/layout'
import { createAwaitedForm, WAIT_SECONDS, type AwaitedForm } from './awaited-form'

describe('APP-14 the form of the chassis comes with the size of the window', () => {
  let wanted: ChassisForm
  let run: (() => void) | null
  let form: AwaitedForm
  const onChange = vi.fn()

  beforeEach(() => {
    onChange.mockReset()
    wanted = { mode: 'housing', size: 1 }
    run = null
    form = createAwaitedForm({
      wanted: () => wanted, onChange,
      later: (next, seconds) => {
        expect(seconds).toBe(WAIT_SECONDS)
        run = next
        return () => { run = null }
      },
    })
  })

  it('waits for the window when the housing comes off, so that no shell hears of a size in between', () => {
    wanted = { mode: 'compact', size: 1 }
    expect(form.read()).toEqual({ mode: 'housing', size: 1 })
    expect(form.read()).toEqual({ mode: 'housing', size: 1 })
    form.windowResized()
    expect(form.read()).toEqual(wanted)
    expect(run).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does not wait for ever: a window that fills the desktop stays as it is', () => {
    wanted = { mode: 'compact', size: 1 }
    form.read()
    run?.()
    expect(onChange).toHaveBeenCalledOnce()
    expect(form.read()).toEqual(wanted)
  })

  it('forgets about it when it was undone meanwhile', () => {
    wanted = { mode: 'compact', size: 1 }
    form.read()
    wanted = { mode: 'housing', size: 1 }
    form.read()
    expect(run).toBeNull()
    wanted = { mode: 'full-screen', size: 1 }
    expect(form.read().mode).toBe('housing')
  })

  it('CHASSIS-09 takes another size at once', () => {
    wanted = { mode: 'housing', size: 1.3 }
    expect(form.read()).toEqual(wanted)
    expect(run).toBeNull()
  })
})
