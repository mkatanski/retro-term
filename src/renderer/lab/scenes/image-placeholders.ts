import { numberMark } from '../../images/diacritics'
import { encodeKitty } from '../../images/picture-encoders'
import { drawTestPicture } from '../../images/test-pictures'
import { PLACEHOLDER } from '../../terminal'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'
import { showPictures } from '../pictures'

const COLS = 36
const ROWS = 14
const ID = 42

/** The cells of the picture from one column to another, as a program prints them that knows nothing of pictures. */
const row = (index: number, from: number, to: number): string =>
  `\x1b[38;5;${ID}m${Array.from({ length: to - from }, (_, col) => PLACEHOLDER + numberMark(index) + numberMark(from + col)).join('')}\x1b[39m`

/**
 * A picture that the text shows (IMG-10), as in two panes of tmux: all of it on the left, a part of it on the right, with
 * a window of text over its middle. Another one follows it (IMG-09). Options: see settingsFromParams.
 */
const scene: LabScene = {
  async render(context) {
    const pixels = (name: 'landscape' | 'planet', width: number, height: number): ImageData => {
      const image = drawTestPicture(name, { width, height }).getContext('2d')?.getImageData(0, 0, width, height)
      if (image === undefined) throw new Error('No canvas to read')
      return image
    }
    const picture = encodeKitty(pixels('landscape', 900, 600), `a=T,U=1,i=${ID},c=${COLS},r=${ROWS},q=2`)
    const follower = encodeKitty(pixels('planet', 300, 200), `a=T,i=7,P=${ID},H=${COLS - 9},V=${ROWS - 3},c=8,q=2`)
    const lines = Array.from({ length: ROWS }, (_, index) => {
      const left = index >= 5 && index < 8 ? `${row(index, 0, 8)}\x1b[44m ${['A window of text  ', 'in front of it,   ', 'as programs do    '][index - 5] ?? ''} \x1b[49m${row(index, 28, COLS)}` : row(index, 0, COLS)
      return `${left} | ${row(index, 10, 30)}`
    })
    await showPictures(context, settingsFromParams(context.params), {
      output: () => `~ $ tmux\r\n${picture}${follower}${lines.join('\r\n')}\r\n[0] 0:view*`,
    })
  },
}

export default scene
