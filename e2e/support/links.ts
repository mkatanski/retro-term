import type { Cell } from './geometry'
import type { Terminal } from './terminal'

/** What would have been opened or shown in the Finder; nothing ever is in a test. */
export const opened = (term: Terminal): Promise<string[]> => term.app.evaluate(() => [...(globalThis.retroTermMain?.desk.calls ?? ['no double'])])

export async function pointAt(term: Terminal, cell: Cell): Promise<void> {
  const { x, y } = await term.cellPoint(cell)
  await term.page.mouse.move(x, y)
}

export async function commandClick(term: Terminal, cell: Cell): Promise<void> {
  await term.page.keyboard.down('Meta')
  await term.clickCell(cell)
  await term.page.keyboard.up('Meta')
}

/** The shape of the pointer over the glass. */
export const pointerShape = (term: Terminal): Promise<string> => term.surface.evaluate((element) => getComputedStyle(element).cursor)

/** A command that prints text as a link to somewhere (OSC 8). */
export const printLink = (target: string, text: string): string => `printf '\\e]8;;%s\\a%s\\e]8;;\\a\\n' '${target}' '${text}'`
