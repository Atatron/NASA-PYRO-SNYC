import type { AnchorHTMLAttributes, MouseEvent } from 'react'
import { addressOf } from '../address'
import { useApp, type AppState } from '../state'
import { useView, type ViewState } from '../workspace'

/** A link to another page of PyroSync. A plain click changes the page in place; a new tab opens the same view by its address. */
export function PageLink({ to, view = {}, onClick, ...rest }: { to: Partial<AppState>; view?: Partial<ViewState> } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const s = useApp(), v = useView()
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    v.set(view)
    s.set(to)
  }
  return <a href={addressOf({ ...s, ...to }, { ...v, ...view }) || './'} onClick={go} {...rest} />
}
