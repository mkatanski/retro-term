// The real app in a hidden window, with a home folder of its own, to take pictures of. It starts the way the e2e tests start it.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { appEnv, createDirs, removeDirs, startApp } from '../../e2e/support/app.ts'

const root = resolve(import.meta.dirname, '../..')
/** Long enough for the afterglow and for the lines on the glass that tell of a change. */
const SETTLED = 2_500

/** Nothing in a picture that tells about the Mac it was taken on: no folder, no user, no colours of `ls`. */
const ZSHRC = `PROMPT='ready> '
PROMPT_EOL_MARK=''
unset HISTFILE
unsetopt BEEP
export CLICOLOR=0 LANG=en_US.UTF-8
cd "$HOME"
`

export const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'] })

/** Gives `use` a folder of its own, which is gone afterwards. */
async function inWorkFolder(use) {
  const work = mkdtempSync(join(tmpdir(), 'retro-term-picture-'))
  try {
    return await use(work)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** Runs in the page: films the canvas until `stopFilm`, which gives the film as base64. */
function startFilm() {
  const { document, MediaRecorder, Blob, btoa } = globalThis
  const recorder = new MediaRecorder(document.querySelector('canvas').captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 60e6 })
  const parts = []
  recorder.addEventListener('dataavailable', ({ data }) => parts.push(data))
  globalThis.stopFilm = () => new Promise((resolve) => {
    recorder.addEventListener('stop', async () => {
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
      let text = ''
      for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
      resolve(btoa(text))
    })
    recorder.stop()
  })
  recorder.start(1000)
}

/** Runs `use` with the monitor, and closes it whatever happens. `size` is that of the window in CSS px. */
export async function withMonitor({ size, settings = {}, files = {}, boot = false }, use) {
  const dirs = await createDirs({ '.zshrc': ZSHRC, ...files })
  writeFileSync(join(dirs.userData, 'settings.json'), JSON.stringify({ interference: 0.1, burnIn: 0, idleMinutes: 0, ...settings }))
  // The examples find the client beside them, as in the repository.
  cpSync(resolve(root, 'sdk'), join(dirs.home, 'sdk'), { recursive: true })
  cpSync(import.meta.dirname, join(dirs.home, 'scripts/pictures'), { recursive: true })
  const { app, page, errors, close } = await startApp(appEnv(dirs, boot ? { RETRO_TERM_BOOT: '1' } : {}))

  const wait = (ms) => page.waitForTimeout(ms)
  const monitor = {
    page,
    wait,
    stats: () => page.evaluate('window.retroTermTest.stats()'),
    async type(text, delay = 0) {
      await page.keyboard.type(text, { delay })
      await page.keyboard.press('Enter')
    },
    /** Chooses a command of the menu. Keys that a program makes up never get as far as the menu. */
    menu: (label) => app.evaluate(({ Menu, BrowserWindow }, wanted) => {
      const item = Menu.getApplicationMenu().items.flatMap(({ submenu }) => submenu?.items ?? []).find((each) => each.label === wanted)
      const [window] = BrowserWindow.getAllWindows()
      item.click({}, window, window.webContents)
    }, label),
    /** The page gets to see another name of a server than the real one, which would tell whose Mac this is. */
    rename: (from, to) => app.evaluate(({ BrowserWindow }, [real, other]) => {
      const { webContents } = BrowserWindow.getAllWindows()[0]
      const send = webContents.send.bind(webContents)
      webContents.send = (channel, ...values) => { send(channel, ...JSON.parse(JSON.stringify(values).replaceAll(real, other))) }
    }, [from, to]),
    /** Starts one of the programs in programs/, which draws on the tube, and waits until the picture is steady. */
    async draw(program, options = {}) {
      await page.keyboard.type(`clear; node scripts/pictures/programs/${program}.mjs '${JSON.stringify(options)}'`)
      await page.keyboard.press('Enter')
      await wait(SETTLED)
    },
    photograph: (file, { quality = 90 } = {}) => inWorkFolder(async (work) => {
      const shot = join(work, 'shot.png')
      await page.screenshot({ path: shot, omitBackground: true })
      if (file.endsWith('.webp')) run('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-alpha_q', '100', shot, '-o', file])
      else cpSync(shot, file)
    }),
    /** Films the monitor from now on. A film knows no transparency, so the shape of the monitor is cut out afterwards. */
    async film() {
      await page.evaluate(startFilm)
      return {
        /** `from`: seconds to leave out at the beginning, while the tube is still dark. */
        save: (file, { from, fps, width, quality }) => inWorkFolder(async (work) => {
          const [film, shape, frames] = ['film.webm', 'shape.png', 'frames'].map((name) => join(work, name))
          writeFileSync(film, Buffer.from(await page.evaluate('globalThis.stopFilm()'), 'base64'))
          await page.screenshot({ path: shape, omitBackground: true })
          mkdirSync(frames)
          const scale = `scale=${width}:-2:flags=area`
          run('ffmpeg', [
            '-v', 'error', '-ss', String(from), '-i', film, '-loop', '1', '-i', shape,
            '-filter_complex', `[0:v]fps=${fps},${scale},format=rgb24[picture];[1:v]${scale},format=rgba,alphaextract[shape];[picture][shape]alphamerge=shortest=1`,
            '-fps_mode', 'passthrough', join(frames, '%04d.png'),
          ])
          const every = readdirSync(frames).sort().flatMap((name) => ['-d', String(Math.round(1000 / fps)), '-lossy', '-q', String(quality), '-m', '4', join(frames, name)])
          run('img2webp', ['-loop', '0', '-kmax', '24', ...every, '-o', file])
        }),
      }
    },
  }

  try {
    await app.evaluate(({ BrowserWindow }, [width, height]) => {
      const [window] = BrowserWindow.getAllWindows()
      // A picture may be flatter than any window that a user can work in.
      window.setMinimumSize(100, 100)
      window.setContentSize(width, height)
    }, size)
    if (!boot) {
      await page.waitForSelector('html[data-state=running]')
      await wait(700)
    }
    await use(monitor)
    if (errors.size > 0) throw new Error(`The app reported errors:\n${[...errors].join('\n')}`)
  } finally {
    await close()
    await removeDirs(dirs)
  }
}
