/**
 * The icon of the game, for tabs and home screens. Two squares, the day and the night, share a piece. In each stands a digit as a player
 * writes it, and the 6 is the 9 after half a turn. The night picture has the colours of the dark mode.
 *
 * tools/make-icons.mjs makes the files from it. docs/DESIGN.md says why it looks like this.
 */

type Part = 'paper' | 'ink' | 'nine' | 'six'
/** --ag-paper, --ag-ink and --ag-own by day and by night, from src/styles/tokens.css. `paper` is the empty corners and the 9. */
const DAY: Record<Part, string> = { paper: '#ffffff', ink: '#000000', nine: '#0f4fc4', six: '#ffe45c' }
const NIGHT: Record<Part, string> = { paper: DAY.ink, ink: DAY.paper, nine: DAY.six, six: DAY.nine }

/** The side of each square, as a share of the icon: the golden ratio. */
const GOLD = (Math.sqrt(5) - 1) / 2
/** The 9 of JetBrains Mono at its heaviest, 800, with its head at 0 and its foot at 1000, and how much of a square of its height it covers. */
const NINE = 'M148.6 1000 448.6 532.4 439.2 527Q409.5 570.3 362.8 593.2Q316.1 616.2 258.1 616.2Q181.1 616.2 123 579.1Q64.9 541.9 32.4 475.1Q0 408.4 0 318.9Q0 222.6 43.2 151.3Q86.5 80.1 164 40Q241.5 0 344.3 0Q448.6 0 525.7 42.6Q602.7 85.1 645.9 161.3Q689.2 237.5 689.2 340.5Q689.2 406.8 664.2 487.8Q639.2 568.9 595.9 637.8L374.3 1000ZM344.5 466.2Q410.8 466.2 451.4 425.1Q491.9 384 491.9 316.2Q491.9 249.7 451.5 209.3Q411 168.9 344.7 168.9Q278.4 168.9 237.8 209.3Q197.3 249.7 197.3 316.2Q197.3 384 237.7 425.1Q278.1 466.2 344.5 466.2Z'
const WIDTH = 689.2, COVERS = 0.3687
/** With digits so high, the paper that is left is 0.382 of the icon, and 0.618 is painted. */
const HIGH = Math.sqrt((1 - GOLD - 2 * (1 - GOLD) ** 2) / COVERS), ROOM = 0.06

/** The sizes for a tab. There the squares end on whole pixels: they are 10 of 16 wide. */
export const TAB_SIZES = [16, 32, 48] as const
/**
 * The 9 for a tab, 6 x 7 of 16. The outline of a type is a blur at 16 pixels. The stems, the bowl and the eye of this one end on whole
 * pixels, and its leg keeps off the shared piece. On a sharp screen it is as round as the other.
 */
const SMALL_NINE = 'M1.5 0H4.5L6 1.5V3.5L2.5 7H0.5L3.5 4H1.5L0 2.5V1.5ZM2.2 1L2 1.2V2.8L2.2 3H3.8L4 2.8V1.2L3.8 1Z'

/** How much of a maskable icon the drawing may use. Phones cut it to a circle of four fifths, and both digits stay inside. The squares go on to the edge. */
export const MASKABLE = 0.71

const short = (value: number): number => Math.round(value * 1e5) / 1e5
/** The 9 so far from the left and the upper edge. */
const nine = (room: number, width: number, height: number): string => `<path transform="matrix(${short(width / WIDTH)} 0 0 ${short(height / 1000)} ${short(room)} ${short(room)})" d="${NINE}"/>`
const smallNine = (pixel: number): string => `<path transform="matrix(${pixel} 0 0 ${pixel} ${pixel} ${pixel})" d="${SMALL_NINE}"/>`

/** `from` is where the square of the night begins. `digit` is the 9 at its place. */
function draw(size: number, from: number, digit: string, paint: (part: Part) => string): string {
  const to = size - from, square = (part: Part, at: number, side: number) => `<path ${paint(part)} d="M${at} ${at}h${side}v${side}h-${side}z"/>`
  return square('paper', 0, size) + square('nine', 0, to) + square('ink', from, to) + square('six', from, to - from)
    + `<g ${paint('paper')}>${digit}</g><g ${paint('six')} transform="rotate(180 ${size / 2} ${size / 2})">${digit}</g>`
}

/** The icon at `size` pixels. The drawing takes up `share` of it. */
export function icon(size: number, { night = false, share = 1 } = {}): string {
  const colours = night ? NIGHT : DAY, tab = size <= 48, side = size * share, high = HIGH * side
  const digit = size <= 32 ? smallNine(size / 16) : tab ? nine(size / 16, size / 3, size / 2) : nine((size - side) / 2 + ROOM * side, high * WIDTH / 1000, high)
  const from = tab ? size * 6 / 16 : Math.round(size / 2 - (GOLD - 0.5) * side)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" style="display:block">${draw(size, from, digit, part => `fill="${colours[part]}"`)}</svg>`
}

/** One file for every size of a tab, which turns to the night by itself. */
export function drawing(): string {
  const fills = (colours: Record<Part, string>) => Object.entries(colours).map(([part, colour]) => `.${part}{fill:${colour}}`).join('')
  const style = `${fills(DAY)}.small{display:none}@media (prefers-color-scheme:dark){${fills(NIGHT)}}@media (max-width:20px){.large{display:none}.small{display:inline}}`
  const digit = `<g class="large">${nine(1, 16 / 3, 8)}</g><g class="small">${smallNine(1)}</g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><style>${style}</style><defs><g id="digit">${digit}</g></defs>${draw(16, 6, '<use href="#digit"/>', part => `class="${part}"`)}</svg>\n`
}
