// What the pointer found: a short tip while hovering, a card with everything the record says after a click.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useApi, type Observations, type ObsRecord } from '../../api'
import { detections, latitudes } from '../../atlas/words'
import { Icon } from '../../components/ui'
import { loadOutlines } from '../../record/client'
import { ORBITS, PLATFORMS } from '../../record/orbit'
import { SENSOR_DARK, SENSOR_NAME } from '../../stage/colours'
import type { FireHit } from '../../stage/pick'
import { useApp } from '../../state'
import { fmtDate, fmtNum } from '../../util'
import { dateOfHit, selectFire } from '../actions'
import { shortName } from '../area'
import { current } from '../current'
import { useGlobe, type CellPick } from '../store'
import type { Surface } from '../surface'
import { clock, localClock, zoneOf } from '../time'

const place = (h: { lon: number; lat: number }) => `${Math.abs(h.lat).toFixed(3)}° ${h.lat < 0 ? 'S' : 'N'}, ${h.lon.toFixed(3)}° E`
const VIIRS_CLASS = ['not given', 'low', 'nominal', 'high']
const TYPE = ['presumed vegetation fire', 'active volcano', 'other static source on land', 'offshore', 'not given (near-real-time record)']
const confidence = (h: FireHit) => (ORBITS[h.platform].instrument === 'MODIS' ? `${h.confidence} of 100, ${h.confidence < 30 ? 'low' : h.confidence < 80 ? 'nominal' : 'high'}` : VIIRS_CLASS[h.confidence])
const power = (mw: number) => (mw <= 0 ? 'not reported' : `${fmtNum(mw, mw < 100 ? 1 : 0)} MW`)

export function HoverTip() {
  const h = useGlobe((s) => s.hover), info = useGlobe((s) => s.columns)
  if (!h || (!h.hit && !h.cell)) return null
  const flip = h.x > window.innerWidth - 260
  return (
    <div className="hud pointer-events-none absolute z-20 whitespace-nowrap px-2.5 py-1.5 text-xs" style={{ left: h.x + (flip ? -14 : 14), top: h.y + 14, transform: flip ? 'translateX(-100%)' : undefined }} aria-hidden>
      {h.hit ? <span className="num flex items-center gap-2"><span className="h-2.5 w-2.5" style={{ background: SENSOR_DARK[h.hit.platform] }} />{SENSOR_NAME[h.hit.platform]}<span className="text-muted">{clock(h.hit.minute)} UTC</span>{power(h.hit.frp)}</span>
        : h.cell && <span className="num">{fmtNum(h.cell.cell.value, h.cell.cell.value < 10 ? 1 : 0)} {info?.unit}<span className="text-muted"> in a {h.cell.size}° cell</span></span>}
    </div>
  )
}

function Card({ title, colour, onClose, children, testid }: { title: string; colour?: string; onClose: () => void; children: ReactNode; testid: string }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <section className="hud p-3.5 text-[13px]" aria-label={title} data-testid={testid}>
      <div className="mb-2 flex items-center gap-2">
        {colour && <span aria-hidden className="h-3.5 w-3.5" style={{ background: colour }} />}<h2 className="font-bold">{title}</h2>
        <button type="button" className="-mr-1.5 -mt-1.5 ml-auto flex h-8 w-8 items-center justify-center hover:bg-hover active:bg-soft max-lg:h-11 max-lg:w-11" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      {children}
    </section>
  )
}
const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="grid grid-cols-[6.25rem_1fr] gap-2 py-[3px]"><dt className="text-muted">{k}</dt><dd className="num min-w-0">{children}</dd></div>

export function FireCard({ stage }: { stage: Surface | null }) {
  const hit = useGlobe((s) => s.hit), date = useApp((s) => s.date), manifest = useGlobe((s) => s.manifest)
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => { loadOutlines().then((o) => setNames(Object.fromEntries(o.map((r) => [r.id, shortName(r.name)]))), () => { /* the province line is left out */ }) }, [])
  if (!hit) return null
  const day = dateOfHit(hit, date, current.days?.last ?? 0), id = hit.province ? manifest?.provinces[hit.province - 1] ?? null : null, zone = zoneOf(id, hit.lon), local = localClock(hit.minute, zone)
  return (
    <Card title={`${SENSOR_NAME[hit.platform]} detection`} colour={SENSOR_DARK[hit.platform]} onClose={() => selectFire(stage, null)} testid="fire-card">
      <dl>
        <Row k="Seen at">{fmtDate(day)}, {clock(hit.minute)} UTC<br /><span className="text-muted">{local.time} {zone}{local.nextDay ? ', next day' : ''}, {hit.night ? 'night' : 'daylight'} pass</span></Row>
        <Row k="Fire power">{power(hit.frp)}</Row>
        <Row k="Confidence">{confidence(hit)}</Row>
        <Row k="Type">{TYPE[hit.type]}</Row>
        <Row k="Pixel">{hit.exact ? `${fmtNum(hit.scanKm * 1000)} × ${fmtNum(hit.trackKm * 1000)} m` : 'overpass not known'}</Row>
        <Row k="Position">{place(hit)}{id && names[id] ? <><br /><span className="text-muted">{names[id]}</span></> : null}</Row>
      </dl>
      <SourceRecord hit={hit} day={day} />
    </Card>
  )
}

