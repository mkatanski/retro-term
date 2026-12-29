// pnpm pictures [name ...]
// Takes the pictures of the README and of docs/manual.md. All of them are the app itself, as built by `pnpm build`, in a
// hidden window: what is on the tube was drawn there by the programs in programs/ or by an example of the sdk.
// Needs cwebp and img2webp (brew install webp), ImageMagick and ffmpeg.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { displayToContent } from '../../src/renderer/gpu/crt-geometry.ts'
import { HOST, startSshServer } from '../remote/ssh-server.mjs'
import { FAR_FILES } from '../remote/stage.mjs'
import { run, withMonitor } from './monitor.mjs'

const root = resolve(import.meta.dirname, '../..')
const assets = join(root, '.github/assets')
const screenshots = join(root, 'docs/screenshots')

/** What the tube says about each control, from the outside to the middle, a row lower each time. */
const LEFT = ['BRIGHTNESS', 'GLOW', 'INTERFERENCE', 'POWER', 'OUTPUT', 'THE LAST COMMAND FAILED', 'A CHANNEL CALLS YOU']
const RIGHT = ['SOUND', 'CHANNELS 1 TO 8', 'PHOSPHOR']
const FIRST_ROW = 2
/** Room between the lines and the edge of the text area, beyond which nothing is drawn. */
const MARGIN = 5

/** Lines from the labels to the edge of the text area that ends next to the control, as seen through the curved glass. */
function panelOf({ layout, metrics, curvature, sag }) {
  const { screen, plate, knobs, leds, keys, phosphorSwitch, channelSwitch, speaker } = layout
  const bottom = metrics.rows * metrics.cellHeight - MARGIN
  const middleOf = (row) => (row + 0.5) * metrics.cellHeight
  /** Where in the text area something has to be, to be seen at `x` of the window. */
  const under = (x, y) => {
    const point = displayToContent({ x: (x - screen.x) / screen.width, y: (metrics.originY + y) / screen.height }, curvature, sag)
    return point.x * screen.width - metrics.originX
  }
  // The first knob is further left than the text area: its line stands as near as a straight one can.
  let leftmost = screen.x + metrics.originX
  while (under(leftmost, bottom) < MARGIN) leftmost += 1
  /** Bent the other way than the glass bends it, so that it looks straight. */
  const upright = (x, from, to) => Array.from({ length: 9 }, (_, step) => {
    const y = from + ((to - from) * step) / 8
    return [under(x, y), y]
  })
  const lead = (text, wanted, row, side, end = bottom) => {
    const x = Math.max(leftmost, wanted)
    const y = middleOf(row)
    return { text, row, side, points: [[under(x, y) + (side === 'left' ? 14 : -14), y], ...upright(x, y, end)] }
  }
  const last = keys.at(-1)
  const keysRow = FIRST_ROW + LEFT.length + 1
  const bracket = middleOf(keysRow + 1)
  return {
    leads: [
      lead('SETTINGS', plate.x + plate.width / 2, 0, 'left', MARGIN),
      ...[...knobs, ...leds].map(({ cx }, index) => lead(LEFT[index], cx, FIRST_ROW + index, 'left')),
      ...[speaker.x + speaker.width / 2, channelSwitch.knob.cx, phosphorSwitch.knob.cx].map((x, index) => lead(RIGHT[index], x, FIRST_ROW + index, 'right')),
    ],
    keys: {
      text: 'FIVE KEYS OF YOUR OWN',
      row: keysRow,
      points: [[under(keys[0].x, bottom), bottom], [under(keys[0].x, bracket), bracket], [under(last.x + last.width, bracket), bracket], [under(last.x + last.width, bottom), bottom]],
    },
  }
}

const PHOSPHORS = ['color', 'ice', 'green', 'amber', 'p7']

const DEMO_FILES = {
  '.vimrc': 'syntax on\nset number noswapfile nobackup viminfo= laststatus=0\n',
  'aerial.py': `from receiver import listen

THRESHOLD = 0.4

for hour, signal in listen("north"):
    if signal.strength > THRESHOLD:
        print(f"{hour:02}:00  {signal.bearing:03}  {signal.text}")
`,
}

