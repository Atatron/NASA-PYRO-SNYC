import { describe, expect, it } from 'vitest'
import type { Season } from '../record/seasons'
import { WORDS, dateIn, monthsShort, number, seasonIn, spanIn, temuan } from './briefingText'

const y = (year: number, toDate = 0) => ({ year, toDate, total: toDate, complete: true }) as Season
const place = (above: number[], below: number[]) => ({ focus: y(2026), others: [...above, ...below].map((k) => y(k)), above: above.map((k) => y(k)), below: below.map((k) => y(k)) })
const rest = [2001, 2002, 2003, 2004, 2005]

describe('briefing in two languages', () => {
  it('has the same entries in both', () => expect(Object.keys(WORDS.id)).toEqual(Object.keys(WORDS.en)))
  it('writes dates and numbers', () => {
    expect(dateIn('id', '2026-08-14')).toBe('14 Agustus')
    expect(dateIn('id', '24 to 30 September')).toBe('24 sampai 30 September')
    expect(dateIn('id', '27 May to 2 June')).toBe('27 Mei sampai 2 Juni')
    expect(dateIn('en', '24 to 30 September')).toBe('24 to 30 September')
    expect(spanIn('id', '2015-08-14', '2015-10-28')).toBe('14 Agustus sampai 28 Oktober 2015')
    expect(number(84053, 'id')).toBe('84.053')
    expect(monthsShort('id')[7]).toBe('Agu')
    expect(seasonIn('id', 'ASO')).toBe('Agustus sampai Oktober')
    expect(seasonIn('en', 'DJF')).toBe('December to February')
    expect(seasonIn('en', 'NDJ')).toBe('November to January')
  })
  it('says the finding in Indonesian', () => {
    expect(temuan(place([2006, 2015], rest), '2026-11-14')).toBe('Sampai 14 November, hanya 2006 dan 2015 yang mencatat lebih banyak deteksi daripada 2026.')
    expect(temuan(place([], rest), '2026-11-14')).toBe('Sampai 14 November, tidak ada tahun lain dengan deteksi sebanyak 2026.')
    expect(temuan(place(rest, [2010]), '2026-11-14')).toBe('Sampai 14 November, hanya 2010 yang mencatat lebih sedikit deteksi daripada 2026.')
    expect(temuan(place(rest, [2010, 2011, 2012]), '2026-11-14')).toBe('Sampai 14 November, 2026 berada di peringkat 6 dari 9 tahun menurut jumlah deteksi.')
    expect(temuan(place([2001], []), '2026-11-14')).toBeNull()
    expect(temuan(place([], rest), null)).toBe('Tidak ada tahun lain dengan deteksi sebanyak 2026.')
  })
})
