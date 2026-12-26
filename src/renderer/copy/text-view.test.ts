import { describe, expect, it } from 'vitest'
import { createTestSession } from '../terminal/testing'
import { Stand } from './stand'

/** 40 lines on a screen of 10 rows, of which the last is covered. */
async function setup() {
  const test = createTestSession(20, 10, 100)
  await test.feed(Array.from({ length: 40 }, (_, index) => `row ${index}`).join('\r\n'))
  const { active } = test.session.engine.buffer
  const open = (): Stand => new Stand(test.session, 1)
  const more = async (stand: Stand): Promise<void> => {
    await test.feed('\r\nmore'.repeat(5))
    stand.update()
  }
  return { ...test, open, more, top: () => active.viewportY, bottom: () => active.baseY }
}

describe('SEL-01 the view of copy mode', () => {
  it('follows a line by as little as it takes, and lifts the text at the bottom', async () => {
    const { view } = (await setup()).open()
    view.follow(39)
    expect([view.firstLine, view.lift]).toEqual([31, 1])
    view.follow(31)
    expect(view.firstLine).toBe(31)
    view.follow(20)
    expect([view.firstLine, view.lift]).toEqual([20, 0])
    view.follow(30)
    expect(view.firstLine).toBe(22)
    view.scroll(-100)
    expect(view.firstLine).toBe(0)
  })

  it('stays on its lines while output arrives, once it is held', async () => {
    const { open, more, top } = await setup()
    const stand = open()
    stand.view.follow(39)
    stand.view.hold()
    await more(stand)
    expect([stand.view.firstLine, stand.view.lift, top()]).toEqual([31, 0, 31])
    stand.view.scroll(-3)
    await more(stand)
    expect(stand.view.firstLine).toBe(28)
  })

  it('follows the output again afterwards, unless the user has gone to older lines', async () => {
    const { open, more, top, bottom, session } = await setup()
    const stand = open()
    stand.view.hold()
    await more(stand)
    stand.view.leave()
    expect(top()).toBe(bottom())
    const other = open()
    other.view.hold()
    other.view.scroll(-6)
    other.view.leave()
    expect(top()).toBe(bottom() - 6)
    session.scrollToBottom()
  })

  it('goes back to the last place that was saved', async () => {
    const { open, top, bottom } = await setup()
    const { view } = open()
    view.hold()
    view.follow(12)
    view.save()
    view.reveal({ startLine: 2, endLine: 2 })
    view.restore()
    expect(top()).toBe(12)
    view.scroll(100)
    view.save()
    view.follow(3)
    view.restore()
    expect(top()).toBe(bottom())
  })
})
