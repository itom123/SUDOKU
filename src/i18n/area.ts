export type Locale = 'en' | 'zh' | 'ko'
/** The words of one area: the English keys rule, the other two languages must have all of them. */
export const area = <K extends string>(words: { en: Record<K, string>; zh: Record<NoInfer<K>, string>; ko: Record<NoInfer<K>, string> }) => words
