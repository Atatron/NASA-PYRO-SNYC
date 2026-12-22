// UI-only grouping of the pages (no data logic). The page ids of the URL hash (#page=…) are the ones of UI 1.x,
// so every existing link still opens the same content.
import { create } from 'zustand'
import type { IconName } from './components/icons'
import type { AppState, Page } from './state'

export type WorkspaceId = 'explore' | 'calendar' | 'insights' | 'harmonization' | 'methods'

export const WORKSPACES: { id: WorkspaceId; label: string; short?: string; icon: IconName; page: Page; hint: string }[] = [
  { id: 'explore', label: 'Globe', icon: 'globe', page: 'explore', hint: 'Fires, satellites and smoke of any day since November 2000' },
  { id: 'calendar', label: 'Calendar', icon: 'days', page: 'calendar', hint: 'Every day of the record at a glance' },
  { id: 'insights', label: 'Insights', icon: 'season', page: 'insights', hint: 'This season against the past, seasonal history and climate' },
  { id: 'harmonization', label: 'Harmonization', short: 'Harmonize', icon: 'pixels', page: 'harmonization', hint: 'How the sensors are put on one scale, tested on years held back' },
  { id: 'methods', label: 'Methods', icon: 'sum', page: 'data', hint: 'How the numbers are made, their limits and sources, and all files' },
]

export function workspaceOf(p: Page): WorkspaceId {
  if (p === 'story') return 'explore'
  if (p === 'history') return 'insights'
  if (p === 'workbench') return 'harmonization'
  if (p === 'data') return 'methods'
  return p
}

/** What changes when a workspace is opened: the calendar starts on the harmonized series, any sensor can be chosen there. */
export function openWorkspace(w: (typeof WORKSPACES)[number]): Partial<AppState> {
  return { page: w.page, ...(w.id === 'explore' ? { surface: 'globe' as const } : w.id === 'calendar' ? { series: 'FUSED', metric: 'detections' as const } : {}) }
}

export type OwnAreaStep = 'choose' | 'Rectangle' | 'Polygon'

export interface ViewState {
  insView: 'tracker' | 'climate' // page=insights shows the season tracker or the climate (ENSO / IOD) view
  year: number | null // the year that Insights is about; null: the last one of the record
  wbView: 'series' | 'records' // page=workbench shows the satellites side by side or the source records
  metView: 'method' | 'files' // page=data shows how the numbers are made, or the files out and in
  noGlobe: string | null // why the globe cannot be drawn here
  ownArea: OwnAreaStep | null // drawing or opening an area of one's own on the flat map
  set: (p: Partial<Omit<ViewState, 'set'>>) => void
}

/** The part of a page that is open, as links name it. The first part of every page has no name. */
export function partOf(page: Page, v: Pick<ViewState, 'insView' | 'wbView' | 'metView'>): string | null {
  if (page === 'insights') return v.insView === 'climate' ? 'oceans' : null
  if (page === 'workbench') return v.wbView === 'records' ? 'records' : null
  return page === 'data' && v.metView === 'files' ? 'files' : null
}

export function readView(hash: string): Pick<ViewState, 'insView' | 'wbView' | 'metView' | 'year'> {
  const h = new URLSearchParams(hash.replace(/^#/, '')), part = h.get('part'), year = h.get('year') ?? ''
  return { insView: part === 'oceans' ? 'climate' : 'tracker', wbView: part === 'records' ? 'records' : 'series', metView: part === 'files' ? 'files' : 'method', year: /^20\d\d$/.test(year) ? Number(year) : null }
}

export const useView = create<ViewState>((set) => ({
  ...readView(typeof window === 'undefined' ? '' : window.location.hash),
  noGlobe: null,
  ownArea: null,
  set: (p) => set(p),
}))
