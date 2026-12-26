// Reads pages of the game in tests.
export const texts = (lines) => lines.map(({ text }) => text)
export const textOf = (lines) => texts(lines).join('\n')

/** What is wrong with the shape of a page: it has to fill the window exactly. That nothing was cut off for it is not to be seen here. */
export function flaws(lines, columns, rows) {
  const wrong = lines.length === rows ? [] : [`${lines.length} lines instead of ${rows}`]
  lines.forEach(({ text, look }, row) => {
    if (text.length !== columns || look.length !== columns) wrong.push(`line ${row} is ${text.length} wide, its look ${look.length}`)
    if (!/^[ bi]*$/.test(look)) wrong.push(`line ${row} looks like ${look}`)
    // One column for each letter: nothing wide, nothing that moves the cursor.
    if (!/^[ -~\u00a1-\u024f\u2581-\u2588]*$/.test(text)) wrong.push(`line ${row} has letters that a terminal may draw wider: ${text}`)
  })
  return wrong
}
