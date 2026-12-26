/** Longer runs of letters are no word of any language. */
export const MAX_WORD_LENGTH = 64
/** Longer paths are none on macOS. */
export const MAX_NAME_LENGTH = 1024
/** How many readings of the text under the pointer may be tried as the name of a file. */
export const MAX_NAMES = 96

const WORD = /^[\p{L}\p{M}'’]+$/u
const CONTROL = /\p{Cc}/u
/** Something other than the folder itself, the one above it, the root or the home folder. */
const NAMES_SOMETHING = /[^./~]/

/** Whether this may be looked up in a dictionary (APP-16). */
export const isWord = (text: string): boolean => text.length <= MAX_WORD_LENGTH && WORD.test(text)

/** Whether this may be the name of a file, with or without folders before it (APP-16). */
export const isFileName = (text: string): boolean => text.length <= MAX_NAME_LENGTH && NAMES_SOMETHING.test(text) && !CONTROL.test(text)
