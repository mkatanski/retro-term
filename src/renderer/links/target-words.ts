const PLAIN = /^[\x21-\x7e]+$/
const NOT_PLAIN = /[^\x21-\x7e]/gu

/**
 * A target as the user is to read it (LINK-03): plain ASCII, so that no letter can pass for another one, turn the
 * reading direction or hide. Anything else is written as the browser will send it.
 */
export function targetWords(target: string): string {
  if (PLAIN.test(target)) return target
  const address = URL.canParse(target) ? new URL(target).href : target
  return address.replace(NOT_PLAIN, '?')
}
