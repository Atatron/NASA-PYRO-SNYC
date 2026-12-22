// Finds a free place for the name of every point of a scatter: beside it, above or below, else none.
export interface Dot { x: number; y: number; text: string }
export interface Placed extends Dot { tx: number; ty: number; anchor: 'start' | 'middle' | 'end' }
type Box = [number, number, number, number]

const hits = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

/** `dots` in order of importance: the first ones get their first choice. */
export function placeLabels(dots: Dot[], width: number, height: number, char = 7.4, line = 14, reach = 8): (Placed | null)[] {
  const taken: Box[] = dots.map((d) => [d.x - reach + 2, d.y - reach + 2, d.x + reach - 2, d.y + reach - 2])
  return dots.map((d) => {
    const w = d.text.length * char
    const options: { tx: number; ty: number; anchor: Placed['anchor']; box: Box }[] = [
      { tx: d.x + reach, ty: d.y + 4, anchor: 'start', box: [d.x + reach, d.y - line / 2, d.x + reach + w, d.y + line / 2] },
      { tx: d.x - reach, ty: d.y + 4, anchor: 'end', box: [d.x - reach - w, d.y - line / 2, d.x - reach, d.y + line / 2] },
      { tx: d.x, ty: d.y - reach - 2, anchor: 'middle', box: [d.x - w / 2, d.y - reach - line, d.x + w / 2, d.y - reach] },
      { tx: d.x, ty: d.y + reach + line - 3, anchor: 'middle', box: [d.x - w / 2, d.y + reach, d.x + w / 2, d.y + reach + line] },
    ]
    const free = options.find(({ box }) => box[0] >= 0 && box[1] >= 0 && box[2] <= width && box[3] <= height && !taken.some((t) => hits(t, box)))
    if (!free) return null
    taken.push(free.box)
    return { ...d, tx: free.tx, ty: free.ty, anchor: free.anchor }
  })
}
