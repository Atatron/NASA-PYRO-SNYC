// Shared scales of the figures that run from January to December.
import { MONTHS } from '../util'

/** First slot of every month in a year of 366 places. */
export const MONTH_SLOT = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335]
const monthOf = (slot: number) => MONTH_SLOT.filter((m) => m <= slot).length - 1
/** "14 October" for slot 287. */
export const slotDate = (slot: number): string => `${slot - MONTH_SLOT[monthOf(slot)] + 1} ${MONTHS[monthOf(slot)]}`
/** A day of the 365-day calendar of the season rules as a slot. */
export const slotOf365 = (day: number): number => (day > 59 ? day : day - 1)

/** Three or four round values for a scale that starts at zero. */
export function ticks(max: number, most = 4): number[] {
  if (!(max > 0)) return []
  const raw = max / most, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => max / s <= most)!
  return Array.from({ length: Math.floor(max / step) }, (_, i) => (i + 1) * step)
}
