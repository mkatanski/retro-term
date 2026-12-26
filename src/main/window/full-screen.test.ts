import { describe, expect, it } from 'vitest'
import { FullScreenReporter } from './full-screen'

describe('APP-15 FullScreenReporter', () => {
  const setup = () => {
    const mac = { on: false }
    const sent: boolean[] = []
    return { mac, sent, reporter: new FullScreenReporter({ read: () => mac.on, send: (on) => sent.push(on) }) }
  }

  it('speaks once for each change', () => {
    const { mac, sent, reporter } = setup()
    reporter.look()
    expect(sent).toEqual([])
    mac.on = true
    reporter.look()
    reporter.look()
    reporter.changed(true)
    expect(sent).toEqual([true])
  })

  it('believes the event, within which Electron still answers as before', () => {
    const { mac, sent, reporter } = setup()
    mac.on = true
    reporter.look()
    reporter.changed(false)
    mac.on = false
    reporter.look()
    expect(sent).toEqual([true, false])
  })

  it('tells a page that has been loaded anew in any case', () => {
    const { mac, sent, reporter } = setup()
    reporter.announce()
    mac.on = true
    reporter.announce()
    expect(sent).toEqual([false, true])
  })
})
