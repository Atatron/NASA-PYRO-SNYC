// The page on paper and as files.
import { useState } from 'react'
import { Sheet } from '../atlas/Sheet'
import { FileLink } from '../components/FileLink'
import { useRegions } from '../hooks'
import { insQS } from '../insights'
import type { Critical } from '../record/rules'
import { shortName } from '../globe/area'
import { useApp } from '../state'
import { Briefing } from './Briefing'
import type { Lang } from './briefingText'
import type { SeasonOf } from './useSeason'

export function TakeAway({ season, crit, share }: { season: SeasonOf; crit: Critical | null; share: number }) {
  const s = useApp(), regions = useRegions(), [lang, setLang] = useState<Lang | null>(null), { asOf } = season.base!, qs = insQS(s, season.series, `${asOf.slice(0, 4)}-01-01`, asOf)
  const area = s.aoi.startsWith('circle:') ? `${s.aoi.split(',')[2]} km` : shortName(regions.find((r) => r.id === s.aoi)?.name ?? 'Indonesia')
  return (
    <Sheet screenOnly title="On paper and as files" testid="take-away" notesLabel="Repeat it on your own machine" lead="The briefing puts the headline, the race of the years, the critical weeks and the limits of the data on one page. The archive holds every table of this page as CSV, with the method."
      notes={<><p>The same numbers from the command line, with the database of your own installation:</p><pre className="num overflow-x-auto whitespace-pre-wrap break-words border border-line p-3 text-[13px]">python -m pyrosync.cli insights --aoi {s.aoi} --series {season.series} --as-of {asOf} --out insights</pre></>}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-primary" onClick={() => setLang('en')}>Briefing in English</button>
        <button type="button" className="btn" onClick={() => setLang('id')} lang="id">Ringkasan dalam bahasa Indonesia</button>
        <FileLink className="btn" href={`/api/export/insights.zip?${qs}`}>Tables and method (ZIP)</FileLink>
      </div>
      {lang && <Briefing season={season} crit={crit} share={share} area={area} lang={lang} onClose={() => setLang(null)} />}
    </Sheet>
  )
}
