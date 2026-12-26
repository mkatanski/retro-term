import { describe, expect, it } from 'vitest'
import { createCallNotice } from './call-notice'

describe('CALL-07 a call where no lamp can be seen', () => {
  const setup = () => {
    const said: string[] = []
    return { said, notice: createCallNotice((text) => said.push(text)) }
  }

  it('names the channel once, and says nothing about why it calls', () => {
    const { said, notice } = setup()
    notice.look([], false)
    notice.look([2], false)
    notice.look([2], false)
    notice.look([2, 5], false)
    expect(said).toEqual(['CHANNEL 2 CALLS', 'CHANNEL 5 CALLS'])
    notice.look([], false)
    notice.look([2], false)
    expect(said).toHaveLength(3)
  })

  it('is silent while the lamps can be seen, also about calls that are older than that', () => {
    const { said, notice } = setup()
    notice.look([3], true)
    notice.look([3], false)
    expect(said).toEqual([])
  })

  it('names all that begin at the same time', () => {
    const { said, notice } = setup()
    notice.look([4, 1], false)
    expect(said).toEqual(['CHANNELS 1 4 CALL'])
  })
})
