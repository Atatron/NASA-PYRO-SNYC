// One fire that Aqua and Suomi NPP photographed two minutes apart, drawn from the record with the real size of every pixel.
import { useEffect, useState } from 'react'
import { useCanvas } from '../components/useCanvas'
import { DEFAULT_GRID, loadDay, loadManifest } from '../record/client'
import { frpMW } from '../record/format'
import { qualityTest } from '../record/frame'
import { PLATFORMS } from '../record/orbit'
import { useApp } from '../state'
import { ramp } from '../theme'

const DATE = '2023-10-15', LON = 103.9944, LAT = -3.0146, WIDE = 5.7, HIGH = 3.3, KM = 111.2 // the centre of the fire, and half the frame in km
const LOOKS = [{ platform: 1, name: 'MODIS on Aqua', local: '01:58', minute: 1138 }, { platform: 2, name: 'VIIRS on Suomi NPP', local: '02:00', minute: 1140 }]
interface Pixel { x: number; y: number; scan: number; track: number; heading: number; mw: number } // km east and south of the centre, km, degrees from north

/** The pixels of both satellites in the frame. Null until the day is loaded. */
function usePixels(): { looks: Pixel[][] | null; error: boolean } {
  const [got, setGot] = useState<{ looks: Pixel[][] | null; error: boolean }>({ looks: null, error: false })
  useEffect(() => {
    let stale = false
    Promise.all([loadManifest(), loadDay(DATE, 'pack', 0)]).then(([m, day]) => {
      const ok = qualityTest({ platforms: [...PLATFORMS], modisMinConf: 30, viirsConf: ['nominal', 'high'], types: ['0', 'unknown'], daynight: ['D', 'N'] }, [...PLATFORMS]), looks: Pixel[][] = LOOKS.map(() => [])
      for (let i = 0, k = 0; i < day.n; i++, k += 4) {
        const at = LOOKS.findIndex((l) => l.platform === (day.obs[k + 2] & 7) && Math.abs(day.geo[k + 2] / 30 - l.minute) < 6)
        if (at < 0 || !ok(day.obs[k + 1], day.obs[k + 2] & 0x7f)) continue
        const x = (DEFAULT_GRID.box[0] + (day.geo[k] + 0.5) / DEFAULT_GRID.steps_per_degree[0] - LON) * KM * Math.cos((LAT * Math.PI) / 180), y = (LAT - DEFAULT_GRID.box[1] - (day.geo[k + 1] + 0.5) / DEFAULT_GRID.steps_per_degree[1]) * KM
        if (Math.abs(x) < WIDE && Math.abs(y) < HIGH) looks[at].push({ x, y, scan: day.foot[k] / 40, track: day.foot[k + 1] / 40, heading: (day.foot[k + 2] / 255) * 180, mw: frpMW(day.obs[k], m.frp) })
      }
      if (!stale) setGot({ looks, error: false })
    }).catch(() => { if (!stale) setGot({ looks: null, error: true }) })
    return () => { stale = true }
  }, [])
  return got
}

function Look({ pixels, name, local }: { pixels: Pixel[] | null; name: string; local: string }) {
  const theme = useApp((s) => s.theme)
  const { ref } = useCanvas(({ ctx, width, height }) => {
    const k = width / (2 * WIDE), heat = ramp()
    ctx.lineWidth = 1
    ctx.strokeStyle = getComputedStyle(ctx.canvas).getPropertyValue('--c-panel')
    for (const p of [...(pixels ?? [])].sort((a, b) => a.mw - b.mw)) {
      ctx.save()
      ctx.translate(width / 2 + p.x * k, height / 2 + p.y * k)
      ctx.rotate(((p.heading - 90) * Math.PI) / 180)
      ctx.fillStyle = heat[Math.min(7, Math.max(2, 2 + Math.floor(Math.log10(Math.max(1, p.mw)) * 2.4)))]
      ctx.fillRect((-p.scan * k) / 2, (-p.track * k) / 2, p.scan * k, p.track * k)
      ctx.strokeRect((-p.scan * k) / 2, (-p.track * k) / 2, p.scan * k, p.track * k)
      ctx.restore()
    }
    ctx.fillStyle = getComputedStyle(ctx.canvas).getPropertyValue('--c-ink')
    ctx.fillRect(12, height - 14, 2 * k, 2)
    ctx.font = '12px "Hanken Grotesk", sans-serif'
    ctx.fillText('2 km', 12, height - 20)
  }, [pixels, theme])
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2">
        <span className="display num block text-[clamp(1.5rem,2.4vw,2.25rem)]">{pixels?.length ?? ''}</span>
        <span className="block text-[13px] leading-snug text-muted">detections by {name} at {local}</span>
      </figcaption>
      <canvas ref={ref} role="img" aria-label={`${pixels?.length ?? 0} pixels with fire, ${name}`} style={{ aspectRatio: `${WIDE} / ${HIGH}` }} className="block w-full bg-panel" />
    </figure>
  )
}

export function SameFire() {
  const { looks, error } = usePixels()
  if (error) return null
  return <div className="grid gap-5 sm:grid-cols-2" data-testid="same-fire">{LOOKS.map((l, i) => <Look key={l.name} pixels={looks?.[i] ?? null} name={l.name} local={l.local} />)}</div>
}
