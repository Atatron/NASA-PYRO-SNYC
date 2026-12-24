// One day as the satellites lived it: a lane per satellite, its overpasses as faint blocks, its detections as bars.
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useCanvas } from '../../components/useCanvas'
import { clamp, dot, subsolarPoint, toVec } from '../../record/geo'
import { PLATFORMS, type Platform } from '../../record/orbit'
import { SENSOR_DARK } from '../../stage/colours'
import type { Stage } from '../../stage/engine'
import { useApp } from '../../state'
import { parseISO } from '../../util'
import { keepMinute, showMinute } from '../actions'
import { BINS } from '../scene'
import { useGlobe } from '../store'
import { clock } from '../time'

const LEFT = 58, LANE = 12, AXIS = 15
export const DAY_STRIP_HEIGHT = PLATFORMS.length * LANE + AXIS + 2
const SHORT: Record<Platform, string> = { Terra: 'Terra', Aqua: 'Aqua', SNPP: 'S-NPP', N20: 'NOAA-20', N21: 'NOAA-21' }

export function DayStrip({ stage }: { stage: Stage | null }) {
  const date = useApp((s) => s.date), shape = useGlobe((s) => s.shape), bins = useGlobe((s) => s.bins), passes = useGlobe((s) => s.passes)
  const on = useApp((s) => s.platforms)
  const box = useRef<HTMLDivElement>(null)
  const { ref, width } = useCanvas(({ ctx, width: w, height: h }) => {
    const x = (m: number) => LEFT + (m / 1440) * (w - LEFT), max = bins ? Math.max(1, ...PLATFORMS.flatMap((p) => [...(bins[p] ?? [])])) : 1
    drawNight(ctx, x, h - AXIS, parseISO(date), shape ? [(shape.bbox[0] + shape.bbox[2]) / 2, (shape.bbox[1] + shape.bbox[3]) / 2] : [116, -2])
    ctx.font = '11px "Hanken Grotesk", sans-serif'
    ctx.textBaseline = 'alphabetic'
    PLATFORMS.forEach((p, i) => {
      const base = (i + 1) * LANE, lit = on.includes(p), n = passes[p]?.filter((q) => q.t > -6 && q.t < 1446) ?? []
      ctx.fillStyle = lit && n.length ? 'rgba(242,240,236,.82)' : 'rgba(242,240,236,.4)'
      ctx.fillText(SHORT[p], 0, base - 1.5)
      ctx.fillStyle = 'rgba(242,240,236,.13)'
      ctx.fillRect(LEFT, base, w - LEFT, 1)
      if (!lit) return
      ctx.fillStyle = SENSOR_DARK[p]
      ctx.globalAlpha = 0.3
      for (const q of n) { const a = Math.max(LEFT, x(q.t - 5.5)), b = Math.min(w, x(q.t + 5.5)); ctx.fillRect(a, base - LANE + 2, Math.max(2, b - a), LANE - 2) }
      ctx.globalAlpha = 1
      const step = (w - LEFT) / BINS
      bins?.[p]?.forEach((v, k) => { if (v) { const t = Math.max(1.5, Math.sqrt(v / max) * (LANE - 2)); ctx.fillRect(LEFT + k * step, base - t, Math.max(1.5, step - 0.6), t) } })
    })
    drawAxis(ctx, x, h)
  }, [bins, passes, on, date, shape])

  const at = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return clamp(((e.clientX - r.left - LEFT) / (r.width - LEFT)) * 1440, 0, 1440) }
  const drag = (e: PointerEvent, first = false) => {
    if (!stage || (!first && !e.currentTarget.hasPointerCapture(e.pointerId))) return
    if (first) e.currentTarget.setPointerCapture(e.pointerId)
    stage.setMinute(at(e), false)
  }
  const onKey = (e: KeyboardEvent) => {
    if (!stage) return
    const now = stage.time ?? 1440, to = ({ ArrowLeft: now - 10, ArrowRight: now + 10, PageDown: now - 60, PageUp: now + 60, Home: 0, End: 1440 } as Record<string, number>)[e.key]
    if (to === undefined) return
    e.preventDefault()
    const m = clamp(to, 0, 1440)
    showMinute(stage, m >= 1440 ? null : m)
  }
  const minute = useGlobe((s) => (s.minute === null ? 1440 : Math.round(s.minute / 10) * 10))
  return (
    <div ref={box} role="slider" tabIndex={0} aria-label="Time of day" aria-valuemin={0} aria-valuemax={1440} aria-valuenow={minute} aria-valuetext={minute >= 1440 ? 'Whole day' : `${clock(minute)} UTC`} data-testid="day-strip"
      className="relative w-full cursor-ew-resize touch-none select-none" style={{ height: DAY_STRIP_HEIGHT }}
      onPointerDown={(e) => drag(e, true)} onPointerMove={(e) => drag(e)} onPointerUp={() => keepMinute(stage?.time ?? null)} onKeyDown={onKey}>
      <canvas ref={ref} className="h-full w-full" aria-hidden />
      <Playhead width={width} />
    </div>
  )
}

/** Moves on every frame of a run, so it writes to the element directly instead of rendering. */
function Playhead({ width }: { width: number }) {
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const put = (m: number | null) => {
      if (!line.current) return
      line.current.style.opacity = m === null ? '0' : '1'
      line.current.style.transform = `translateX(${LEFT + ((m ?? 0) / 1440) * (width - LEFT)}px)`
    }
    put(useGlobe.getState().minute)
    return useGlobe.subscribe((s) => put(s.minute))
  }, [width])
  return <div ref={line} aria-hidden className="pointer-events-none absolute -top-1 bottom-0 left-0 w-0.5 -translate-x-1/2 bg-white"><span className="absolute -left-[3px] -top-0.5 h-2 w-2 rounded-full bg-white" /></div>
}

type X = (minute: number) => number
/** Shades the hours in which the sun is below the horizon at the middle of the area. */
function drawNight(ctx: CanvasRenderingContext2D, x: X, h: number, day: number, [lon, lat]: [number, number]) {
  const here = toVec(lon, lat)
  ctx.fillStyle = 'rgba(120,140,190,.16)'
  for (let m = 0; m < 1440; m += 10) if (dot(here, toVec(...subsolarPoint(day + m * 60000))) < -0.0145) ctx.fillRect(x(m), 0, x(10) - x(0) + 0.5, h)
}

function drawAxis(ctx: CanvasRenderingContext2D, x: X, h: number) {
  const step = x(180) - x(0) < 44 ? 360 : 180
  ctx.fillStyle = 'rgba(242,240,236,.62)'
  for (let m = 0; m <= 1440; m += step) {
    ctx.textAlign = m === 0 ? 'left' : m === 1440 ? 'right' : 'center'
    ctx.fillText(m === 0 ? '00 UTC' : String(m / 60).padStart(2, '0'), x(m), h - 2)
  }
  ctx.textAlign = 'left'
}
