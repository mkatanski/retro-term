/** Within single quotes elvish gives a meaning to nothing but the quote itself, which is written twice. */
export const quoteForElvish = (text: string): string => `'${text.replaceAll("'", "''")}'`
