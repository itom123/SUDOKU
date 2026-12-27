/** The place of a cell in the order in which the cells of a figure turn over, 0 to 1: scattered, and always the same. For --wait of .ink-flip. */
export function scatter(cell: number): number {
  const v = Math.abs(Math.sin((cell + 1) * 12.9898) * 43758.5453)
  return v - Math.floor(v)
}
/** The places of `count` parts from the first to the last, 0 to 1. With `middle` the order runs from that part to both sides. */
export const inOrder = (index: number, count: number, middle = 0): number => {
  const far = Math.max(middle, count - 1 - middle)
  return far > 0 ? Math.abs(index - middle) / far : 0
}
