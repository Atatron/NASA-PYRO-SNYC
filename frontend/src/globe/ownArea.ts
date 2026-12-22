// Areas that the visitor drew or opened from a file. An online server forgets them when it goes to sleep, so the browser keeps them too.
import { getFile, onUnknownArea, postJSON } from '../api'
import { downloadBlob, saveFrom } from '../util'

type Feature = GeoJSON.Feature
interface Kept { id: string; feature: Feature }
const KEY = 'pyrosync-areas', KEPT = 12, LARGEST_FILE = 5e6

function read(): Kept[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((x): x is Kept => typeof x?.id === 'string' && typeof x?.feature === 'object' && x.feature !== null) : []
  } catch { return [] }
}
export const keptArea = (id: string): Feature | null => read().find((k) => k.id === id)?.feature ?? null

/** Hands an area to the server, which checks it and gives it an id that depends only on its shape. */
export async function saveArea(geojson: unknown, name: string): Promise<string> {
  const { id, feature } = await postJSON<Kept>('/api/aoi', { geojson, name: name.slice(0, 60) })
  try { localStorage.setItem(KEY, JSON.stringify([{ id, feature }, ...read().filter((k) => k.id !== id)].slice(0, KEPT))) } catch { /* storage full or switched off: the area lasts as long as the server remembers it */ }
  return id
}

/** The name that a GeoJSON file gives its area. */
function nameIn(g: unknown): string | null {
  const f = g as { properties?: { name?: unknown } | null; features?: unknown[] } | null, name = f?.features?.length === 1 ? nameIn(f.features[0]) : f?.properties?.name
  return typeof name === 'string' && name.trim() ? name.trim() : null
}

export async function openAreaFile(file: File): Promise<string> {
  if (file.size > LARGEST_FILE) throw new Error('This file is larger than 5 MB. Simplify the outline first.')
  let geojson: unknown
  try { geojson = JSON.parse(await file.text()) } catch { throw new Error('This file holds no GeoJSON.') }
  return saveArea(geojson, nameIn(geojson) ?? file.name.replace(/\.[^.]+$/, ''))
}

const areaIn = (url: string) => new URL(url, 'http://localhost').searchParams.get('aoi') ?? ''

/** Called when a request names an area that the server does not know: sends the area again, true if it was kept here. */
export async function sendAgain(url: string): Promise<boolean> {
  const id = areaIn(url), feature = keptArea(id)
  if (!feature) return false
  const name = typeof feature.properties?.name === 'string' ? feature.properties.name : 'Drawn area'
  return (await postJSON<Kept>('/api/aoi', { geojson: feature, name })).id === id
}
onUnknownArea(sendAgain)

/** Saves a file about an area that this browser keeps. False: `url` names no such area, and the link can do its work alone. */
export function fileOfOwnArea(url: string): boolean {
  if (!keptArea(areaIn(url))) return false
  getFile(url).then((f) => { downloadBlob(f.data, f.name, f.data.type) }, () => { saveFrom(url) }) // refused: the browser says so in its list of downloads
  return true
}
