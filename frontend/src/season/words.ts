// Sentences of the season page, built from numbers.
import { weekSpan, type Critical } from '../record/rules'
import { dayAndMonth } from '../record/seasons'

const share = (w: { known: number; critical: number }) => (w.known ? w.critical / w.known : 0)

/** The weeks that were critical in the largest share of years. */
export function hotWeeks(weeks: Critical['weeks']): number[] {
  const most = Math.max(...weeks.map(share))
  return most > 0 ? weeks.flatMap((w, i) => (share(w) === most ? [i] : [])) : []
}

export function criticalFinding(weeks: Critical['weeks']): string {
  const hot = hotWeeks(weeks), w = weeks[hot[0]]
  if (!hot.length) return 'No week of the year was critical'
  const often = `critical in ${w.critical} of ${w.known} years`
  if (hot.length === 1) return `The week of ${weekSpan(hot[0])} was ${often}, more often than any other`
  if (hot.length === 2) return `The weeks of ${weekSpan(hot[0])} and ${weekSpan(hot[1])} were ${often}, more often than any other`
  return `${hot.length} weeks were each ${often}, more often than any other`
}

/** "97 of the last 180 days were above normal for their date"; `days` starts with an article or a number. */
export const aboveNormal = (above: number, days: string): string =>
  above > 1 ? `${above} of ${days} were above normal for their date` : `${above ? '1' : 'None'} of ${days} was above normal for its date`

/** What the last days show against the same dates of earlier years. */
export function lastDaysFinding(name: string, w: { value: number; higher_than_years: number; n_years: number } | null, from: string, to: string): string {
  const when = from.slice(5, 7) === to.slice(5, 7) ? `${Number(from.slice(8))} to ${dayAndMonth(to)}` : `${dayAndMonth(from)} to ${dayAndMonth(to)}`
  if (!w) return `${name}, ${when}: too few earlier years to compare with`
  const n = Math.round(w.value).toLocaleString('en-US'), start = `${name} made ${n} detections from ${when}`
  if (w.higher_than_years === w.n_years) return `${start}, more than on the same dates of any earlier year`
  if (w.higher_than_years === 0) return `${start}, fewer than on the same dates of any earlier year`
  return `${start}, more than on the same dates of ${w.higher_than_years} of ${w.n_years} earlier years`
}
