// Turns an area id of the app ('region:…', 'circle:…', 'custom:…', 'none') into something to draw, to fit and to filter by.
import { getJSON } from '../api'
import { EARTH_KM, DEG, RAD, circleRing } from '../record/geo'
import { loadOutlines } from '../record/client'
import type { Area } from '../record/frame'
import type { Manifest } from '../record/format'
import { keptArea } from './ownArea'

export type Box = [number, number, number, number]
export interface AreaShape { id: string; name: string; bbox: Box; rings: number[][]; area: Area }

const ARCHIVE: Box = [94, -12, 142, 7]
interface Feature { type: string; geometry?: Geometry | null; features?: Feature[]; properties?: { name?: string } | null }
interface Geometry { type: string; coordinates: unknown }

/** Outer and inner rings of a GeoJSON feature as flat [lon, lat, …] lists. */
export function ringsOf(f: Feature): number[][] {
  if (f.features) return f.features.flatMap(ringsOf)
  const g = f.geometry ?? (f as unknown as Geometry)
  const flat = (polygon: number[][][]) => polygon.map((ring) => ring.flatMap(([x, y]) => [x, y]))
  if (g.type === 'Polygon') return flat(g.coordinates as number[][][])
  if (g.type === 'MultiPolygon') return (g.coordinates as number[][][][]).flatMap(flat)
  return []
}

export function boxOf(rings: number[][]): Box {
  let [w, s, e, n] = [180, 90, -180, -90]
  for (const r of rings) for (let i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); e = Math.max(e, r[i]); s = Math.min(s, r[i + 1]); n = Math.max(n, r[i + 1]) }
  return w > e ? ARCHIVE : [w, s, e, n]
}

const pairs = (ring: number[]): [number, number][] => Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], ring[i * 2 + 1]])
const polygon = (rings: number[][], bbox: Box): Area => ({ kind: 'polygon', rings: rings.map(pairs), bbox })

/** Region membership is packed with every detection, so a region needs no polygon test; other areas do. */
export function packedArea(id: string, m: Pick<Manifest, 'groups' | 'provinces'>): Area {
  const bit = m.groups.indexOf(id), index = m.provinces.indexOf(id)
  return bit >= 0 ? { kind: 'group', bit } : index >= 0 ? { kind: 'province', index: index + 1 } : null
}

export const shortName = (name: string) => name.replace(/ \(.*\)$/, '')

export async function resolveArea(aoi: string, packed: Manifest | null): Promise<AreaShape> {
  if (aoi === 'none') return { id: aoi, name: 'Whole archive', bbox: ARCHIVE, rings: [], area: null }
  if (aoi.startsWith('circle:')) {
    const [lat, lon, km] = aoi.slice(7).split(',').map(Number), d = (km / EARTH_KM) * DEG, x = d / Math.cos(lat * RAD)
    return { id: aoi, name: `Circle of ${km} km`, bbox: [lon - x, lat - d, lon + x, lat + d], rings: [circleRing(lon, lat, km)], area: { kind: 'circle', lon, lat, km } }
  }
  const id = aoi.slice(aoi.indexOf(':') + 1)
  if (aoi.startsWith('region:')) {
    const o = (await loadOutlines().catch(() => [])).find((r) => r.id === id)
    if (o) return { id: aoi, name: shortName(o.name), bbox: o.bbox, rings: o.rings, area: (packed && packedArea(id, packed)) ?? polygon(o.rings, o.bbox) }
  }
  const f = (keptArea(aoi) as Feature | null) ?? await getJSON<Feature>(aoi.startsWith('region:') ? `/api/regions/${encodeURIComponent(id)}.geojson` : `/api/aoi/${encodeURIComponent(aoi)}`)
  const rings = ringsOf(f), bbox = boxOf(rings)
  return { id: aoi, name: shortName(f.properties?.name ?? 'Drawn area'), bbox, rings, area: polygon(rings, bbox) }
}