/** The unrounded FIRMS record, when the analysis server is awake. */
function SourceRecord({ hit, day }: { hit: FireHit; day: string }) {
  const url = useMemo(() => {
    const q = new URLSearchParams({ start: day, end: day, window_start: day, window_end: day, platforms: hit.platform, modis_min_conf: '0', viirs_conf: 'low,nominal,high', types: '0,1,2,3,unknown', daynight: 'D,N', aoi: 'none', grid: '0.1', limit: '60',
      bbox: [hit.lon - 0.002, hit.lat - 0.002, hit.lon + 0.002, hit.lat + 0.002].map((v) => v.toFixed(4)).join() })
    return `/api/observations?${q}`
  }, [hit, day])
  const q = useApi<Observations>(url), r = q.data ? nearest(q.data.records, hit) : null
  if (q.error) return <p className="mt-2 border-t border-white/15 pt-2 text-xs text-muted">Shown in steps of 4.6 % for power and 85 × 33 m for position. The exact record needs the analysis server, which does not answer now.</p>
  if (!r) return <p className="mt-2 border-t border-white/15 pt-2 text-xs text-muted">{q.data ? 'Shown in steps of 4.6 % for power and 85 × 33 m for position.' : 'Fetching the exact FIRMS record.'}</p>
  return (
    <p className="num mt-2 border-t border-white/15 pt-2 text-xs leading-relaxed text-muted" data-testid="source-record">FIRMS record: {r.lat.toFixed(5)}, {r.lon.toFixed(5)}, {r.acq_hhmm.slice(0, 2)}:{r.acq_hhmm.slice(2)} UTC, {r.frp === null ? 'no FRP' : `${r.frp} MW`}, {r.source_product}{r.version ? `, version ${r.version}` : ''}</p>
  )
}

function nearest(rows: ObsRecord[], h: FireHit): ObsRecord | null {
  const off = (r: ObsRecord) => Math.hypot(r.lon - h.lon, r.lat - h.lat) + Math.abs(Number(r.acq_hhmm.slice(0, 2)) * 60 + Number(r.acq_hhmm.slice(2)) - h.minute) * 1e-4 + (r.frp && h.frp ? Math.abs(Math.log(r.frp / h.frp)) * 1e-3 : 0)
  return rows.reduce<ObsRecord | null>((best, r) => (!best || off(r) < off(best) ? r : best), null)
}

export function CellCard({ stage }: { stage: Surface | null }) {
  const pick = useGlobe((s) => s.cell), info = useGlobe((s) => s.columns), set = useApp((s) => s.set)
  if (!pick || !info) return null
  const close = () => { stage?.pickColumn(-1); useGlobe.getState().set({ cell: null }); set({ selectedCell: null }) }
  return <Card title={`Cell of ${pick.size}°`} onClose={close} testid="cell-card"><CellBody pick={pick} name={info.name} unit={info.unit} /></Card>
}
function CellBody({ pick, name, unit }: { pick: CellPick; name: string; unit: string }) {
  const { cell, size } = pick, w = cell.ci * size - 180, s = cell.cj * size - 90
  return (
    <>
      <dl>
        <Row k={name}><b>{fmtNum(cell.value, cell.value < 10 ? 2 : 0)}</b> {unit}</Row>
        {PLATFORMS.map((p, i) => <Row key={p} k={SENSOR_NAME[p]}>{detections(cell.by[i])}</Row>)}
        <Row k="Cell">{w.toFixed(2)}° to {(w + size).toFixed(2)}° E<br />{latitudes(s, size)}</Row>
      </dl>
      <p className="mt-2 text-xs leading-snug text-muted">A cell with detections is not a burned area, and degree cells shrink away from the equator.</p>
    </>
  )
}
