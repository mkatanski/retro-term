/** U+FE0E and U+FE0F ask for a sign as text or as an emoji. Some programs write them, some do not. */
const SELECTORS = /[\ufe0e\ufe0f]/g

/** What goes on with an emoji: another one, the other half of a flag, a skin tone, the frame of a keycap, a tag. */
const REST_OF_EMOJI = /^\u200d?(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u20e3|[\u{e0020}-\u{e007f}])/u
/** Units of the longest start that it needs. */
const LONGEST = 3

/** Text as it is compared, so that the same sign is found however it was written. */
export const comparable = (text: string): string => text.normalize('NFC').replace(SELECTORS, '')

/**
 * Whether a cut before this unit takes an emoji apart, if both sides of it stand in one cell. A flag is not two
 * halves (TEXT-10); in other scripts it is letters that share a cell, and each of them can be found.
 */
export const cutsEmoji = (text: string, unit: number): boolean => REST_OF_EMOJI.test(text.slice(unit, unit + LONGEST))
