// Place names, satellite names and the marker of the chosen fire on a 2D canvas above the globe.
import { toVec, type Vec3 } from '../record/geo'
import { isVisible, project, type View } from './camera'

interface Place { name: string; lon: number; lat: number; rank: 1 | 2 | 3 }
const place = (name: string, lon: number, lat: number, rank: 1 | 2 | 3): Place => ({ name, lon, lat, rank })
const CITIES: Place[] = [
  place('Jakarta', 106.83, -6.18, 1), place('Singapore', 103.82, 1.35, 1), place('Palembang', 104.76, -2.99, 1), place('Pekanbaru', 101.45, 0.51, 1), place('Pontianak', 109.34, -0.03, 1),
  place('Palangka Raya', 113.92, -2.21, 1), place('Makassar', 119.42, -5.14, 1), place('Surabaya', 112.75, -7.25, 1), place('Merauke', 140.39, -8.5, 1), place('Kupang', 123.58, -10.17, 1),
  place('Kuala Lumpur', 101.69, 3.14, 2), place('Jambi', 103.61, -1.61, 2), place('Medan', 98.67, 3.59, 2), place('Padang', 100.35, -0.95, 2), place('Banjarmasin', 114.59, -3.32, 2),
  place('Balikpapan', 116.83, -1.27, 2), place('Manado', 124.84, 1.49, 2), place('Ambon', 128.18, -3.7, 2), place('Jayapura', 140.7, -2.53, 2), place('Denpasar', 115.22, -8.65, 2),
  place('Darwin', 130.84, -12.46, 2), place('Banda Aceh', 95.32, 5.55, 2), place('Bandar Lampung', 105.26, -5.43, 3), place('Samarinda', 117.15, -0.5, 3), place('Kuching', 110.34, 1.55, 3),
  place('Bandar Seri Begawan', 114.94, 4.89, 3), place('Kota Kinabalu', 116.07, 5.98, 3), place('Palu', 119.87, -0.9, 3), place('Kendari', 122.51, -3.97, 3), place('Ternate', 127.38, 0.79, 3),
  place('Sorong', 131.25, -0.88, 3), place('Semarang', 110.42, -6.97, 3), place('Mataram', 116.12, -8.58, 3), place('Dumai', 101.45, 1.67, 3), place('Sampit', 112.95, -2.53, 3),
  place('Ketapang', 109.97, -1.85, 3), place('Pangkalan Bun', 111.62, -2.68, 3), place('Tarakan', 117.58, 3.3, 3), place('Bengkulu', 102.27, -3.8, 3), place('Gorontalo', 123.06, 0.54, 3),
]
const ISLANDS = [{ name: 'SUMATRA', lon: 101.6, lat: -0.2 }, { name: 'BORNEO', lon: 114.2, lat: 0.9 }, { name: 'JAVA', lon: 109.6, lat: -7.2 }, { name: 'SULAWESI', lon: 120.6, lat: -2.4 }, { name: 'NEW GUINEA', lon: 138.8, lat: -4.8 }]

export interface CraftTag { name: string; at: Vec3; colour: string; trail: Vec3[] } // trail: where it was, oldest first
export type Box = [x: number, y: number, width: number, height: number]
export interface LabelScene {
  view: View
  dist: number
  dpr: number
  covers: Box[] // panels in front of the globe
  places: boolean
  bright: boolean // the ground is bright: names get a stronger shadow
  craft: CraftTag[]
  marker: { lon: number; lat: number; radius: number } | null
}

const FONT = '"Hanken Grotesk", system-ui, sans-serif'

export function drawLabels(ctx: CanvasRenderingContext2D, s: LabelScene): void {
  const { width, height } = s.view.lens
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.lineJoin = 'round'
  const taken: Box[] = [...s.covers]
  const free = (x: number, y: number, w: number, h: number) => {
    if (x < 4 || y < 4 || x + w > width - 4 || y + h > height - 4 || taken.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1])) return false
    taken.push([x - 4, y - 3, w + 8, h + 6])
    return true
  }
  for (const c of s.craft) drawCraft(ctx, s.view, c, free)
  if (s.places) drawPlaces(ctx, s, free)
  if (s.marker) drawMarker(ctx, s.view, s.marker)
}

type Free = (x: number, y: number, w: number, h: number) => boolean

