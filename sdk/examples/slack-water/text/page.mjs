// A sheet to write on, as large as the window. The other files of this folder each write their part of it.
import { HOUR } from '../harbour/rules.mjs'

/** What does not fit is cut off, so a page is never larger than the window. */
export function createPage(columns, rows) {
  // Each has its letter and its look.
  const cells = Array.from({ length: rows }, () => Array(columns).fill([' ', ' ']))
  return {
    /** `look` is ' ' as it is, 'b' bold or 'i' inverse. There are no colours, and nothing is told by the look alone. */
    put(row, column, string, look = ' ') {
      ;[...string].forEach((letter, index) => {
        if (cells[row]?.[column + index]) cells[row][column + index] = [letter, look]
      })
    },
    /** Each line has a text and, letter for letter, a look. */
    lines: () => cells.map((row) => ({ text: row.map(([letter]) => letter).join(''), look: row.map(([, look]) => look).join('') })),
  }
}

/** Selected ships are bold, those in danger inverse. */
export function lookOf({ world, selected }, letter) {
  if (world.warnings.some(({ ships }) => ships.includes(letter))) return 'i'
  return letter === selected ? 'b' : ' '
}

/** On the radar capital letters are ships, and small ones are where they want to go. */
export const goalLetter = ({ letter }) => letter.toLowerCase()

/** 74 minutes are 1:14. */
export const hours = (minutes) => `${Math.floor(minutes / HOUR)}:${String(minutes % HOUR).padStart(2, '0')}`

/** What the clock says in a sweep: the watch begins at 01:00. */
export const clock = (sweep) => `0${hours(HOUR + sweep)}`
