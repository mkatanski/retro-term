const REPORT_START = '\x1b[M'
/** The start and three bytes: button, column and row, each offset by 32. */
const REPORT_LENGTH = 6

const isReport = (text: string): boolean =>
  text.length === REPORT_LENGTH && text.startsWith(REPORT_START) && /^[\x20-\xff]{3}$/.test(text.slice(REPORT_START.length))

function isMouseReports(data: string): boolean {
  if (data === '' || data.length % REPORT_LENGTH !== 0 || !data.startsWith(REPORT_START)) return false
  for (let start = 0; start < data.length; start += REPORT_LENGTH) {
    if (!isReport(data.slice(start, start + REPORT_LENGTH))) return false
  }
  return true
}

/**
 * What is written to the PTY for a string from the renderer. Everything is text and goes out as UTF-8, except mouse
 * reports in the encoding of X10: they hold plain bytes, and beyond column 95 UTF-8 would turn one into two (INPUT-09).
 */
export const encodePtyInput = (data: string): string | Buffer => (isMouseReports(data) ? Buffer.from(data, 'latin1') : data)
