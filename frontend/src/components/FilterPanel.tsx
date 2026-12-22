// What counts as a detection: satellites, quality, kind of heat source, time of day, and the size of a grid cell.
import { useEffect, useRef, type ReactNode } from 'react'
import type { Inventory } from '../api'
import { useApp } from '../state'
import { SERIES_COLOR, cls, fmtNum } from '../util'
import { PLATFORMS } from '../record/orbit'
import { SENSOR_NAME } from '../stage/colours'

const USUAL = { modisMinConf: 30, viirsConf: ['nominal', 'high'], types: ['0', 'unknown'], daynight: ['D', 'N'], gridMode: 'auto', grid: 0.1 } as const
const KINDS: [string, string][] = [['0', 'Vegetation fire, presumed'], ['1', 'Active volcano'], ['2', 'Other fixed source on land'], ['3', 'Offshore'], ['unknown', 'No kind given yet']]
const CELLS: [number, string][] = [[0.25, '0.25°, about 28 km'], [0.1, '0.1°, about 11 km'], [0.05, '0.05°, about 6 km'], [0.01, '0.01°, about 1 km']]

interface Chosen { platforms?: string[]; modisMinConf: number; viirsConf: string[]; types: string[]; daynight: string[]; gridMode: string }

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Number of settings that differ from the usual ones, for the button. `available`: the satellites in the archive. */
export function changedFilters(s: Chosen, available?: string[]): number {
  return [!!available && !!s.platforms && available.some((p) => !s.platforms!.includes(p)), s.modisMinConf !== USUAL.modisMinConf, !same(s.viirsConf, USUAL.viirsConf),
    !same(s.types, USUAL.types), s.daynight.length !== 2, s.gridMode === 'manual'].filter(Boolean).length
}

/** What the present settings leave out, in words. */
export function leftOut(s: Chosen): string {
  const missing = (all: [string, string][], kept: string[]) => all.filter(([v]) => !kept.includes(v)).map(([, name]) => name)
  const parts = [
    ...(s.modisMinConf > 0 ? [`MODIS below confidence ${s.modisMinConf}`] : []),
    ...missing([['low', 'VIIRS of low confidence'], ['nominal', 'VIIRS of nominal confidence'], ['high', 'VIIRS of high confidence']], s.viirsConf),
    ...missing([['0', 'vegetation fires'], ['1', 'volcanoes'], ['2', 'other fixed sources'], ['3', 'offshore sources'], ['unknown', 'records without a kind']], s.types),
    ...missing([['D', 'day passes'], ['N', 'night passes']], s.daynight),
  ]
  return parts.length === 0 ? 'Every record counts.' : `Left out: ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}.`
}

const toggled = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

function Row({ on, onChange, rows, off = false, children }: { on: boolean; onChange: () => void; rows?: number; off?: boolean; children: ReactNode }) {
  return (
    <label className={cls('flex min-h-7 items-center gap-2.5 max-md:min-h-11', off && 'text-muted')}>
      <input type="checkbox" checked={on} onChange={onChange} />{children}
      {rows !== undefined && <span className="num ml-auto text-xs text-muted">{fmtNum(rows)}</span>}
    </label>
  )
}

const Group = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <fieldset className="border-t border-line pt-3">
    <legend className="float-left mb-1 w-full font-bold">{title}</legend>
    <div className="clear-both">{children}{note && <p className="mt-1.5 text-xs leading-relaxed text-muted">{note}</p>}</div>
  </fieldset>
)

/** Records of the whole archive behind each choice, where the server has counted them. */
function counted(inv?: Inventory | null) {
  const sum = <T extends { rows: number }>(list: T[] | undefined, is: (x: T) => boolean) => (list ? list.filter(is).reduce((n, x) => n + x.rows, 0) : undefined)
  return {
    satellite: (p: string) => sum(inv?.products, (x) => x.platform === p),
    viirs: (c: string) => sum(inv?.confidence_counts, (x) => x.instrument === 'VIIRS' && x.category === c),
    kind: (k: string) => sum(inv?.type_counts, (x) => String(x.type_code ?? 'unknown') === k),
  }
}

type Counts = ReturnType<typeof counted>

function Satellites({ rows, available, counts }: { rows: Counts; available: string[]; counts: boolean }) {
  const s = useApp()
  return (
    <fieldset>
      <legend className="mb-1 flex w-full items-baseline justify-between font-bold">Satellites{counts && <span className="text-xs font-normal text-muted">records in the archive</span>}</legend>
      {PLATFORMS.map((p) => (
        <Row key={p} on={s.platforms.includes(p)} off={!available.includes(p)} rows={available.includes(p) ? rows.satellite(p) : undefined} onChange={() => s.set({ platforms: toggled(s.platforms, p) })}>
          <span className="h-3 w-3" style={{ background: SERIES_COLOR[p] }} aria-hidden />{SENSOR_NAME[p]}{!available.includes(p) && ', no data imported'}
        </Row>
      ))}
      <p className="mt-1.5 text-xs leading-relaxed text-muted">More satellites find more detections, also when no more land burns.</p>
    </fieldset>
  )
}

