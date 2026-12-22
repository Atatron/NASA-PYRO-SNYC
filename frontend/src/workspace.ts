// UI-only grouping of the pages (no data logic). The page ids of the URL hash (#page=…) are the ones of UI 1.x,
// so every existing link still opens the same content.
import { create } from 'zustand'
import type { AppState, Page } from './state'

export type WorkspaceId = 'explore' | 'calendar' | 'insights' | 'harmonization' | 'methods'

export const WORKSPACES: { id: WorkspaceId; label: string; short?: string; icon: string; page: Page; hint: string }[] = [
  { id: 'explore', label: 'Globe', icon: 'globe', page: 'explore', hint: 'Fires, satellites and smoke of any day since November 2000' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar', page: 'calendar', hint: 'Every day of the record at a glance' },
  { id: 'insights', label: 'Insights', icon: 'lineChart', page: 'insights', hint: 'This season against the past, seasonal history and climate' },
  { id: 'harmonization', label: 'Harmonization', short: 'Harmonize', icon: 'layers', page: 'harmonization', hint: 'How the sensors are put on one scale, tested on years held back' },
  { id: 'methods', label: 'Methods', icon: 'database', page: 'data', hint: 'Data inventory, methods, imports and exports' },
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
  return { page: w.page, ...(w.id === 'calendar' ? { series: 'FUSED', metric: 'detections' as const } : {}) }
}

interface ViewState {
  insView: 'tracker' | 'climate' // page=insights shows the season tracker or the climate (ENSO / IOD) view
  wbView: 'series' | 'records' // page=workbench shows the sensor workbench or the source records
  demoHidden: boolean
  stage: 'default' | 'theater' | 'fullscreen' // size of the flat map (UI only, not in the URL)
  noGlobe: string | null // why the globe cannot be drawn here
  set: (p: Partial<Omit<ViewState, 'set'>>) => void
}

function readHidden() { try { return sessionStorage.getItem('pyrosync-demo-bar') === 'hidden' } catch { return false } }

export const useView = create<ViewState>((set) => ({
  insView: 'tracker',
  wbView: 'series',
  demoHidden: readHidden(),
  stage: 'default',
  noGlobe: null,
  set: (p) => set(p),
}))
