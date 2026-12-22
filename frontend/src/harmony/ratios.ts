// Every ratio of the test on one scale, from the whole period down to single cells: the estimate without Aqua divided by what Aqua saw.
import type { FusionRegions, FusionValidation } from '../fusion'
import { MONTHS, fmtNum } from '../util'

export const BAND: [number, number] = [0.8, 1.25]
export const SPAN: [number, number] = [0.25, 4]
export interface Dot { ratio: number; name: string }
export interface RatioRow { id: string; label: string; dots: Dot[]; inside: number }

export const within = (r: number) => r >= BAND[0] && r <= BAND[1]
const PLATFORM: Record<string, string> = { SNPP: 'Suomi NPP', N20: 'NOAA-20', N21: 'NOAA-21', Terra: 'Terra' }
const month = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`

export function ratioRows(v: FusionValidation, cells: FusionRegions | null): RatioRow[] {
  const row = (id: string, label: string, dots: { ratio: number | null | undefined; name: string }[]): RatioRow => {
    const kept = dots.filter((d): d is Dot => d.ratio != null)
    return { id, label, dots: kept, inside: kept.filter((d) => within(d.ratio)).length }
  }
  const all = v.held_out?.fusion_leave_reference_out, high = v.activity?.high.fusion_leave_reference_out
  return [
    row('all', 'All test days together', [{ ratio: all?.ratio, name: `${fmtNum(all?.n)} days` }]),
    row('high', 'Days with the most fires', [{ ratio: high?.ratio, name: `${fmtNum(high?.n)} days with at least ${fmtNum(v.activity?.threshold)} Aqua detections` }]),
    row('joins', 'Before and after a new satellite', (v.transitions?.platforms ?? []).map((t) => ({ ratio: t.leave_reference_out?.step, name: `${PLATFORM[t.platform]} joins` }))),
    row('years', 'Each year, estimated from the years before', (v.rolling_origin?.years ?? []).map((y) => ({ ratio: y.ratio, name: String(y.year) }))),
    row('calendar', 'Each month of the year, all years', (v.seasonal?.months ?? []).map((m) => ({ ratio: m.ratio, name: `Every ${MONTHS[m.month - 1]}` }))),
    row('months', 'Each single month', (v.monthly?.months ?? []).map((m) => ({ ratio: m.ratio, name: month(m.month) }))),
    row('cells', `Each ${cells?.grid_deg ?? 1}° cell`, (cells?.cells ?? []).filter((c) => c.status !== 'too_few').map((c) => ({ ratio: c.ratio ?? (c.fusion > 0 ? Infinity : null), name: `${fmtNum(c.aqua)} Aqua detections` }))),
  ].filter((r) => r.dots.length > 0)
}

/** Position on the logarithmic axis, 0 to 1; ratios beyond the ends sit on the ends. */
export const place = (r: number): number => Math.min(1, Math.max(0, Math.log(Math.max(r, 1e-6) / SPAN[0]) / Math.log(SPAN[1] / SPAN[0])))

/** Puts dots that would cover each other beside the line, nearest free place first. Returns the offset of every dot from the line. */
export function swarm(xs: number[], size: number): number[] {
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]), ys = new Array<number>(xs.length).fill(0), put: number[] = []
  for (const i of order) {
    const near = put.filter((j) => xs[i] - xs[j] < size)
    const free = (y: number) => near.every((j) => (xs[i] - xs[j]) ** 2 + (y - ys[j]) ** 2 >= size * size - 1e-6)
    const tries = [0, ...near.flatMap((j) => { const dy = Math.sqrt(Math.max(0, size * size - (xs[i] - xs[j]) ** 2)); return [ys[j] + dy, ys[j] - dy] })].sort((a, b) => Math.abs(a) - Math.abs(b))
    ys[i] = tries.find(free) ?? 0
    put.push(i)
  }
  return ys
}