function PassesAndCells() {
  const s = useApp()
  const size = (v: string) => s.set(v === 'auto' ? { gridMode: 'auto', grid: USUAL.grid } : { gridMode: 'manual', grid: Number(v) })
  return (
    <>
      <Group title="Passes">
        <div className="flex gap-6">{[['D', 'By day'], ['N', 'By night']].map(([v, name]) => <Row key={v} on={s.daynight.includes(v)} onChange={() => s.set({ daynight: toggled(s.daynight, v) })}>{name}</Row>)}</div>
      </Group>
      <Group title="Grid cells" note="The size also sets how occupied cells are counted. Left to the zoom, the counts use 0.1°.">
        <select className="field w-full" aria-label="Size of the grid cells" value={s.gridMode === 'auto' ? 'auto' : s.grid} onChange={(e) => size(e.target.value)}>
          <option value="auto">Size follows the zoom</option>{CELLS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      </Group>
    </>
  )
}

function Quality({ rows }: { rows: Counts }) {
  const s = useApp()
  const least = (v: string) => s.set({ modisMinConf: Math.max(0, Math.min(100, Math.round(Number(v) || 0))) })
  return (
    <>
      <Group title="Confidence" note="The two sensors rate it differently, so equal settings do not make them equal.">
        <label className="flex min-h-9 items-center justify-between gap-3">MODIS, 0 to 100, from
          <input type="number" min={0} max={100} className="field num w-[4.5rem]" value={s.modisMinConf} onChange={(e) => least(e.target.value)} />
        </label>
        {['low', 'nominal', 'high'].map((c) => <Row key={c} on={s.viirsConf.includes(c)} rows={rows.viirs(c)} onChange={() => s.set({ viirsConf: toggled(s.viirsConf, c) })}>VIIRS, {c}</Row>)}
      </Group>
      <Group title="Kind of heat source" note="Near-real-time records carry no kind yet. VIIRS files of versions 1 and 2 label some industrial heat as vegetation fire.">
        {KINDS.map(([v, name]) => <Row key={v} on={s.types.includes(v)} rows={rows.kind(v)} onChange={() => s.set({ types: toggled(s.types, v) })}>{name}</Row>)}
      </Group>
    </>
  )
}

/** On phones the panel takes the screen between the header and the navigation, and its buttons stay in reach. */
const PHONE = 'max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-md:top-14 max-md:max-h-none max-md:w-auto max-md:max-w-none max-md:rounded-none max-md:border-0 max-md:pb-0'

/** `className` places the panel next to its button. Two columns where there is room, so that every choice is in sight at once. */
export function FilterPanel({ inventory, onClose, className = 'absolute right-0 top-11 max-h-[calc(100dvh-5rem)]' }: { inventory?: Inventory | null; onClose: () => void; className?: string }) {
  const s = useApp(), ref = useRef<HTMLDivElement>(null), rows = counted(inventory), available = inventory?.available_platforms ?? [...PLATFORMS], changed = changedFilters(s, available)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('input')?.focus() }, [])
  const reset = () => s.set({ ...USUAL, viirsConf: [...USUAL.viirsConf], types: [...USUAL.types], daynight: [...USUAL.daynight], platforms: [...available] })
  return (
    <div ref={ref} role="dialog" aria-label="Filters" onKeyDown={(e) => e.key === 'Escape' && onClose()} data-testid="filters"
      className={cls(className, PHONE, 'z-[1300] w-[340px] max-w-[calc(100vw-1.5rem)] space-y-3.5 overflow-y-auto rounded-lg border border-edge bg-panel p-4 text-[13px] text-ink min-[1240px]:w-[680px]')}>
      <div className="grid gap-3.5 min-[1240px]:grid-cols-2 min-[1240px]:gap-x-8">
        <div className="space-y-3.5"><Satellites rows={rows} available={available} counts={!!inventory} /><PassesAndCells /></div>
        <div className="space-y-3.5 min-[1240px]:[&>:first-child]:border-t-0 min-[1240px]:[&>:first-child]:pt-0"><Quality rows={rows} /></div>
      </div>
      <p className="border-t border-line pt-3 leading-relaxed" aria-live="polite" data-testid="filters-applied">{leftOut(s)}</p>
      <div className="flex justify-between gap-2 max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:border-t max-md:border-edge max-md:bg-panel max-md:px-4 max-md:py-3">
        <button type="button" className="btn" disabled={changed === 0} data-testid="filters-reset" onClick={reset}>Usual settings</button>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
