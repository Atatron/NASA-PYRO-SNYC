import { useEffect, useState } from 'react'
import { useApp } from '../state'
import { cls } from '../util'
import { WORKSPACES, openWorkspace, workspaceOf } from '../workspace'
import { Icon } from './ui'

export function Flame({ className = 'h-5 w-5' }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3-1-6 1-9z" /></svg>
}

/** In the opening the bar steps aside while the reader goes down, so that no words pass below it, and returns on the way up. */
function useBar(on: boolean): 'clear' | 'away' | 'solid' {
  const [bar, setBar] = useState<'clear' | 'away' | 'solid'>('clear')
  useEffect(() => {
    if (!on) return
    let last = window.scrollY, turn = last
    const read = () => {
      const y = window.scrollY
      if ((y > last) !== (last > turn)) turn = last // the direction changed here
      last = y
      if (y < window.innerHeight * 0.15) setBar('clear')
      else if (y - turn > 8) setBar('away')
      else if (turn - y > 40) setBar('solid')
    }
    window.addEventListener('scroll', read, { passive: true })
    return () => { window.removeEventListener('scroll', read); setBar('clear') }
  }, [on])
  return bar
}

/** `over`: lies on the picture instead of above the page: clear over the opening, as a bar over the globe and the flat map. */
export function Header({ over, dataset }: { over: 'opening' | 'instrument' | null; dataset: string | null }) {
  const { page, theme, set } = useApp()
  const here = page === 'story' ? null : workspaceOf(page), bar = useBar(over === 'opening')
  return (
    <header className={cls('z-[1000] flex h-14 shrink-0 items-stretch gap-1 px-4 lg:gap-3 lg:px-6',
      over === 'opening' ? cls('dark pointer-events-none fixed inset-x-0 top-0 text-ink transition-transform duration-200 motion-reduce:transition-none [&>*]:pointer-events-auto',
        bar === 'clear' ? 'bg-gradient-to-b from-[rgba(5,7,10,.82)] to-transparent' : 'border-b border-white/15 bg-[rgba(5,7,10,.94)]', bar === 'away' && '-translate-y-full focus-within:translate-y-0')
        : over ? 'dark fixed inset-x-0 top-0 border-b border-white/15 bg-[rgba(5,7,10,.92)] text-ink' : 'border-b border-line bg-bg')}>
      <button type="button" onClick={() => set({ page: 'story' })} data-testid="brand" aria-label="PyroSync, back to the opening" aria-current={page === 'story' ? 'page' : undefined}
        className="-ml-1 flex items-center gap-2 px-1 hover:opacity-80 active:opacity-60">
        <Flame /><span className="display text-[17px]">PyroSync</span>
      </button>
      <nav aria-label="Main" className="ml-4 hidden items-stretch md:flex lg:ml-8">
        {WORKSPACES.map((w) => (
          <button key={w.id} type="button" title={w.hint} data-testid={`nav-${w.id}`} aria-current={here === w.id ? 'page' : undefined}
            onClick={() => { if (here !== w.id) set(openWorkspace(w)) }}
            className={cls('relative px-3 text-[13px] after:absolute after:inset-x-3 after:bottom-0 after:h-[2px] after:origin-left after:bg-ink after:transition-transform after:duration-200 lg:px-3.5',
              here === w.id ? 'text-ink after:scale-x-100' : 'text-ink/75 after:scale-x-0 hover:text-ink hover:after:scale-x-100 active:text-ink/60')}>{w.label}</button>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {dataset && <span className="num hidden text-xs text-ink/70 xl:inline" data-testid="dataset-label">{dataset}</span>}
        {!over && <button type="button" className="btn w-9 px-0" aria-label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
          onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>}
      </div>
    </header>
  )
}

/** Phones: the same five places as a bar at the bottom. */
export function BottomNav() {
  const { page, set } = useApp()
  const here = page === 'story' ? null : workspaceOf(page), over = page === 'explore' || page === 'story'
  return (
    <nav aria-label="Main" data-testid="bottom-nav" className={cls('fixed inset-x-0 bottom-0 z-[1050] grid h-[calc(3.5rem+env(safe-area-inset-bottom))] grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] text-ink md:hidden', over && 'dark')}>
      {WORKSPACES.map((w) => (
        <button key={w.id} type="button" data-testid={`tab-${w.id}`} aria-current={here === w.id ? 'page' : undefined} onClick={() => { if (here !== w.id) set(openWorkspace(w)) }}
          className={cls('relative flex min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] active:bg-soft', here === w.id ? 'text-ink' : 'text-muted')}>
          <span className={cls('absolute inset-x-4 top-0 h-[2px]', here === w.id && 'bg-ink')} aria-hidden />
          <Icon name={w.icon} className="h-[18px] w-[18px]" /><span className="max-w-full truncate px-0.5">{w.short ?? w.label}</span>
        </button>
      ))}
    </nav>
  )
}
