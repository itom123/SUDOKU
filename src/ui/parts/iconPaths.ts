// Hybrid ICMT line language: rounded terminals and joins, 20-unit slots, and deliberate open shapes. Paths are adapted from the ICMT/ICOMO visual grammar, not copied as a library bundle.
export const iconPaths = {
  play: 'M12 5.5L19.5 12L12 18.5Z',
  pause: 'M7 6V18M17 6V18M12 4A8 8 0 1 1 12 20A8 8 0 1 1 12 4Z',
  refresh: 'M18.5 8V4.5M18.5 4.5H15M18.5 4.5A7 7 0 1 0 19.5 15',
  edit: 'M5.5 18.5L6.5 14L16.5 4L20 7.5L10 17.5ZM13.5 7L17 10.5M5.5 18.5L10 17.5',
  trash: 'M4 7H20M8 7V4H16V7M6 7V19H18V7M10 11V16M14 11V16',
  plus: 'M4.5 12H19.5M12 4.5V19.5',
  minus: 'M4.5 12H19.5',
  more: 'M5 12H5.2M11.9 12H12.1M18.8 12H19',
  download: 'M12 4.5V15M7.5 10.5L12 15L16.5 10.5M4.5 15.5V19.5H19.5V15.5',
  upload: 'M12 15V4.5M7.5 9L12 4.5L16.5 9M4.5 15.5V19.5H19.5V15.5',
  clock: 'M12 4A8 8 0 1 1 12 20A8 8 0 1 1 12 4ZM12 8V12L15 14',
  link: 'M9.5 14L14.5 9M8 10H6.5A3 3 0 0 0 6.5 16H10M14 8H17.5A3 3 0 0 1 17.5 14H16',
  check: 'M4.5 12L9.5 17L19.5 7',
  x: 'M5.5 5.5L18.5 18.5M18.5 5.5L5.5 18.5',
  cog: 'M10 4H14V6L16 7L18 6L20 10L18 11V13L20 14L18 18L16 17L14 18V20H10V18L8 17L6 18L4 14L6 13V11L4 10L6 6L8 7L10 6ZM9 11L11 9H13L15 11V13L13 15H11L9 13Z',
  grid: 'M5 5H10V10H5ZM14 5H19V10H14ZM5 14H10V19H5ZM14 14H19V19H14Z',
  lightbulb: 'M9 16V15L6 11V8L9 4H15L18 8V11L15 15V16ZM10 20H14M12 16V11M10 9L12 11L14 9',
  menu: 'M4.5 7H19.5M4.5 12H16M4.5 17H19.5',
  calendar: 'M5 8H19V19H5ZM5 11H19M8 5V9M16 5V9M8 14H8.2M12 14H12.2M16 14H16.2',
  home: 'M4.5 11.5L12 5L19.5 11.5M6.5 10.5V19H10V14H14V19H17.5V10.5',
  user: 'M12 5A3.5 3.5 0 1 1 12 12A3.5 3.5 0 1 1 12 5ZM5 19V17A4 4 0 0 1 9 13H15A4 4 0 0 1 19 17V19',
  login: 'M12 4H18L20 6V20H12M4 12H15M11 8L15 12L11 16',
  logout: 'M12 4H6L4 6V20H12M9 12H20M16 8L20 12L16 16',
  book: 'M12 7L9 5H4V18H9L12 20L15 18H20V5H15ZM12 7V20',
  copy: 'M8 8H18L20 10V20H8ZM4 16V4H15',
  lock: 'M6 10H18V19H6ZM9 10V8A3 3 0 0 1 15 8V10M12 14V16',
  lockOpen: 'M5 10H19V18L17 20H5ZM8 10V7.5A4 4 0 0 1 15.8 6.5M12 14V16.5',
  sun: 'M12 8A4 4 0 1 1 12 16A4 4 0 1 1 12 8ZM12 4V5M12 19V20M4 12H5M19 12H20M5.5 5.5L6.5 6.5M17.5 17.5L18.5 18.5M5.5 18.5L6.5 17.5M17.5 6.5L18.5 5.5',
  moon: 'M18 13A7 7 0 1 1 11 6A5.5 5.5 0 0 0 18 13Z',
  trophy: 'M7 5H17V10A5 5 0 0 1 7 10ZM7 7H4V10A3 3 0 0 0 7 12M17 7H20V10A3 3 0 0 1 17 12M12 15V19M8 19H16',
  swap: 'M4 8H19.5M16 4.5L19.5 8L16 11.5M20 16H4.5M8 12.5L4.5 16L8 19.5',
  chevronLeft: 'M15.5 5.5L9 12L15.5 18.5',
  chevronRight: 'M9 5.5L15.5 12L9 18.5',
  chevronUp: 'M5.5 15L12 8.5L18.5 15',
  chevronDown: 'M5.5 9L12 15.5L18.5 9',
  arrowLeft: 'M20 12H5M11 6L5 12L11 18',
  arrowRight: 'M4 12H19M13 6L19 12L13 18',
  externalLink: 'M9 5H5V19H17L19 17V15M13 4.5H19.5V11M19.5 4.5L10 14',
  infoCircle: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12ZM12 8V8.2M10.5 11.5H12V16M10.5 16H13.5',
  exclamationTriangle: 'M12 5L20 19H4L12 5ZM12 10V13M12 16V16.2',
  checkCircle: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12ZM8 12L11 15L16.5 9.5',
  questionCircle: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12ZM9.5 10A2.5 2.5 0 1 1 13 12L12 12.5V14M12 17V17.2',
  sync: 'M4.5 11L8 7.5H19.5M16 4L19.5 7.5L16 11M19.5 13L16 16.5H4.5M8 20L4.5 16.5L8 13',
  cloud: 'M8 18H16A4 4 0 1 0 16 10A5 5 0 0 0 6 11A3.6 3.6 0 0 0 8 18Z',
  globe: 'M12 4A8 8 0 1 1 12 20A8 8 0 1 1 12 4ZM4 12H20M12 4C9 7 9 17 12 20M12 4C15 7 15 17 12 20',
  search: 'M15.5 10A5.5 5.5 0 1 1 4.5 10A5.5 5.5 0 1 1 15.5 10ZM14 14L19.5 19.5',
  // Drawn for the game on the same frame and with the same stroke.
  undo: 'M8 4.5L4 8.5L8 12.5M4 8.5H14.5L20 13V15L15.5 19.5H9',
  redo: 'M16 4.5L20 8.5L16 12.5M20 8.5H9.5L4 13V15L8.5 19.5H15',
  erase: 'M9 5H20V19H9L3.5 12ZM12 9.5L17 14.5M17 9.5L12 14.5',
  digit: 'M4 4H20V20H4ZM10 8.5L12.5 7.5V16.5M10 16.5H15',
  corner: 'M4 4H20V20H4ZM7.5 8H9.5M14.5 8H16.5M7.5 16H9.5',
  centre: 'M4 4H20V20H4ZM8 12H9.5M11.5 12H12.5M14.5 12H16',
  colour: 'M4 4H20V20H4ZM4 20L20 4M4 12L12 4M12 20L20 12',
  notes: 'M4 17.5L4 20L6.5 19.5L18.5 7.5L15.5 4.5L4 16ZM14 6L18 10',
  keyboard: 'M3.5 6H20.5V18H3.5ZM7 10H7.2M11 10H11.2M15 10H15.2M17.5 10H17.7M8 14.5H16',
  sound: 'M4 9.5H7.5L12 5.5V18.5L7.5 14.5H4ZM15.5 9V15M19 6.5V17.5',
  soundOff: 'M4 9.5H7.5L12 5.5V18.5L7.5 14.5H4ZM15.5 9.5L20 14.5M20 9.5L15.5 14.5',
  print: 'M7 9V4H17V9M7 16H4V9H20V16H17M7 13.5H17V20H7Z',
  zoom: 'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15',
  expand: 'M14 4H20V10M20 4L13.5 10.5M10 20H4V14M4 20L10.5 13.5',
  shrink: 'M13.5 4.5V10.5H19.5M13.5 10.5L20 4M10.5 19.5V13.5H4.5M10.5 13.5L4 20',
  // As Safari draws them on an iPhone: its menu from version 27 on (in 26 it is `more`), share, and add to the home screen.
  pageMenu: 'M4 6.5H20M4 12H20M4 17.5H13',
  share: 'M9 9.5H5.5V20H18.5V9.5H15M12 14V3.5M8 7L12 3L16 7',
  addSquare: 'M4 4H20V20H4ZM12 8V16M8 12H16',
  flame: 'M12 3.5L17.5 10V16L14 20H10L6.5 16V11L9.5 12.5Z',
} as const
export type IconName = keyof typeof iconPaths

