// The rules of the project in plain words. Numbers that come from the data are filled in by the page.
import type { ReactNode } from 'react'
import { keep } from '../util'

export interface Entry { term: string; text: ReactNode }
export interface Group { name: string; entries: Entry[] }

export const RULES: Group[] = [
  { name: 'Records', entries: [
    { term: 'Detection', text: 'One pixel in which NASA’s algorithm found the heat of a fire. Seen straight down, a pixel is about 1 km wide for MODIS and 375 m for VIIRS; at the edge of the view it is larger. A large fire gives many detections, and one detection can hold several fires.' },
    { term: 'Filters', text: 'Unless you change them: MODIS records from confidence 30 of 100, VIIRS records of nominal and high confidence, and only records marked as vegetation fire or not marked at all. This is a choice of this project. It does not make the two sensors equally sharp. Every export names the filters that it used.' },
    { term: 'Duplicates', text: 'A record that is imported twice is kept once. When NASA’s standard processing of a day arrives, it replaces the near-real-time records of the same satellite and day.' },
    { term: 'Day', text: 'All days are UTC days. In Jakarta they begin at 07:00, in Jayapura at 09:00.' },
    { term: 'Cell', text: 'Maps count detections in squares of 0.1°, about 11 km, unless you choose another size. Where the text says cells with fire, a square that several satellites report counts once.' },
    { term: 'Fire power', text: 'The heat that a pixel radiates at the moment of the pass, in megawatts. Sums over a day describe the record. They measure neither the total energy of the fires nor their emissions.' },
  ] },
  { name: 'Days without a record', entries: [
    { term: 'Zero', text: 'A day inside a downloaded period on which the satellite reported fires somewhere, but none in the chosen area.' },
    { term: 'Gap', text: 'A day on which a satellite lists nothing anywhere, although it usually lists many. Gaps are drawn dotted or hatched and are never counted as zero.' },
    { term: 'Complete year', text: 'A year with a record of at least 80% of its days. Every comparison with earlier years needs five of them; with fewer, the page says so and shows none.' },
  ] },
  { name: 'One scale', entries: [
    { term: 'Ratio', text: 'All detections of Aqua divided by all detections of the other satellite, over the earlier days that both have. Every area has its own ratios, unless it has fewer than 180 such days. Then it takes those of Indonesia, and the page says so.' },
    { term: 'Harmonized number', text: 'The mean of the converted counts of the satellites that have a record of the day. Raw counts of different satellites are never added to each other.' },
    { term: 'Why Aqua', text: 'It has the longest record of an afternoon pass, from July 2002 until today, and it overlaps with every VIIRS satellite. It is a yardstick, and it misses small fires too.' },
    { term: 'Why not Terra', text: 'It passes in the morning, when fires burn differently, and it fails the test against Aqua. From November 2000 to July 2002 only Terra flew, so those months have no harmonized number.' },
  ] },
  { name: 'Seasons', entries: [
    { term: 'Usual range', text: 'What eight of ten complete years had by the same date, from the 10th to the 90th percentile.' },
    { term: 'Start, middle, end', text: 'The days on which a year reaches 10%, 50% and 90% of its total.' },
    { term: 'Critical period', text: 'At least three days in a row that are busier than 90% of all days in the other complete years.' },
    { term: 'Unusual day', text: 'A day compared with the same date in earlier complete years, 15 days before and after. The comparison works on a logarithmic scale with the median, so one extreme year cannot shift it.' },
    { term: 'El Niño and the dipole', text: 'El Niño: the Oceanic Niño Index averages at least +0.5 °C over the seasons July to September and August to October; La Niña: −0.5 °C or less. The Indian Ocean Dipole is positive from +0.4 °C and negative from −0.4 °C, August to October. NOAA defines official episodes differently.' },
  ] },
  { name: 'Globe', entries: [
    { term: 'Satellites', text: keep('Their paths follow from the time of every pass that NASA lists for the five satellites, so each one crosses Indonesia at the minute it did. They are drawn at a fixed size on the screen, thousands of times too large. The model of Suomi NPP stands in for NOAA-20 and NOAA-21.') },
    { term: 'Fires', text: 'Each detection lies where its pixel lay, in the size and direction that the angle of the satellite gives. Seen from far away, the marks are enlarged so that they stay visible.' },
    { term: 'Light', text: 'The sun stands where it stood at that minute. The haze of the atmosphere is calculated, and the stars are in their true places.' },
    { term: 'Satellite picture', text: 'NASA’s picture of the chosen day, put together from the passes of that day and not taken at the minute of a fire. If there is none, the globe says so and shows an undated base map.' },
  ] },
  { name: 'Areas', entries: [
    { term: 'Provinces', text: 'The 38 provinces have the boundaries of Badan Informasi Geospasial, cut to the national outline of Natural Earth. A detection belongs to an area when the centre of its pixel lies inside it.' },
    { term: 'Sumatra, Kalimantan', text: 'Sumatra means the eight provinces of the main island, without the Riau Islands and Bangka Belitung. Kalimantan means the Indonesian part of Borneo.' },
  ] },
]

export function Definitions({ groups }: { groups: Group[] }) {
  return (
    <div className="space-y-10" data-testid="definitions">
      {groups.map((g) => (
        <section key={g.name} className="grid gap-x-14 gap-y-3 wide:grid-cols-[minmax(10rem,21rem)_minmax(0,1fr)]">
          <h3 className="display text-lg lg:sticky lg:top-6 lg:self-start">{g.name}</h3>
          <dl>{g.entries.map((e, i) => <div key={e.term} className={`grid gap-x-8 gap-y-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] ${i ? 'border-t border-line' : 'wide:pt-0.5'}`}><dt className="text-sm font-bold">{e.term}</dt><dd className="max-w-[68ch] text-sm leading-relaxed text-muted">{e.text}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  )
}
