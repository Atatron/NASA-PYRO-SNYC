// All events of two sensors on one line, to scale: what only one saw left and right, what both saw where the two overlap.
import { useWidth } from '../atlas/useWidth'
import type { Harmonization } from '../harmonization'
import { SERIES_COLOR } from '../theme'
import { fmtNum } from '../util'

export function Matched({ s, modis, viirs }: { s: Harmonization['stage2']; modis: string; viirs: string }) {
  const [box, width] = useWidth<HTMLDivElement>(), n = s.class_counts, m = SERIES_COLOR[s.modis_platforms.length > 1 ? 'MODIS' : s.modis_platforms[0]], v = SERIES_COLOR[s.viirs_series], tol = s.tolerance_min
  const parts = [
    { id: 'modis_only_no_evidence', color: m, soft: true, text: `${modis} only. Whether VIIRS looked at that time is unknown` },
    { id: 'modis_only_proxy', color: m, soft: false, text: `${modis} only, although VIIRS reported fires nearby within ${tol} minutes` },
    { id: 'matched', color: 'var(--c-ink)', soft: false, text: `Both, in the same cell and at most ${tol} minutes apart` },
    { id: 'viirs_only_proxy', color: v, soft: false, text: `${viirs} only, although MODIS reported fires nearby within ${tol} minutes` },
    { id: 'viirs_only_no_evidence', color: v, soft: true, text: `${viirs} only. Whether MODIS looked at that time is unknown` },
  ].map((p) => ({ ...p, n: n[p.id] ?? 0 }))
  const total = Math.max(1, parts.reduce((a, p) => a + p.n, 0)), at = parts.map((_, i) => (parts.slice(0, i).reduce((a, p) => a + p.n, 0) / total) * width), end = (i: number) => (i + 1 < parts.length ? at[i + 1] : width), Y = 34, H = 64
  const bracket = (a: number, b: number, y: number, dir: 1 | -1) => `M${a + 0.5} ${y + 6 * dir}V${y}H${b - 0.5}V${y + 6 * dir}`
  return (
    <div data-testid="matched">
      <div ref={box} style={{ height: Y * 2 + H }}>
        {width > 0 && (
          <svg width={width} height={Y * 2 + H} role="img" aria-label={parts.map((p) => `${fmtNum(p.n)}: ${p.text}`).join('. ')}>
            <text x={0} y={14} fontSize={13} fill="var(--c-ink)" className="num">{fmtNum(s.events.modis)} events of {modis}</text><path d={bracket(0, end(2), 22, 1)} fill="none" stroke="var(--c-edge)" />
            {parts.map((p, i) => <rect key={p.id} x={at[i]} y={Y} width={Math.max(0, end(i) - at[i] - 1)} height={H} fill={p.color} fillOpacity={p.soft ? 0.42 : 1} />)}
            <path d={bracket(at[2], width, Y + H + 12, -1)} fill="none" stroke="var(--c-edge)" /><text x={width} y={Y + H + 30} textAnchor="end" fontSize={13} fill="var(--c-ink)" className="num">{fmtNum(s.events.viirs)} events of {viirs}</text>
          </svg>
        )}
      </div>
      <ul className="mt-5 max-w-[60rem] text-sm">
        {parts.map((p) => <li key={p.id} className="grid grid-cols-[0.75rem_5.5rem_minmax(0,1fr)] items-baseline gap-x-3 border-t border-line py-2"><span aria-hidden className="h-3 w-3 self-center" style={{ background: p.color, opacity: p.soft ? 0.42 : 1 }} /><b className="num text-right">{fmtNum(p.n)}</b><span className="text-muted">{p.text}</span></li>)}
      </ul>
    </div>
  )
}

/** How far apart the two passes of a pair were. */
export function Apart({ s }: { s: Harmonization['stage2'] }) {
  const bins = s.dt_minutes.histogram, top = Math.max(1, ...bins.map((b) => b.n))
  if (!bins.length) return null
  return (
    <figure data-testid="apart">
      <figcaption className="text-sm text-muted">Minutes between the two passes of a pair{s.dt_minutes.median !== null && <>; half of them at most <b className="num text-ink">{fmtNum(s.dt_minutes.median)}</b></>}</figcaption>
      <div className="mt-3 flex h-28 items-end gap-px">{bins.map((b) => <div key={b.from_min} title={`${b.from_min} to ${b.to_min} minutes: ${fmtNum(b.n)} pairs`} className="flex-1 bg-ink" style={{ height: `${Math.max(1, (b.n / top) * 100)}%` }} />)}</div>
      <div className="num mt-1 flex justify-between border-t border-edge pt-1 text-xs text-muted"><span>{bins[0].from_min}</span><span>{bins[bins.length - 1].to_min} min</span></div>
    </figure>
  )
}
