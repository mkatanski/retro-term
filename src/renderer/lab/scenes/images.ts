import { encodePicture, PICTURE_PROTOCOLS } from '../../images/picture-encoders'
import { drawTestPicture, TEST_PICTURES } from '../../images/test-pictures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'
import { showPictures } from '../pictures'

/** Output of real programs, for a look at it: images?file=chafa shows .lab/chafa.ans. */
const recordings = import.meta.glob<string>('../../../../.lab/*.ans', { query: '?raw', import: 'default' })

/**
 * A picture between two commands, printed through the real terminal. Options besides those of settingsFromParams:
 * picture=planet|landscape|chart, protocol=iterm|kitty|sixel, size=900x600 in device px, cells=40 (width),
 * revealed=0..1 (the slow scan), scroll=8 (lines to scroll back), offset=10 (first column).
 */
const scene: LabScene = {
  async render(context) {
    const { params } = context
    const number = (name: string, fallback: number): number => Number(params.get(name) ?? fallback)
    const name = TEST_PICTURES.find((picture) => picture === params.get('picture')) ?? 'planet'
    const protocol = PICTURE_PROTOCOLS.find((known) => known === params.get('protocol')) ?? 'iterm'
    const [width = 900, height = 600] = (params.get('size') ?? '').split('x').map(Number).filter((side) => side > 0)
    const recording = recordings[`../../../../.lab/${params.get('file') ?? ''}.ans`]
    const data = await (recording?.() ?? encodePicture(protocol, drawTestPicture(name, { width, height }), number('cells', 0)))
    await showPictures(context, settingsFromParams(params), {
      output: () => `~ $ imgcat ${name}.png\r\n${' '.repeat(number('offset', 0))}${data}\r\n~ $ `,
      scroll: number('scroll', 0),
      revealed: number('revealed', 1),
    })
  },
}

export default scene
