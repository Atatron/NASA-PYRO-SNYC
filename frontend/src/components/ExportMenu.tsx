import { useEffect, useRef } from 'react'
import { viewFiles } from '../files/downloads'
import { serializeState, useApp, viewConfig } from '../state'
import { cls, downloadBlob } from '../util'
import { useView } from '../workspace'
import { Icon } from './ui'

const ITEM = 'flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-hover active:bg-soft'

/** `className` places the menu next to its button. */
export function ExportMenu({ onClose, className = 'absolute right-0 top-11 max-h-[calc(100dvh-5rem)]' }: { onClose: () => void; className?: string }) {
  const s = useApp(), ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.querySelector<HTMLElement>('a,button')?.focus() }, [])
  const close = () => { window.setTimeout(onClose, 0) } // the browser needs the link for a moment after the click
  const copy = async () => {
    const url = `${location.origin}${location.pathname}#${serializeState(useApp.getState())}`
    try { await navigator.clipboard.writeText(url) } catch { window.prompt('Copy this link', url) }
    onClose()
  }
  const text = (name: string, what: string) => <span><b>{name}</b><span className="block text-xs leading-relaxed text-muted">{what}</span></span>
  return (
    <div ref={ref} role="menu" aria-label="Export" onKeyDown={(e) => e.key === 'Escape' && onClose()} className={cls(className, 'z-[1300] w-[340px] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg border border-edge bg-panel py-1.5 text-[13px] text-ink')}>
      {viewFiles(s).map((f) => f.href
        ? <a key={f.id} role="menuitem" className={ITEM} href={f.href} download data-testid={`export-${f.id}`} onClick={close}><Icon name="download" />{text(f.name, `${f.what}. ${f.format}`)}</a>
        : <div key={f.id} role="menuitem" aria-disabled="true" className={cls(ITEM, 'cursor-not-allowed text-muted hover:bg-transparent')}><Icon name="download" />{text(f.name, f.what)}</div>)}
      <button type="button" role="menuitem" className={ITEM} onClick={() => void copy()}><Icon name="link" />{text('Link to this view', 'Settings only. An area that you drew opens on this computer only.')}</button>
      <button type="button" role="menuitem" className={ITEM} onClick={() => { downloadBlob(JSON.stringify(viewConfig(useApp.getState()), null, 2), 'pyrosync_view.json', 'application/json'); onClose() }}><Icon name="file" />{text('Saved view', 'The same settings as a small file')}</button>
      <button type="button" role="menuitem" className={cls(ITEM, 'border-t border-line')} data-testid="all-files" onClick={() => { useView.getState().set({ metView: 'files' }); s.set({ page: 'data' }); onClose() }}><span className="link">All files, and how to add data</span></button>
    </div>
  )
}
