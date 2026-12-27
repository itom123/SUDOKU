import { locale, type Locale } from '../../i18n/index.ts'
import { board } from '../../i18n/words/board.ts'

/** The words of the board. This folder brings its own small `t`, as the area is not yet in src/i18n/index.ts. */
export const say = (key: keyof typeof board.en, values: Record<string, string | number> = {}, tongue: Locale = locale.value): string =>
  board[tongue][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''))
