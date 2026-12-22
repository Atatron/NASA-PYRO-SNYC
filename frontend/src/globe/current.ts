import type { Instances } from '../record/frame'
import type { Surface } from './surface'

/** The globe or flat map on screen and the detections it draws, for the cells, the cards and other pages. Outside the store: nothing renders from it. */
export const current: { surface: Surface | null; days: Instances | null } = { surface: null, days: null }
