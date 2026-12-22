// What each satellite saw in the window, counted from the records that the globe draws: no server needed.
import { INSIDE, type Instances } from '../../record/frame'
import { isNight, platformOf, type Manifest } from '../../record/format'
import { RAD } from '../../record/geo'
import type { Platform } from '../../record/orbit'

/** `strongest`: index of the detection with the highest radiative power, -1 without one. */
export interface SatelliteDay { platform: Platform; n: number; cells: number; night: number; strongest: number }
/** `cells`: squares with a detection of any satellite; `single`: those where only one of them saw fire. `strongest`: places, not pixels. */
export interface DayNumbers { each: SatelliteDay[]; cells: number; single: number; strongest: number[] }

export const CELL = 0.1 // degrees, the size that the server counts with
const PLACES = 5, APART_KM = 8 // several satellites see one big fire in many pixels: it is listed once

export function dayNumbers(d: Instances, grid: Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms'>): DayNumbers {
  const [perLon, perLat] = grid.steps_per_degree, wide = Math.round(perLon * CELL), high = Math.round(perLat * CELL), columns = Math.ceil((grid.box[2] - grid.box[0]) / CELL), rows = Math.ceil((grid.box[3] - grid.box[1]) / CELL)
  const seen = new Uint8Array(columns * rows), each = grid.platforms.map((platform): SatelliteDay => ({ platform, n: 0, cells: 0, night: 0, strongest: -1 })), inside: number[] = []
  for (let i = 0, k = 0; i < d.n; i++, k += 4) {
    if (d.foot[k + 3] !== INSIDE) continue
    const p = platformOf(d.obs[k + 2] & 0x7f), e = each[p]
    inside.push(i)
    e.n++
    if (isNight(d.obs[k + 2])) e.night++
    if (e.strongest < 0 || d.obs[k] > d.obs[e.strongest * 4]) e.strongest = i
    seen[Math.floor(d.geo[k + 1] / high) * columns + Math.floor(d.geo[k] / wide)] |= 1 << p
  }
  let cells = 0, single = 0
  for (const s of seen) {
    if (!s) continue
    cells++
    if ((s & (s - 1)) === 0) single++
    each.forEach((e, p) => { if (s & (1 << p)) e.cells++ })
  }
  return { each, cells, single, strongest: places(d, inside, perLon, perLat, grid.box[1]) }
}

function places(d: Instances, inside: number[], perLon: number, perLat: number, south: number): number[] {
  const out: number[] = []
  for (const i of inside.filter((x) => d.obs[x * 4] > 0).sort((a, b) => d.obs[b * 4] - d.obs[a * 4])) {
    const near = out.some((j) => {
      const north = (d.geo[i * 4 + 1] - d.geo[j * 4 + 1]) / perLat, east = ((d.geo[i * 4] - d.geo[j * 4]) / perLon) * Math.cos((south + d.geo[i * 4 + 1] / perLat) * RAD)
      return Math.hypot(north, east) * 111.2 < APART_KM
    })
    if (!near) out.push(i)
    if (out.length === PLACES) break
  }
  return out
}
