/** Characters that mean nothing to any shell, wherever they are. */
const PLAIN = /^[\w./+-]+$/
const CONTROL = /\p{Cc}/u

/** Null: this shell has no way to write it that is known to be safe. */
type Quote = (path: string) => string | null

/** Within single quotes nothing has a meaning but the quote itself. */
const single = (path: string): string => `'${path.replaceAll("'", "'\\''")}'`

/** The history of csh goes into single quotes, too. */
const csh: Quote = (path) => single(path).replaceAll('!', '\\!')

/** A backslash escapes within single quotes. */
const fish: Quote = (path) => `'${path.replace(/[\\']/g, '\\$&')}'`

/** Single quotes hold anything but a single quote, double ones have escapes. */
const nushell: Quote = (path) => (path.includes("'") ? `"${path.replace(/[\\"]/g, '\\$&')}"` : `'${path}'`)

/** They end a quote where others go on, each in a way of its own. */
const unlike: Quote = (path) => (/['\\]/.test(path) ? null : `'${path}'`)

const QUOTES: readonly (readonly [RegExp, Quote])[] = [
  [/^t?csh$/, csh],
  [/^fish$/, fish],
  [/^nu$/, nushell],
  [/^(?:pwsh|elvish|xonsh|rc|es)$/, unlike],
]

/**
 * A path as one word for a shell, by the base name of the shell (INPUT-12), or null when that cannot be done. The
 * name of a file may come from anybody. One with a control character in it is always refused: a paste would drop the
 * character, a line end would run what stands before it, and `$'...'`, which zsh and bash have for it, ends early in
 * a dash that was started in them, so that the rest of the name would be a command.
 */
export function quotePath(path: string, shell: string): string | null {
  if (CONTROL.test(path)) return null
  // Nothing that is dropped has a relative path, but a word that begins with a dash would be an option.
  const file = path.startsWith('-') ? `./${path}` : path
  if (PLAIN.test(file)) return file
  const quote = QUOTES.find(([names]) => names.test(shell))?.[1] ?? single
  return quote(file)
}
