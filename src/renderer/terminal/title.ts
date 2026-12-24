const MAX_TITLE_LENGTH = 256

/** A title set by an application as harmless plain text (TERM-09). */
export function plainTitle(title: string): string {
  return [...title.replace(/\p{Cc}/gu, '')].slice(0, MAX_TITLE_LENGTH).join('')
}
