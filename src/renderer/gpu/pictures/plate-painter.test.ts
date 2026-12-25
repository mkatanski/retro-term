import { describe, expect, it } from 'vitest'
import { scissorOf } from './plate-painter'

const SURFACE = { width: 200, height: 100, dpr: 2 }

describe('scissorOf', () => {
  it('SCENE-02 is the area in device px', () => {
    expect(scissorOf({ x: 10, y: 5.2, width: 20.1, height: 10 }, SURFACE)).toEqual({ x: 20, y: 10, width: 40, height: 20 })
  })

  it('never reaches beyond the texture, which would be an error', () => {
    expect(scissorOf({ x: -10, y: 40, width: 500, height: 500 }, SURFACE)).toEqual({ x: 0, y: 80, width: 200, height: 20 })
    expect(scissorOf({ x: 500, y: 500, width: 10, height: 10 }, SURFACE)).toEqual({ x: 200, y: 100, width: 0, height: 0 })
  })
})
