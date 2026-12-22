import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCache, getFile, getJSON } from '../api'
import { fileOfOwnArea, keptArea, openAreaFile, saveArea } from './ownArea'

const square = (name?: string) => ({ type: 'Feature', properties: name ? { name } : {}, geometry: { type: 'Polygon', coordinates: [[[113, -3], [114, -3], [114, -2], [113, -2], [113, -3]]] } })
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A server that knows only the areas it was told, and forgets them on demand. Its copies answer in turn, and each knows only what it was told itself. */
function server(copies = 1) {
  const known = Array.from({ length: copies }, () => new Set<string>()), asked: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const mine = known[asked.length % copies]
    asked.push(`${init?.method ?? 'GET'} ${url}`)
    if (init?.method === 'POST') { const { geojson, name } = JSON.parse(String(init.body)) as { geojson: ReturnType<typeof square>; name: string }; mine.add('custom:abc'); return answer({ id: 'custom:abc', feature: { ...(geojson.type === 'Feature' ? geojson : square()), properties: { name } } }) }
    return mine.has('custom:abc') ? answer({ total: 7 }) : answer({ detail: 'Unknown area', kind: 'aoi' }, 422)
  }))
  return { asked, forget: () => { known.forEach((k) => { k.clear() }) } }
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
    s.forget()
    expect(await getJSON('/api/daily?aoi=custom%3Aabc&start=2026-01-01')).toEqual({ total: 7 })
    expect(s.asked.slice(1)).toEqual(['GET /api/daily?aoi=custom%3Aabc&start=2026-01-01', 'POST /api/aoi', 'GET /api/daily?aoi=custom%3Aabc&start=2026-01-01'])
  })

  it('leave the refusal standing when this browser does not know the area either', async () => {
    const s = server()
    await expect(getJSON('/api/daily?aoi=custom%3Axyz')).rejects.toThrow('Unknown area')
    expect(s.asked).toHaveLength(1)
  })

  it('reach every copy of the server, because each keeps its own list', async () => {
    for (const copies of [2, 3]) {
      const s = server(copies)
      clearCache()
      await saveArea(square(), 'Drawn area')
      s.forget()
      expect(await getJSON('/api/daily?aoi=custom%3Aabc')).toEqual({ total: 7 })
    }
  })

  it('come along when a file about them is fetched', async () => {
    const s = server(2)
    await saveArea(square(), 'Drawn area')
    s.forget()
    expect(await (await getFile('/api/export/daily.zip?aoi=custom%3Aabc')).data.text()).toBe('{"total":7}')
  })

  it('are not sent over and over for a refusal that has another reason', async () => {
    const s = server()
    await saveArea(square(), 'Drawn area')
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { s.asked.push(url); return answer({ detail: 'These days hold too many records.' }, 422) }))
    await expect(getFile('/api/export/observations.zip?aoi=custom%3Aabc')).rejects.toThrow('too many records')
    expect(s.asked).toHaveLength(2)
  })

  it('leave files about every other area to the browser', () => {
    const s = server()
    for (const area of ['region%3Aindonesia', 'none', 'circle%3A-2%2C113%2C40', 'custom%3Axyz']) expect(fileOfOwnArea(`/api/export/daily.zip?aoi=${area}`)).toBe(false)
    expect(s.asked).toEqual([])
  })

  it('survive storage that holds something else', () => {
    localStorage.setItem('pyrosync-areas', '{"a":1}')
    expect(keptArea('custom:abc')).toBeNull()
    localStorage.setItem('pyrosync-areas', '[1,{"id":3}]')
    expect(keptArea('custom:abc')).toBeNull()
  })
})
