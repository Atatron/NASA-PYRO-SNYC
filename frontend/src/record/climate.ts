// El Niño and the Indian Ocean Dipole as background of the fire seasons. The indices come packed from backend/pyrosync/climate.py.
import { median } from './seasons'

export interface ClimateYear { year: number; oni: number | null; enso: string | null; dmi: number | null; iod: string | null; oni_complete: boolean; dmi_complete: boolean }
export interface ClimateTable { years: ClimateYear[]; latest: { oni: { season: string; year: number; value: number }; dmi: { year: number; month: number; value: number } }; rules: { enso: string; iod: string }; sources: { name: string; url: string; retrieved: string }[] }
export type Ocean = 'enso' | 'iod'
export const PHASES: Record<Ocean, [string, string, string]> = { enso: ['La Niña', 'neutral', 'El Niño'], iod: ['negative', 'neutral', 'positive'] }
export const FEWEST_IN_PHASE = 3

export interface YearTotal { year: number; total: number; complete: boolean }
export interface Phase { phase: string; years: number[]; median: number | null }

/** Complete past years grouped by phase. The year in progress is left out: it is what the groups are compared with. */
export function phases(ocean: Ocean, table: ClimateYear[], totals: YearTotal[], current: number): Phase[] {
  return PHASES[ocean].map((phase) => {
    const own = totals.filter((t) => t.complete && t.year !== current && table.find((c) => c.year === t.year)?.[ocean] === phase)
    return { phase, years: own.map((t) => t.year), median: own.length >= FEWEST_IN_PHASE ? median(own.map((t) => t.total)) : null }
  })
}

/** The outer phases against each other, as one sentence. Null when one of them has too few years. */
export function phaseFinding(ocean: Ocean, groups: Phase[], noun: string): string | null {
  const [low, , high] = groups
  if (low.median === null || high.median === null || !(low.median > 0)) return null
  const k = high.median / low.median, name = (p: Phase) => (ocean === 'enso' ? `${p.phase} years` : `years with a ${p.phase} dipole`), more = k >= 1 ? high : low, fewer = k >= 1 ? low : high, times = k >= 1 ? k : 1 / k
  if (times < 1.25) return `The two outer phases saw about as many ${noun}.`
  const start = name(more)
  return `${start[0].toUpperCase()}${start.slice(1)} had ${times.toFixed(times < 10 ? 1 : 0)} times the ${noun} of ${name(fewer)}.`
}
