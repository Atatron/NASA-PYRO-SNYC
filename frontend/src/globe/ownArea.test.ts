import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCache, getJSON } from '../api'
import { keptArea, openAreaFile, saveArea } from './ownArea'

const square = (name?: string) => ({ type: 'Feature', properties: name ? { name } : {}, geometry: { type: 'Polygon', coordinates: [[[113, -3], [114, -3], [114, -2], [113, -2], [113, -3]]] } })
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A server that knows only the areas it was told, and forgets them on demand. */
function server() {
  const known = new Set<string>(), asked: string[] = []
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`)
    if (init?.method === 'POST') { const { geojson, name } = JSON.parse(String(init.body)) as { geojson: ReturnType<typeof square>; name: string }; known.add('custom:abc'); return answer({ id: 'custom:abc', feature: { ...geojson, properties: { name } } }) }
    return known.has('custom:abc') ? answer({ total: 7 }) : answer({ detail: { kind: 'aoi', message: 'Unknown area' } }, 422)
  })
  vi.stubGlobal('fetch', f)
  return { known, asked }
}

beforeEach(() => {
  const box = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v) } })
  clearCache()
})
afterEach(() => { vi.unstubAllGlobals() })

describe('areas of the visitor', () => {
  it('are kept in the browser under the id that the server gives them', async () => {
    server()
    expect(await saveArea(square(), 'Drawn area')).toBe('custom:abc')
    expect(keptArea('custom:abc')?.properties).toEqual({ name: 'Drawn area' })
    expect(keptArea('custom:other')).toBeNull()
  })

  it('take their name from the file, else from the file name', async () => {
    server()
    await openAreaFile(new File([JSON.stringify(square('Sebangau'))], 'upload.geojson'))
    expect(keptArea('custom:abc')?.properties).toEqual({ name: 'Sebangau' })
    await openAreaFile(new File([JSON.stringify({ type: 'FeatureCollection', features: [square()] })], 'my forest.geojson'))
    expect(keptArea('custom:abc')?.properties).toEqual({ name: 'my forest' })
  })

  it('refuse files that are not GeoJSON or too large', async () => {
    server()
    await expect(openAreaFile(new File(['{"type":'], 'a.json'))).rejects.toThrow('no GeoJSON')
    await expect(openAreaFile({ size: 6e6 } as File)).rejects.toThrow('larger than 5 MB')
  })

  it('are sent again when the server has forgotten them', async () => {
    const s = server()
    await saveArea(square(), 'Drawn area')
    s.known.clear()
    expect(await getJSON('/api/daily?aoi=custom%3Aabc&start=2026-01-01')).toEqual({ total: 7 })
    expect(s.asked.slice(1)).toEqual(['GET /api/daily?aoi=custom%3Aabc&start=2026-01-01', 'POST /api/aoi', 'GET /api/daily?aoi=custom%3Aabc&start=2026-01-01'])
  })

  it('leave the refusal standing when this browser does not know the area either', async () => {
    const s = server()
    await expect(getJSON('/api/daily?aoi=custom%3Axyz')).rejects.toThrow('Unknown area')
    expect(s.asked).toHaveLength(1)
  })

  it('survive storage that holds something else', () => {
    localStorage.setItem('pyrosync-areas', '{"a":1}')
    expect(keptArea('custom:abc')).toBeNull()
    localStorage.setItem('pyrosync-areas', '[1,{"id":3}]')
    expect(keptArea('custom:abc')).toBeNull()
  })
})
