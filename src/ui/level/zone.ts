export type Zone = 'connect' | 'apps' | 'observe' | 'money'
/** The colour of a level: three levels share one. */
export const zoneOf = (level: number): Zone => (['connect', 'apps', 'observe', 'money'] as const)[Math.floor((level - 1) / 3)]!
