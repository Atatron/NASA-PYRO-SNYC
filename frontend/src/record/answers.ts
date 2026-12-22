// Finished answers. The questions that the pages ask before a visitor changes anything were put to the server's own code when the
// record was packed, so those pages stand without the server. Any other question goes to the server.
import { useEffect, useState } from 'react'
import { useApi, type Q } from '../api'
import { loadAnswers, loadCounts, loadHistory } from './client'
import { usePacked } from './usePacked'

export interface Finished { path: string; params: Record<string, string>; answer: unknown }
const FILE: Record<string, (region: string) => Promise<Finished[]>> = {
  '/api/insights/recurrence': loadAnswers, '/api/insights/anomaly_cells': loadAnswers, '/api/elevated': loadAnswers, '/api/history': loadHistory, '/api/daily': loadCounts,
}

const parse = (url: string) => new URL(url, 'http://pyrosync')
const inOrder = (v: string) => v.split(',').sort().join() // the order of a list says nothing

/** Does this answer belong to the question in `url`? Every parameter has to agree, except the one that only names the revision. */
export function answersTo(f: Finished, url: string): boolean {
  const { pathname, searchParams } = parse(url), asked = [...searchParams.keys()].filter((k) => k !== '_rev')
  return f.path === pathname && asked.length === Object.keys(f.params).length && asked.every((k) => k in f.params && inOrder(f.params[k]) === inOrder(searchParams.get(k)!))
}

/** The area of a question that may be among the finished ones, or null. */
export function packedArea(url: string | null, areas: Record<string, unknown> | undefined): string | null {
  if (!url || !areas) return null
  const { pathname, searchParams } = parse(url), aoi = searchParams.get('aoi') ?? ''
  return pathname in FILE && aoi.startsWith('region:') && aoi.slice(7) in areas ? aoi.slice(7) : null
}

/** Like useApi, but a question whose answer is packed never waits for the server. */
export function useAnswer<T>(url: string | null): Q<T> {
  const manifest = usePacked(), area = packedArea(url, manifest?.daily), [got, setGot] = useState<{ url: string; data: T | null }>({ url: '', data: null })
  useEffect(() => {
    if (!url || !area) return
    let stale = false
    const put = (data: T | null) => { if (!stale) setGot({ url, data }) }
    FILE[parse(url).pathname](area).then((all) => put((all.find((f) => answersTo(f, url))?.answer as T | undefined) ?? null), () => put(null))
    return () => { stale = true }
  }, [url, area])
  const looked = got.url === url, api = useApi<T>(url && manifest !== undefined && (!area || (looked && !got.data)) ? url : null)
  if (url && area && looked && got.data) return { data: got.data, loading: false, error: null, url }
  return { ...api, loading: !!url && !api.data && !api.error }
}
