const ESC = '\x1b'

/**
 * What a key or a paste sends. Everything else that starts with ESC is the terminal's own: reports of the mouse and
 * of the focus, and answers to queries.
 */
const TYPED = new RegExp(`^(?:[^${ESC}]|${ESC}(?:$|[^[\\]P_]|\\[[\\d;]*[ABCDFHPQSZ~]))`)

/** Whether something that goes to the shell comes from the user's hands. */
export const isTyped = (data: string): boolean => TYPED.test(data)
