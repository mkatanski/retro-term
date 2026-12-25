import type { ShellList } from '../../src/shared/ipc'
import type { Terminal } from './terminal'

/** Three shells, whatever this Mac has. */
export const SOME_SHELLS: ShellList = {
  system: '/bin/zsh',
  shells: [
    { path: '/bin/zsh', name: 'zsh', integrated: true },
    { path: '/bin/bash', name: 'bash', integrated: true },
    { path: '/bin/dash', name: 'dash', integrated: false },
  ],
}

/** From now on the monitor finds these shells. The settings ask when they open. */
export async function pretendShells(term: Terminal, shells: ShellList): Promise<void> {
  await term.app.evaluate(({ ipcMain }, list) => {
    ipcMain.removeHandler('shells:list')
    ipcMain.handle('shells:list', () => list)
  }, shells)
}
