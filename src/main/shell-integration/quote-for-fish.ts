/** Within single quotes fish gives a meaning to these two characters only. */
export const quoteForFish = (text: string): string => `'${text.replace(/[\\']/g, '\\$&')}'`
