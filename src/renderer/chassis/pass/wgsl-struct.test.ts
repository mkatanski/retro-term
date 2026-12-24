import { describe, expect, it } from 'vitest'
import { vec4StructLayout } from './wgsl-struct'

const SOURCE = `
struct Other { a: vec4f, }
struct Sample {
  first: vec4f,                // a comment, with a comma
  many: array<vec4f, 3>,
  last: vec4f,
}
`

describe('vec4StructLayout', () => {
  it('lays vec4f members and arrays of them out one after another, in floats', () => {
    const { offsets, size } = vec4StructLayout(SOURCE, 'Sample')
    expect([...offsets]).toEqual([['first', 0], ['many', 4], ['last', 16]])
    expect(size).toBe(20)
  })

  it('refuses member types whose alignment it does not know, and unknown structs', () => {
    expect(() => vec4StructLayout('struct Bad {\n  a: f32,\n}', 'Bad')).toThrow(/Unsupported member type "f32"/)
    expect(() => vec4StructLayout(SOURCE, 'Missing')).toThrow(/No struct Missing/)
  })
})
