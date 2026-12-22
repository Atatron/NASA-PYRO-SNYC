// The value under the pointer, beside the pointer. For readers without a pointer the same values are in the page.
import type { ReactNode } from 'react'

export function Tip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const left = x > window.innerWidth - 240
  return <div aria-hidden className="num pointer-events-none fixed z-[1100] whitespace-nowrap border border-line bg-raised px-2.5 py-1.5 text-[13px]" style={{ top: Math.max(8, y - 44), ...(left ? { right: window.innerWidth - x + 14 } : { left: x + 14 }) }}>{children}</div>
}
