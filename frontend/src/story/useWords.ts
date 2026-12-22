// Measures the words of every chapter. The picture gets the part of the screen that they leave free,
// and words that are higher than the screen scroll to their end before they stand still.
import { useEffect, useRef, type RefObject } from 'react'
import type { ChapterId } from './director'

/** Words beside the picture instead of below it. The same condition as the variant `beside` in index.css. */
export const BESIDE = '(width >= 64rem), (orientation: landscape) and (width >= 40rem)'
export type Heights = Partial<Record<ChapterId, number>>

const blocksOf = (page: HTMLElement | null) => [...(page?.querySelectorAll<HTMLElement>('[data-words]') ?? [])]
/** Where the words stand now, so that the map writes no names below them. */
export const placesOf = (page: HTMLElement | null) => blocksOf(page).map((el): [number, number, number, number] => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })

export function useWords(page: RefObject<HTMLElement | null>): RefObject<Heights> {
  const heights = useRef<Heights>({})
  useEffect(() => {
    const blocks = blocksOf(page.current)
    const read = () => {
      const screen = document.documentElement.clientHeight
      heights.current = Object.fromEntries(blocks.map((el) => {
        const frame = el.parentElement!
        frame.style.setProperty('--tall', `${Math.max(0, frame.offsetHeight - screen)}px`)
        return [el.dataset.words, el.offsetHeight + (parseFloat(getComputedStyle(frame).paddingBottom) || 0)]
      }))
      window.dispatchEvent(new Event('scroll'))
    }
    const watch = new ResizeObserver(read)
    for (const el of blocks) watch.observe(el)
    window.addEventListener('resize', read)
    return () => { watch.disconnect(); window.removeEventListener('resize', read) }
  }, [page])
  return heights
}