/** How far an arc of a circle bulges to both sides. Its ends alone do not say it: those of `link` lie a whole unit inside. */
function bulgeOf([x0, y0]: readonly [number, number], [r, , , large, sweep, x1, y1]: readonly number[]): number[] {
  const half = Math.hypot(x1! - x0, y1! - y0) / 2, radius = Math.max(r!, half), off = Math.sqrt(radius ** 2 - half ** 2) / half * (large === sweep ? -1 : 1)
  const cx = (x0 + x1! + off * (y0 - y1!)) / 2, cy = (y0 + y1! - off * (x0 - x1!)) / 2
  // It is the part of its circle on one side of the line between its ends.
  return [cx - radius, cx + radius].filter(x => ((x1! - x0) * (cy - y0) - (y1! - y0) * (x - x0)) * (sweep ? -1 : 1) > 0)
}
/** From where to where the ink of an icon reaches across the frame, with half its stroke: at a corner or an end that is a little more than at a curve. */
export function inkOf(name: IconName): [left: number, right: number] {
  const ends: number[] = [], curves: number[] = []
  let at: [number, number] = [0, 0]
  for (const [, command, text] of iconPaths[name].matchAll(/([MLHVA])([^A-Z]*)/g)) {
    const values = text!.match(/-?[\d.]+/g)!.map(Number), step = command === 'A' ? 7 : command === 'H' || command === 'V' ? 1 : 2
    for (let i = 0; i < values.length; i += step) {
      const next = values.slice(i, i + step), [x, y] = next.slice(-2) as [number, number]
      if (command === 'A') curves.push(...bulgeOf(at, next))
      at = command === 'H' ? [x, at[1]] : command === 'V' ? [at[0], x] : [x, y]
      ends.push(at[0])
    }
  }
  return [Math.min(...ends.map(x => x - 1), ...curves.map(x => x - 0.75)), Math.max(...ends.map(x => x + 1), ...curves.map(x => x + 0.75))]
}
