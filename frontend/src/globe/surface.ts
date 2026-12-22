// What the chosen day, area and layer need from the thing that draws them: the globe (stage/engine) or the flat map (flat/chart).
import type { Instances } from '../record/frame'
import type { Manifest } from '../record/format'
import type { Pass, Platform } from '../record/orbit'
import { EARTH_KM } from '../record/geo'
import type { Pose } from '../stage/camera'
import type { ColumnCell } from '../stage/columns'
import type { Light } from '../stage/engine'
import type { ImagerySource } from '../stage/imagery'
import type { Rings } from '../stage/lines'
import type { FireHit } from '../stage/pick'

export type RecordGrid = Pick<Manifest, 'box' | 'steps_per_degree' | 'platforms' | 'frp'>
/** Camera distance of the globe, in Earth radii, that shows about `km` kilometres, and back. Links store the distance. */
export const distOf = (km: number): number => (km * 1.6) / EARTH_KM
export const kmOf = (dist: number): number => (dist * EARTH_KM) / 1.6

export interface Insets { left: number; right: number; top: number; bottom: number }

export interface Surface {
  setLight(light: Light): void
  setColourBy(by: 'energy' | 'sensor'): void
  setPicture(source: ImagerySource | null, settled?: boolean): void
  loadSky(): Promise<void>
  loadCraft(): Promise<void>
  setOutlines(all: Rings, country: Rings, chosen: Rings): void
  /** The square that another page asked to see. */
  setSpot(rings: Rings): void
  setDay(date: string): void
  setPasses(passes: Partial<Record<Platform, Pass[]>>, shown: Iterable<Platform>): void
  setFires(d: Instances | null, grid: RecordGrid): void
  refreshFires(): void
  setMarker(hit: FireHit | null): void
  setLayer(layer: 'fires' | 'columns'): void
  setColumns(cells: ColumnCell[], size: number, max: number, height: number): void
  pickColumn(index: number): void
  /** Space that the panels take, so that what is shown sits in the middle of the rest. */
  setInsets(insets: Insets): void
  readonly viewHeight: number
  /** Brings a box (west, south, east, north) into view, between the panels. */
  showBox(box: readonly number[], ms?: number): void
  /** Moves to a place, as a link or another page names it. `ms` 0 jumps there. */
  visit(pose: Pose, ms?: number): void
}
