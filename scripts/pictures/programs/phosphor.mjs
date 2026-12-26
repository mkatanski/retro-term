// The name of a phosphor, in large letters. On the colour tube each has a colour of its own.
import { openTube, write } from './tube.mjs'

const { options } = await openTube('phosphor')
const colours = [91, 93, 92, 96, 95]
const name = options.phosphor === 'color' ? [...'COLOR'].map((letter, index) => `\x1b[${colours[index]}m${letter}`).join('') : options.phosphor.toUpperCase()
write(1, 1, `${name}\x1b[0m`)
write(3, 1, '> ')
process.stdout.write('\x1b[?25h\x1b[2 q')
