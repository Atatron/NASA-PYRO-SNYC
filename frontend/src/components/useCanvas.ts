import { useEffect, useRef, useState, type RefObject } from 'react'

export interface Pen { ctx: CanvasRenderingContext2D; width: number; height: number }

/** A canvas that is redrawn at device resolution whenever its size or `deps` change. Fonts are awaited once. */
export function useCanvas(draw: (p: Pen) => void, deps: unknown[]): { ref: RefObject<HTMLCanvasElement | null>; width: number } {
  const ref = useRef<HTMLCanvasElement>(null), [size, setSize] = useState({ width: 0, height: 0, dpr: 1 }), [fonts, setFonts] = useState(false)
  useEffect(() => { document.fonts?.ready.then(() => setFonts(true)) }, [])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => setSize((s) => { const n = { width: el.clientWidth, height: el.clientHeight, dpr: Math.min(3, window.devicePixelRatio || 1) }; return n.width === s.width && n.height === s.height && n.dpr === s.dpr ? s : n })
    const watch = new ResizeObserver(read)
    read()
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const el = ref.current, ctx = el?.getContext('2d')
    if (!el || !ctx || !size.width || !size.height) return
    el.width = Math.round(size.width * size.dpr)
    el.height = Math.round(size.height * size.dpr)
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)
    draw({ ctx, width: size.width, height: size.height })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, fonts, ...deps])
  return { ref, width: size.width }
}
