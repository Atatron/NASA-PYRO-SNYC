import { useEffect, useRef } from 'react'
import { useFilterQS } from '../hooks'
import { frameWindow, serializeState, useApp, viewConfig } from '../state'
import { cls, downloadBlob } from '../util'
import { Icon } from './ui'

/** `className` places the menu next to its button. */
export function ExportMenu({ onClose, className = 'absolute right-0 top-11' }: { onClose: () => void; className?: string }) {
  const s = useApp()
  const qs = useFilterQS()
  const [w0, w1] = frameWindow(s.date, s.frameMode)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('a,button')?.focus() }, [])
  const item = 'flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-soft'
  return (
    <div ref={ref} role="menu" onKeyDown={(e) => e.key === 'Escape' && onClose()} className={cls(className, 'z-[1300] max-h-[calc(100dvh-5rem)] w-[340px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-line bg-panel p-2 text-[13px] text-ink')}>
      <a role="menuitem" className={item} href={`/api/export/daily.zip?${qs}&series=${s.series}&metric=${s.metric}`} download onClick={() => setTimeout(onClose, 0)}><Icon name="download" /><span><b>Daily summary CSV</b><br /><span className="text-xs text-muted">{s.start} to {s.end}, all selected sensors, with manifest.json</span></span></a>
      <a role="menuitem" className={item} href={`/api/export/observations.zip?${qs}&window_start=${w0}&window_end=${w1}`} download onClick={() => setTimeout(onClose, 0)}><Icon name="download" /><span><b>Filtered observations CSV</b><br /><span className="text-xs text-muted">{w0 === w1 ? w0 : `${w0} to ${w1}`}, with manifest.json</span></span></a>
      <a role="menuitem" className={item} href={`/api/export/grid.geojson?${qs}&date=${s.date}&mode=${s.frameMode}`} download onClick={() => setTimeout(onClose, 0)}><Icon name="download" /><span><b>Aggregated grid GeoJSON</b><br /><span className="text-xs text-muted">{s.grid}° cells for the days on the map</span></span></a>
      {s.aoi !== 'none'
        ? <a role="menuitem" className={item} href={`/api/export/aoi.geojson?aoi=${encodeURIComponent(s.aoi)}`} download onClick={() => setTimeout(onClose, 0)}><Icon name="download" /><span><b>Area boundary GeoJSON</b><br /><span className="text-xs text-muted">The selected area, longitude and latitude</span></span></a>
        : <div className={cls(item, 'cursor-not-allowed text-muted')} aria-disabled="true"><Icon name="download" /><span><b>Area boundary GeoJSON</b><br /><span className="text-xs">Select an area first</span></span></div>}
      <button role="menuitem" className={item} onClick={() => { downloadBlob(JSON.stringify(viewConfig(useApp.getState()), null, 2), 'pyrosync_view.json', 'application/json'); onClose() }}>
        <Icon name="download" /><span><b>View file (.json)</b><br /><span className="text-xs text-muted">Opens this view again under Methods, Exports</span></span></button>
      <button role="menuitem" className={item} onClick={async () => {
        const url = `${location.origin}${location.pathname}#${serializeState(useApp.getState())}`
        try { await navigator.clipboard.writeText(url) } catch { window.prompt('Copy this link', url) }
        onClose()
      }}><Icon name="link" /><span><b>Copy link to this view</b><br /><span className="text-xs text-muted">Settings only. An area you drew opens on this computer only.</span></span></button>
    </div>
  )
}