function text(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, ink: string, halo: string, line = 3) {
  ctx.strokeStyle = halo
  ctx.lineWidth = line
  ctx.strokeText(label, x, y)
  ctx.fillStyle = ink
  ctx.fillText(label, x, y)
}

function drawPlaces(ctx: CanvasRenderingContext2D, s: LabelScene, free: Free) {
  const halo = s.bright ? 'rgba(5,7,10,.72)' : 'rgba(5,7,10,.55)', maxRank = s.dist > 1.5 ? 0 : s.dist > 0.62 ? 1 : s.dist > 0.24 ? 2 : 3
  if (s.dist > 0.3 && s.dist < 1.6) {
    ctx.font = `500 11px ${FONT}`
    ctx.letterSpacing = '3px'
    ctx.textAlign = 'center'
    for (const i of ISLANDS) {
      const v = toVec(i.lon, i.lat), at = isVisible(s.view, v) && project(s.view, v)
      if (at && free(at[0] - 48, at[1] - 7, 96, 14)) text(ctx, i.name, at[0], at[1] + 4, 'rgba(242,240,236,.62)', halo)
    }
    ctx.letterSpacing = '0px'
  }
  ctx.font = `400 12px ${FONT}`
  ctx.textAlign = 'left'
  for (const c of CITIES) {
    if (c.rank > maxRank) continue
    const v = toVec(c.lon, c.lat), at = isVisible(s.view, v) && project(s.view, v)
    if (!at) continue
    const w = ctx.measureText(c.name).width
    if (!free(at[0] - 4, at[1] - 8, w + 14, 16)) continue
    ctx.beginPath()
    ctx.arc(at[0], at[1], 2.2, 0, 7)
    ctx.fillStyle = 'rgba(242,240,236,.9)'
    ctx.strokeStyle = halo
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fill()
    text(ctx, c.name, at[0] + 7, at[1] + 4, 'rgba(242,240,236,.88)', halo)
  }
}

function drawCraft(ctx: CanvasRenderingContext2D, view: View, c: CraftTag, free: Free) {
  drawTrail(ctx, view, c)
  const at = isVisible(view, c.at) && project(view, c.at)
  if (!at) return
  ctx.font = `700 12px ${FONT}`
  ctx.textAlign = 'left'
  const w = ctx.measureText(c.name).width, x = at[0] + 34, y = at[1] - 26
  if (!free(x - 14, y - 11, w + 18, 18)) return
  ctx.strokeStyle = c.colour
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.moveTo(at[0] + 13, at[1] - 10)
  ctx.lineTo(x - 6, y - 3)
  ctx.stroke()
  text(ctx, c.name, x, y + 1, '#f2f0ec', 'rgba(5,7,10,.7)')
}

function drawTrail(ctx: CanvasRenderingContext2D, view: View, c: CraftTag) {
  const points = c.trail.map((p) => (isVisible(view, p) ? project(view, p) : null))
  ctx.strokeStyle = c.colour
  ctx.lineWidth = 1.5
  ctx.lineCap = 'butt'
  points.forEach((b, i) => {
    const a = points[i - 1]
    if (!a || !b) return
    ctx.globalAlpha = 0.85 * (i / points.length) ** 1.6
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.stroke()
  })
  ctx.globalAlpha = 1
}

function drawMarker(ctx: CanvasRenderingContext2D, view: View, m: { lon: number; lat: number; radius: number }) {
  const v = toVec(m.lon, m.lat), at = isVisible(view, v) && project(view, v)
  if (!at) return
  const r = Math.max(9, m.radius)
  for (const [width, colour] of [[4, 'rgba(5,7,10,.6)'], [1.6, '#ffffff']] as const) {
    ctx.lineWidth = width
    ctx.strokeStyle = colour
    ctx.beginPath()
    for (const a of [0, 1, 2, 3]) { // four corner brackets
      const sx = a === 0 || a === 3 ? -1 : 1, sy = a < 2 ? -1 : 1
      ctx.moveTo(at[0] + sx * r, at[1] + sy * r * 0.5)
      ctx.lineTo(at[0] + sx * r, at[1] + sy * r)
      ctx.lineTo(at[0] + sx * r * 0.5, at[1] + sy * r)
    }
    ctx.stroke()
  }
}
