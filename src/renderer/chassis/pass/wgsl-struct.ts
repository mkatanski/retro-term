/** Float offsets of the fields of a WGSL struct made only of vec4f and array<vec4f, N> members. */
export interface StructLayout {
  readonly offsets: ReadonlyMap<string, number>
  /** Total size in floats. */
  readonly size: number
}

export function vec4StructLayout(source: string, name: string): StructLayout {
  const body = new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(source)?.[1]
  if (body === undefined) throw new Error(`No struct ${name} in the shader source`)
  const offsets = new Map<string, number>()
  let cursor = 0
  for (const line of body.split('\n')) {
    const member = /^\s*(\w+): (vec4f|array<vec4f, \d+>|[^,]+),/.exec(line)
    if (member === null) continue
    const [, field = '', type = ''] = member
    const array = /^array<vec4f, (\d+)>$/.exec(type)
    if (type !== 'vec4f' && array === null) throw new Error(`Unsupported member type "${type}" in struct ${name}`)
    offsets.set(field, cursor)
    cursor += 4 * (array === null ? 1 : Number(array[1]))
  }
  return { offsets, size: cursor }
}
