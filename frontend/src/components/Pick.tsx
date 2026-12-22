// A choice that reads as text: the value in the page's own type, with the browser's own list laid over it.
import type { ReactNode } from 'react'
import { cls } from '../util'
import { Icon } from './ui'

export function Pick({ label, text, value, onChange, children, large, testid, className, id }: { label: string; text: ReactNode; value: string | number; onChange: (v: string) => void; children: ReactNode; large?: boolean; testid?: string; className?: string; id?: string }) {
  return (
    <label className={cls('pick', className)}>
      <span aria-hidden className={cls('truncate', large && 'display text-[clamp(1.25rem,2vw,1.625rem)]')}>{text}</span>
      <Icon name="down" className={cls('shrink-0 opacity-60', large ? 'h-5 w-5' : 'h-3.5 w-3.5')} />
      <select id={id} aria-label={label} data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&_*]:bg-panel [&_*]:text-ink">{children}</select>
    </label>
  )
}
