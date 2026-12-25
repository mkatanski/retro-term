import { describe, expect, it } from 'vitest'
import { createOutputPacer } from './output-pacer'

/** Turns of the event loop and terminals, moved on by hand. */
function setup() {
  const turns: (() => void)[] = []
  const pacer = createOutputPacer((run) => { turns.push(run) })
  const written: string[] = []
  const channel = (name: string) => {
    const parsing: (() => void)[] = []
    const output = pacer.channel((data, parsed) => {
      written.push(`${name}${data}`)
      parsing.push(parsed)
    })
    const done: string[] = []
    return {
      output,
      done,
      write: (data: string) => { output.write(data, () => { done.push(data) }) },
      /** The terminal has parsed the next chunk it was given. */
      parse: () => { parsing.shift()?.() },
    }
  }
  const turn = (): void => { turns.shift()?.() }
  return { channel, written, turn, turns }
}

describe('createOutputPacer', () => {
  it('writes the output of the shown channel at once', () => {
    const { channel, written, turns } = setup()
    const shown = channel('a')
    shown.output.setShown(true)
    shown.write('1')
    shown.write('2')
    expect(written).toEqual(['a1', 'a2'])
    expect(turns).toHaveLength(0)
    shown.parse()
    expect(shown.done).toEqual(['1'])
  })

  it('CHAN-06 gives all channels in the background together one chunk a turn, each in its own', () => {
    const { channel, written, turn, turns } = setup()
    const [one, two] = [channel('a'), channel('b')]
    for (const data of ['1', '2', '3']) one.write(data)
    two.write('1')
    expect(written).toEqual([])
    expect(turns).toHaveLength(1)
    turn()
    expect(written).toEqual(['a1'])
    expect(turns).toHaveLength(0)
    one.parse()
    expect(one.done).toEqual(['1'])
    turn()
    expect(written).toEqual(['a1', 'b1'])
    two.parse()
    turn()
    one.parse()
    turn()
    one.parse()
    expect(written).toEqual(['a1', 'b1', 'a2', 'a3'])
    expect(turns).toHaveLength(0)
  })

  it('CHAN-03 catches up in order when a channel comes to the front', () => {
    const { channel, written, turn } = setup()
    const one = channel('a')
    for (const data of ['1', '2', '3']) one.write(data)
    turn()
    one.output.setShown(true)
    one.write('4')
    expect(written).toEqual(['a1', 'a2', 'a3', 'a4'])
  })

  it('goes on with the others when the channel whose turn it is comes to the front', () => {
    const { channel, written, turn } = setup()
    const [one, two] = [channel('a'), channel('b')]
    one.write('1')
    two.write('1')
    one.output.setShown(true)
    turn()
    expect(written).toEqual(['a1', 'b1'])
  })

  it('CHAN-05 drops the output of a closed channel and does not wait for its terminal', () => {
    const { channel, written, turn } = setup()
    const [one, two] = [channel('a'), channel('b')]
    one.write('1')
    one.write('2')
    two.write('1')
    turn()
    one.output.dispose()
    one.write('3')
    turn()
    expect(written).toEqual(['a1', 'b1'])
    one.parse()
    expect(one.done).toEqual([])
    two.parse()
    two.write('2')
    turn()
    expect(written).toEqual(['a1', 'b1', 'b2'])
  })
})
