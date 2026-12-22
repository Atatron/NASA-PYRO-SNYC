// Words of the printed briefing in English and Indonesian. Both are built from the same numbers.
import { MONTHS } from '../util'
import type { Standing } from '../record/seasons'

export type Lang = 'en' | 'id'
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
export const monthsShort = (lang: Lang): string[] => (lang === 'id' ? BULAN : MONTHS).map((m) => (m === 'Agustus' ? 'Agu' : m.slice(0, 3)))

export const number = (v: number, lang: Lang, digits = 0): string => v.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', { maximumFractionDigits: digits })
/** "14 November" or "14 November 2026" from a date or from "14 November". */
export function dateIn(lang: Lang, d: string, year = false): string {
  if (!/^\d{4}-/.test(d)) return lang === 'id' ? MONTHS.reduce((s, m, i) => s.replace(new RegExp(`\\b${m}\\b`, 'g'), `@${i}@`), d).replace(/@(\d+)@/g, (_, i) => BULAN[Number(i)]).replace(/ to /g, ' sampai ') : d
  return `${Number(d.slice(8))} ${(lang === 'id' ? BULAN : MONTHS)[Number(d.slice(5, 7)) - 1]}${year ? ` ${d.slice(0, 4)}` : ''}`
}
export const monthIn = (lang: Lang, month: number): string => (lang === 'id' ? BULAN : MONTHS)[month - 1]
/** "August to October" from "ASO", the way NOAA names three months in a row. */
export const seasonIn = (lang: Lang, code: string): string => { const at = 'JFMAMJJASONDJF'.indexOf(code); return at < 0 ? code : `${monthIn(lang, at + 1)} ${lang === 'id' ? 'sampai' : 'to'} ${monthIn(lang, ((at + 2) % 12) + 1)}` }
export const spanIn = (lang: Lang, a: string, b: string): string => `${dateIn(lang, a)} ${lang === 'id' ? 'sampai' : 'to'} ${dateIn(lang, b, true)}`

const dan = (v: number[]) => { const y = [...v].sort((a, b) => a - b); return y.length < 2 ? String(y[0]) : `${y.slice(0, -1).join(', ')}${y.length > 2 ? ',' : ''} dan ${y.at(-1)}` }

/** The headline of the page in Indonesian; the English one is `finding` in record/seasons.ts. */
export function temuan(s: Standing | null, asOf: string | null): string | null {
  if (!s || s.others.length < 5) return null
  const year = s.focus.year, above = s.above.map((x) => x.year), below = s.below.map((x) => x.year)
  const says = !above.length ? `tidak ada tahun lain dengan deteksi sebanyak ${year}.`
    : above.length <= 3 ? `hanya ${dan(above)} yang mencatat lebih banyak deteksi daripada ${year}.`
      : !below.length ? `semua tahun lain mencatat lebih banyak deteksi daripada ${year}.`
        : below.length <= 2 ? `hanya ${dan(below)} yang mencatat lebih sedikit deteksi daripada ${year}.`
          : `${year} berada di peringkat ${above.length + 1} dari ${s.others.length + 1} tahun menurut jumlah deteksi.`
  return asOf ? `Sampai ${dateIn('id', asOf)}, ${says}` : `${says[0].toUpperCase()}${says.slice(1)}`
}

export const WORDS: Record<Lang, Record<string, string>> = {
  en: {
    title: 'Fire season briefing', counted: 'Counted up to', series: 'Series', total: 'Detections by', usual: 'Usual by this date', against: 'Against usual', times: 'times', known: 'Days with a record', of: 'of',
    season: 'A usual season', tenth: 'A tenth of the detections by', half: 'Half by', ninetenths: 'Nine tenths by', weeks: 'Weeks most often critical', years: 'years', periods: 'Largest critical periods on record', days: 'days', detections: 'detections',
    climate: 'Ocean background', oni: 'El Niño index (ONI)', dmi: 'Indian Ocean Dipole index (DMI)', usualword: 'usual', chart: 'Detections since 1 January, one line per year',
    readfirst: 'Read this first', disclaimer: 'This describes past satellite detections. It is not a forecast, not a fire-danger rating and not an official warning. Cloud, smoke and overpass times hide some fires, so few detections do not prove few fires.',
    critical: 'A critical period is a run of at least three days, each above the {p}th percentile of all other complete years.', sources: 'Fire detections: NASA FIRMS (MODIS and VIIRS). Ocean indices: NOAA CPC and NOAA PSL. PyroSync is an independent prototype, not an official NASA product.',
    print: 'Print or save as PDF', close: 'Close', none: 'Too few complete years.',
  },
  id: {
    title: 'Ringkasan musim kebakaran', counted: 'Dihitung sampai', series: 'Seri', total: 'Deteksi sampai', usual: 'Biasanya pada tanggal ini', against: 'Dibandingkan biasanya', times: 'kali', known: 'Hari dengan data', of: 'dari',
    season: 'Musim yang biasa', tenth: 'Sepersepuluh deteksi tercapai pada', half: 'Separuh pada', ninetenths: 'Sembilan persepuluh pada', weeks: 'Minggu yang paling sering kritis', years: 'tahun', periods: 'Periode kritis terbesar dalam catatan', days: 'hari', detections: 'deteksi',
    climate: 'Latar belakang laut', oni: 'Indeks El Niño (ONI)', dmi: 'Indeks Dipol Samudra Hindia (DMI)', usualword: 'biasa', chart: 'Deteksi sejak 1 Januari, satu garis per tahun',
    readfirst: 'Baca ini dahulu', disclaimer: 'Ringkasan ini menggambarkan deteksi satelit yang sudah terjadi. Ini bukan prakiraan, bukan peringkat bahaya kebakaran, dan bukan peringatan resmi. Awan, asap, dan waktu lintasan satelit menyembunyikan sebagian kebakaran, sehingga sedikitnya deteksi tidak membuktikan sedikitnya kebakaran.',
    critical: 'Periode kritis adalah rangkaian sedikitnya tiga hari yang masing-masing melampaui persentil ke-{p} dari semua tahun lengkap lainnya.', sources: 'Deteksi kebakaran: NASA FIRMS (MODIS dan VIIRS). Indeks laut: NOAA CPC dan NOAA PSL. PyroSync adalah prototipe independen, bukan produk resmi NASA.',
    print: 'Cetak atau simpan sebagai PDF', close: 'Tutup', none: 'Tahun lengkap terlalu sedikit.',
  },
}
export const SERIES_IN: Record<Lang, Record<string, string>> = {
  en: { FUSED: 'harmonized, all satellites on the scale of MODIS Aqua', MODIS: 'MODIS on Terra and Aqua', VIIRS_SNPP: 'VIIRS on Suomi NPP', VIIRS_N20: 'VIIRS on NOAA-20', VIIRS_N21: 'VIIRS on NOAA-21' },
  id: { FUSED: 'terharmonisasi, semua satelit pada skala MODIS Aqua', MODIS: 'MODIS pada Terra dan Aqua', VIIRS_SNPP: 'VIIRS pada Suomi NPP', VIIRS_N20: 'VIIRS pada NOAA-20', VIIRS_N21: 'VIIRS pada NOAA-21' },
}
