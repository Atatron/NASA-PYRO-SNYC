// Paper. The figures of an analysis page are drawn in real pixels for the width they have on the screen, so the page is printed as it
// stands and scaled to the sheet. The rules for it are at the end of index.css.
import { flushSync } from 'react-dom'
import { useApp } from './state'

const SHEET = 1032 // px between the margins of A4 on its side: (297 - 2 x 12) mm at 96 dpi

/** How much a page of this width has to shrink to fit the sheet. It is never enlarged: a phone prints at its own size. */
export const printScale = (width: number): number => (width > 0 ? Math.min(1, SHEET / width) : 1)

function measure(doc: Document): void {
  const frame = doc.querySelector<HTMLElement>('.page-frame')
  if (!frame) return
  const style = getComputedStyle(frame), inner = frame.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  doc.documentElement.style.setProperty('--print-scale', printScale(inner).toFixed(4))
}

export function keepPrintable(w: Window = window): void {
  let dark = false
  w.addEventListener('beforeprint', () => {
    measure(w.document)
    // paper is white, and the figures choose their colours while they draw; the reader's own choice is not touched
    dark = useApp.getState().theme === 'dark'
    if (dark) flushSync(() => useApp.setState({ theme: 'light' }))
  })
  w.addEventListener('afterprint', () => { if (dark) useApp.setState({ theme: 'dark' }) })
}
