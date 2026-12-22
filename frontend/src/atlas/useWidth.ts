import { useEffect, useRef, useState, type RefObject } from 'react'

/** Width of an element, for figures that place their text in real pixels. */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null), [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const o = new ResizeObserver(() => setWidth(el.clientWidth))
    setWidth(el.clientWidth)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return [ref, width]
}
