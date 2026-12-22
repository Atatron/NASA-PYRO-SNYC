// Outlines of the areas as the packs store them, and the borders where two areas meet.

/** Stored are the first point in whole steps and then the way from each point to the next. Added up as whole numbers, so that
 *  neighbours keep identical points. */
export function decodeRing(steps: readonly number[], perDegree: number): number[] {
  const out: number[] = []
  let x = 0, y = 0
  for (let i = 0; i < steps.length; i += 2) {
    x += steps[i]
    y += steps[i + 1]
    out.push(x / perDegree, y / perDegree)
  }
  return out
}

/** Name of the edge that starts at point `i`, the same in both directions. */
function edgeOf(r: readonly number[], i: number): string {
  const a = `${r[i * 2]},${r[i * 2 + 1]}`, b = `${r[i * 2 + 2]},${r[i * 2 + 3]}`
  return a < b ? `${a};${b}` : `${b};${a}`
}

/** The pieces of a ring that are marked, joined to lines. Starts behind an unmarked edge, so that no line is cut where the ring begins. */
function runs(r: readonly number[], marked: readonly boolean[]): number[][] {
  const n = marked.length, from = marked.indexOf(false) + 1, lines: number[][] = []
  let line: number[] | null = null
  for (let j = 0; j < n; j++) {
    const i = (from + j) % n
    if (!marked[i]) { line = null; continue }
    if (!line) lines.push((line = [r[i * 2], r[i * 2 + 1]]))
    line.push(r[i * 2 + 2], r[i * 2 + 3])
  }
  return lines
}

/** Lines where two areas meet, each once. A coast belongs to one area only and is left out. */
export function sharedBorders(areas: readonly (readonly number[][])[]): number[][] {
  const seen = new Set<string>()
  return areas.flatMap((rings) => {
    const edges = rings.map((r) => Array.from({ length: r.length / 2 - 1 }, (_, i) => edgeOf(r, i)))
    const lines = rings.flatMap((r, k) => runs(r, edges[k].map((e) => seen.has(e))))
    for (const e of edges.flat()) seen.add(e)
    return lines
  })
}
