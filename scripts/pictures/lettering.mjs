// The name of the monitor in bands of parallel strokes, as polylines for a scene (docs/api.md, element `line`).
// Lettering like this was a fashion of the seventies, and it is what a beam of light does best.

/** Steps of a quarter circle. */
const STEPS = 8

const direction = ([ax, ay], [bx, by]) => {
  const length = Math.hypot(bx - ax, by - ay)
  return [(bx - ax) / length, (by - ay) / length]
}

/** A path with round corners, moved sideways by `shift`, to the right of its direction. All its corners are right angles. */
export function band(points, radius, shift) {
  const directions = points.slice(1).map((point, index) => direction(points[index], point))
  const beside = ([x, y], [dx, dy]) => [x - dy * shift, y + dx * shift]
  const path = [beside(points[0], directions[0])]
  for (let corner = 1; corner < points.length - 1; corner += 1) {
    const [[ax, ay], [bx, by]] = [directions[corner - 1], directions[corner]]
    const [x, y] = points[corner]
    const turn = Math.sign(ax * by - ay * bx)
    const [cx, cy] = [x + (bx - ax) * radius, y + (by - ay) * radius]
    const from = Math.atan2(-turn * ax, turn * ay)
    for (let step = 0; step <= STEPS; step += 1) {
      const angle = from + (turn * Math.PI * step) / (2 * STEPS)
      path.push([cx + (radius - turn * shift) * Math.cos(angle), cy + (radius - turn * shift) * Math.sin(angle)])
    }
  }
  path.push(beside(points.at(-1), directions.at(-1)))
  return path
}

/**
 * Elements of a scene that write `word`, and how wide it is. Knows the letters of RETRO-TERM.
 * `lights` has one value for each stroke of a band, the outermost first.
 */
export function wordmark(word, { x, y, height, width, gap, step, radius, lights, stroke }) {
  const count = lights.length
  const half = ((count - 1) * step) / 2
  const shifts = lights.map((_, index) => index * step - half)
  const middle = height * 0.52
  const elements = []
  let left = x

  const line = (points, index) => {
    const placed = points.map(([px, py]) => [Number((left + px).toFixed(2)), Number((y + py).toFixed(2))])
    elements.push({ type: 'line', points: placed, light: lights[index], width: stroke })
  }
  /** `outer` says on which side of the path the bright stroke is. */
  const path = (points, outer) => shifts.forEach((shift, index) => line(band(points, radius, outer === 'left' ? shift : -shift), index))
  const across = (from, to, at) => shifts.forEach((shift, index) => line([[from, at + shift], [to, at + shift]], index))
  const down = (at) => shifts.forEach((shift, index) => line([[at + shift, 2 * half + step], [at + shift, height]], index))

  /** Each draws a letter and gives its width. */
  const letters = {
    R() {
      const right = width - half
      path([[half, height], [half, half], [right, half], [right, middle], [2 * half + step, middle]], 'left')
      shifts.forEach((shift, index) => {
        const from = width * 0.44 + shift * 1.15
        line([[from, middle + half + step], [from + width * 0.36, height]], index)
      })
      return width
    },
    E() {
      path([[width, half], [half, half], [half, height - half], [width, height - half]], 'right')
      across(2 * half + step, width * 0.86, middle)
      return width
    },
    T() {
      across(0, width, half)
      down(width / 2)
      return width
    },
    O() {
      const [right, bottom] = [width - half, height - half]
      path([[width / 2, half], [right, half], [right, bottom], [half, bottom], [half, half], [width / 2, half]], 'left')
      return width
    },
    M() {
      const wide = width * 1.18
      path([[half, height], [half, half], [wide - half, half], [wide - half, height]], 'left')
      down(wide / 2)
      return wide
    },
    '-'() {
      across(0, width * 0.42, middle)
      return width * 0.42
    },
  }

  for (const letter of word) left += letters[letter]() + gap
  return { elements, width: left - gap - x }
}
