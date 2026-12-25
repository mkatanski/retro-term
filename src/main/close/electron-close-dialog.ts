import { dialog, type BrowserWindow } from 'electron'
import type { CloseDialog } from './close-guard'
import { closeQuestion } from './close-question'

const BUTTONS = ['Close', 'Cancel']

/** A sheet of the window. A dialog without a window would stop the main process, and with it every shell. */
export const electronCloseDialog = (window: BrowserWindow): CloseDialog => ({
  async ask(jobs) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: 'Close Retro-Term?',
      detail: closeQuestion(jobs),
      buttons: BUTTONS,
      defaultId: 0,
      cancelId: 1,
    })
    // Anything else means that the sheet has gone without an answer.
    return response === 0
  },
})
