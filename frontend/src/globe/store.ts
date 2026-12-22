// What the globe currently shows. The app state holds what was asked for; this holds what is on screen.
import { create } from 'zustand'
import type { Manifest } from '../record/format'
import type { FrameCounts, Cell } from '../record/frame'
import type { DaySource } from '../record/client'
import type { Pass, Platform } from '../record/orbit'
import type { Pose } from '../stage/camera'
import type { FireHit } from '../stage/pick'
import type { AreaShape } from './area'

export interface CellPick { cell: Cell; size: number }
export interface ColumnsInfo { max: number; size: number; name: string; unit: string; status: string | null; source: string | null }

interface GlobeState {
  /** Live clock: minutes from 00:00 UTC, null for the whole day. Changes on every frame during playback. */
  minute: number | null
  playing: boolean
  /** False until it is known whether the packed record can be used. */
  ready: boolean
  manifest: Manifest | null
  source: DaySource
  counts: FrameCounts | null
  /** Detections per ten minutes and platform on the last day of the window, inside the area. */
  bins: Record<Platform, Uint32Array> | null
  passes: Partial<Record<Platform, Pass[]>>
  shape: AreaShape | null
  columns: ColumnsInfo | null
  picture: { name: string; date: string } | null
  imagery: { wanted: number; ready: number; missing: number }
  /** Camera distance in Earth radii when it last came to rest. */
  reach: number
  loading: boolean
  error: string | null
  hit: FireHit | null
  cell: CellPick | null
  hover: { x: number; y: number; hit: FireHit | null; cell: CellPick | null } | null
  /** Radius in km of the next circle to analyse. */
  radius: number
  /** Where another page sends the camera; the globe flies there when it is next on screen. */
  goal: Pose | null
  set: (p: Partial<Omit<GlobeState, 'set'>>) => void
}

export const useGlobe = create<GlobeState>((set) => ({
  minute: null, playing: false, ready: false, reach: 0.95, manifest: null, source: 'pack', counts: null, bins: null, passes: {}, shape: null, columns: null, picture: null,
  imagery: { wanted: 0, ready: 0, missing: 0 }, loading: true, error: null, hit: null, cell: null, hover: null, radius: 100, goal: null,
  set: (p) => set(p),
}))