const pictures = {
  header: () => withMonitor({ size: [1200, 440], settings: { chassisSize: 0.6 } }, async (monitor) => {
    await monitor.draw('header')
    await monitor.photograph(join(assets, 'header.webp'))
  }),

  panel: () => withMonitor({ size: [1200, 680] }, async (monitor) => {
    await monitor.draw('panel', panelOf(await monitor.stats()))
    await monitor.photograph(join(assets, 'panel.webp'))
  }),

  async phosphors() {
    for (const phosphor of PHOSPHORS) {
      await withMonitor({ size: [320, 250], settings: { phosphor, compact: true, chassisSize: 0.6, fontSize: 50 } }, async (monitor) => {
        await monitor.draw('phosphor', { phosphor })
        await monitor.photograph(join(assets, `phosphor-${phosphor}.webp`))
      })
    }
  },

  // Self test, a file in vim, the phosphor switch, a program that draws, and the coil. Every large change of light is
  // more than a second away from the next one.
  demo: () => withMonitor({ size: [1100, 700], settings: { chassisSize: 0.85 }, files: DEMO_FILES, boot: true }, async (monitor) => {
    const { page, wait } = monitor
    const film = await monitor.film()
    await page.waitForSelector('html[data-screen=terminal][data-state=running]')
    await wait(1_200)
    await monitor.type('vim aerial.py', 55)
    await wait(1_300)
    await page.keyboard.type('6GA', { delay: 120 })
    await page.keyboard.type('  # the roof hums again', { delay: 45 })
    await wait(700)
    await page.keyboard.press('Escape')
    await monitor.type(':x', 120)
    await wait(700)
    await page.getByTestId('phosphor-green').click()
    await wait(1_500)
    await monitor.type('node sdk/examples/sonar.mjs', 35)
    await wait(4_500)
    await monitor.photograph(join(assets, 'demo-still.webp'))
    await wait(500)
    await page.keyboard.press('Control+c')
    await wait(1_300)
    await page.getByTestId('phosphor-amber').click()
    await wait(1_500)
    await page.getByTestId('key-4').click()
    await wait(2_600)
    await film.save(join(assets, 'demo.webp'), { from: 1.2, fps: 12, width: 1100, quality: 80 })
  }),

  sonar: () => withMonitor({ size: [1200, 700], settings: { phosphor: 'green' } }, async (monitor) => {
    await monitor.type('node sdk/examples/sonar.mjs')
    await monitor.wait(9_000)
    await monitor.photograph(join(assets, 'sonar.webp'))
  }),

  // The example game, at its own pace. In this night the radar is full when the first warning comes, after a minute and a half.
  // One of the two ships is told to give way. The picture is taken before the next sweep, when the glass is clear again and the
  // rings around the two, which blink once a second, are lit.
  'slack-water': () => withMonitor({ size: [960, 840], settings: { chassisSize: 0.6 } }, async (monitor) => {
    const { page, wait } = monitor
    const isWritten = (text, timeout) => page.getByRole('log').filter({ hasText: text }).waitFor({ state: 'attached', timeout })
    await monitor.type('node sdk/examples/slack-water/main.mjs --seed 41131')
    await isWritten('ENTER: YOUR WATCH BEGINS', 15_000)
    await page.keyboard.press('Enter')
    await isWritten('! W AND O PASS', 150_000)
    await page.keyboard.press('w')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await wait(3_100)
    await monitor.photograph(join(assets, 'slack-water.webp'))
  }),

  // With everything as it comes: a dot would mark each row that is not.
  settings: () => withMonitor({ size: [1200, 800], settings: { interference: 0.25, burnIn: 0.35, idleMinutes: 5 } }, async (monitor) => {
    await monitor.page.getByRole('button', { name: 'Settings', exact: true }).click()
    await monitor.wait(2_500)
    await monitor.photograph(join(screenshots, 'settings.webp'))
  }),

  palette: () => withMonitor({ size: [1200, 800], files: DEMO_FILES }, async (monitor) => {
    await monitor.type('cat aerial.py')
    await monitor.menu('Command Palette')
    await monitor.wait(500)
    await monitor.page.keyboard.type('co')
    await monitor.wait(2_500)
    await monitor.photograph(join(screenshots, 'palette.webp'))
  }),

  // The example game on a server, before the player has said anything. The ssh is a real one, to an sshd on this Mac.
  async question() {
    const folder = mkdtempSync(join(tmpdir(), 'retro-term-far-'))
    const far = await startSshServer({ folder, files: FAR_FILES })
    try {
      await withMonitor({ size: [960, 840], settings: { chassisSize: 0.6 } }, async (monitor) => {
        const { page, wait } = monitor
        const isWritten = (text) => page.getByRole('log').filter({ hasText: text }).waitFor({ state: 'attached', timeout: 20_000 })
        await monitor.rename(far.name, 'ada@harbour.example')
        await monitor.type(`ssh -F ${far.config} ${HOST}`)
        await isWritten('far>')
        await monitor.type(`${process.execPath} ${join(root, 'sdk/examples/slack-water/main.mjs')} --seed 4711`)
        await isWritten('ENTER: YOUR WATCH BEGINS')
        await page.keyboard.press('Enter')
        await page.getByRole('alertdialog').filter({ hasText: 'ada@harbour.example asks for the monitor' }).waitFor()
        await wait(3_000)
        await monitor.photograph(join(screenshots, 'question.webp'))
      })
    } finally {
      await far.stop()
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
    }
  },

  'signal-path': () => withMonitor({ size: [1200, 580], settings: { phosphor: 'ice', compact: true, chassisSize: 0.75 } }, async (monitor) => {
    await monitor.draw('signal-path')
    await monitor.photograph(join(assets, 'signal-path.webp'))
  }),

  // For the settings of the repository. GitHub takes no WebP there, and no transparency.
  'social-preview': () => withMonitor({ size: [1280, 640], settings: { chassisSize: 0.75 } }, async (monitor) => {
    const file = join(assets, 'social-preview.png')
    await monitor.draw('header', { height: 176, step: 9, radius: 21, stroke: 2.8 })
    await monitor.photograph(file)
    run('magick', [file, '-background', '#14120e', '-flatten', '-resize', '1280x640', file])
  }),
}

const names = process.argv.slice(2)
const unknown = names.filter((name) => !Object.hasOwn(pictures, name))
if (unknown.length > 0) {
  console.error(`No picture is called ${unknown.join(', ')}. There are: ${Object.keys(pictures).join(', ')}`)
  process.exit(2)
}
mkdirSync(assets, { recursive: true })
mkdirSync(screenshots, { recursive: true })
for (const name of names.length > 0 ? names : Object.keys(pictures)) {
  await pictures[name]()
  console.log(`took ${name}`)
}
