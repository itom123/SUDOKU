import type { IconName } from '../parts/iconPaths.ts'

/** One field of a choice (Segments.vue). `hidden`: only the icon is seen, and the word is its name. `closed`: it cannot be chosen now. */
export interface Segment<T extends string | number = string> { value: T; label: string; lang?: string; icon?: IconName; hidden?: boolean; closed?: boolean }
