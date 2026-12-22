// The chosen year of the chosen series and area, with everything it is compared with. Shared by the views of Insights.
import { useMemo } from 'react'
import { nounOf } from '../atlas/words'
import type { InsSeries } from '../insights'
import { regime, type Regime } from '../record/rules'
import { seasons, standing, type Season, type Standing } from '../record/seasons'
import { useRecord, type RecordSeries } from '../record/usePacked'
import { useApp } from '../state'
import { addDays } from '../util'
import { useView } from '../workspace'

export interface SeasonBase {
  last: string // last day with a record
  latest: number // its year
  year: number // the year the page is about
  asOf: string // last day of that year with a record
  all: Season[] // years with a record, oldest first
  place: Standing | null
  usual: Regime | null
}
export interface SeasonOf { series: InsSeries; noun: string; rec: RecordSeries; base: SeasonBase | null }

const lastKnown = (v: ArrayLike<number>) => { let i = v.length - 1; while (i > 0 && Number.isNaN(v[i])) i--; return i }

export function seasonBase(start: string, values: ArrayLike<number>, wanted: number | null): SeasonBase {
  const last = addDays(start, lastKnown(values)), latest = Number(last.slice(0, 4)), first = Number(start.slice(0, 4))
  const year = wanted !== null && wanted >= first && wanted < latest ? wanted : latest, asOf = year === latest ? last : `${year}-12-31`
  const all = seasons(start, values, asOf).filter((x) => x.known > 0)
  return { last, latest, year, asOf, all, place: standing(all, year), usual: regime(start, values, last) }
}

export function useSeason(): SeasonOf {
  const chosen = useApp((s) => s.series), wanted = useView((v) => v.year), series = (chosen === 'UNION' ? 'FUSED' : chosen) as InsSeries, rec = useRecord(series)
  const base = useMemo(() => (rec.values ? seasonBase(rec.start, rec.values, wanted) : null), [rec.values, rec.start, wanted])
  return { series, noun: nounOf(series, 'detections'), rec, base }
}
