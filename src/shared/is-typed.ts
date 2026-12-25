const ESC = '\x1b'

/** Shift, Control and the like as keys of their own (KBD-01): they are pressed on the way to something. */
const MODIFIER = '(?:57358|5744[1-9]|5745[0-4])[;u]'
/** The end of a key press, whose beginning has counted. */
const RELEASE = '[\\d;:]*:3[;A-Z~u]'
const KEY = `(?!${MODIFIER}|${RELEASE})[\\d;:]*[ABCDFHPQSZ~u]`

/**
 * What a key or a paste sends. Everything else that starts with ESC is the terminal's own: reports of the mouse and
 * of the focus, and answers to queries.
 */
const TYPED = new RegExp(`^(?:[^${ESC}]|${ESC}(?:$|[^[\\]P_]|\\[${KEY}))`)

/** Whether something that goes to the shell comes from the user's hands. */
export const isTyped = (data: string): boolean => TYPED.test(data)
