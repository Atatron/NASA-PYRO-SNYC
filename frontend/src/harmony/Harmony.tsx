// How far the shared scale can be trusted: Aqua is taken away and has to be recovered from the other satellites.
import type { Region } from '../api'
import { Answer, Finding, Page, Sheet, WhenNear } from '../atlas/Sheet'
import type { AreaTest } from '../fusion'
import { FileLink } from '../components/FileLink'
import { shortName } from '../globe/area'
import { useFilterQS } from '../hooks'
import { useApp } from '../state'
import { cls, fmtDate, fmtNum, keep, plain, sentence } from '../util'
import { Cells } from './Cells'
import { RatioScale } from './RatioScale'
import { ratioRows } from './ratios'
import { Rules } from './Rules'
import { SameFire } from './SameFire'
import { useTest } from './useTest'
import { closeTo, closeYears, headline, lead, rules } from './verdict'
import { WithoutAqua } from './WithoutAqua'
import { PIXELS, Worth, rates } from './Worth'

export function Harmony({ regions }: { regions: Region[] }) {
  const aoi = useApp((s) => s.aoi), test = useTest(), named = regions.find((r) => r.id === aoi), area = named ? shortName(named.name) : aoi === 'none' ? 'the whole archive' : 'this area'
  return (
    <Page testid="harmonization-page">
      <Answer q={test} what="The test of the shared scale" height={620}>{(d) => <Tested d={d} area={area} />}</Answer>
    </Page>
  )
}

function Tested({ d, area }: { d: AreaTest; area: string }) {
  const q = useFilterQS()
  const r = d.report, v = r.validation, did = lead(v), all = rules(r), [close, n] = closeYears(v), rows = ratioRows(v, d.regions), worth = rates(r.pairs), terra = r.pairs.Terra, status = r.gate.status
  const months = rows.find((x) => x.id === 'months'), cells = rows.find((x) => x.id === 'cells')
  return (
    <>
      <Finding lead={did ? keep(did) : plain(v.reason ?? 'This area has too few fires for a test. The harmonized values shown elsewhere use the ratios of all Indonesia.')}>{headline(r, area)}</Finding>
      <p data-testid="fusion-gate" data-status={status} className="-mt-8 max-w-[68ch] text-[15px] leading-relaxed wide:-mt-14"><b className={cls(status !== 'passes' && 'text-[var(--c-warn-ink)]')}>{status === 'insufficient' ? 'Not tested.' : all.says}</b> The rules are the project’s own. No agency has reviewed them, and nothing here is a forecast.</p>

      {n > 0 && d.left_out.available && (
        <Sheet open testid="years-without" title={sentence(closeTo(close, n, 'year'))}
          lead="Every year is estimated with ratios from the years before it, as if Aqua had failed on New Year’s Day. Close means 0.8 to 1.25 times what Aqua saw. Choose a year to see its days."
          notes={<><p>{plain(v.rolling_origin!.rule)}</p><p>The estimate of a day is the mean of the satellites that have a record that day, each multiplied by its own ratio. {r.reference_doc && plain(r.reference_doc)}</p><p>{plain(r.coverage.note)}</p></>}>
          <WithoutAqua v={v} left={d.left_out} />
        </Sheet>
      )}

      {rows.length > 1 && (
        <Sheet testid="ratio-rows" title="The closer you look, the wider the scatter"
          lead={<>Each dot is an estimate without Aqua divided by what Aqua saw. {months && cells ? `Of the single months ${fmtNum(months.inside)} of ${fmtNum(months.dots.length)} lie in the band, of the single cells ${fmtNum(cells.inside)} of ${fmtNum(cells.dots.length)}. ` : ''}Totals over long times and large areas can be compared across satellites; one cell or one night cannot.</>}
          notes={<><p>{plain(v.monthly ? 'A single month needs at least 20 tested days, a cell at least 20 days with fire.' : '')} {plain(v.seasonal?.rule ?? '')}</p><p>{plain(v.transitions?.rule ?? '')}</p></>}>
          <RatioScale rows={rows} />
        </Sheet>
      )}

      {worth.length > 0 && (
        <Sheet beside testid="worth-section" title={worth.length > 1 ? `One Aqua detection stands for ${Math.min(...worth.map((w) => w.value)).toFixed(1)} to ${Math.max(...worth.map((w) => w.value)).toFixed(1)} of VIIRS` : `One Aqua detection stands for ${worth[0].value.toFixed(1)} of VIIRS`}
          lead={<>VIIRS sees with pixels of 375 m, MODIS with pixels of 1 km, so the same fire is counted more often. The pictures show one burning area in South Sumatra before dawn on 16 October 2023, two minutes apart. By area alone {PIXELS.toFixed(1)} small pixels fit into a large one; the ratios used here are fitted to the counts of days that both satellites saw.</>}
          notes={<><p>{plain(r.equation)}. {plain(r.eligibility_rule.charAt(0).toUpperCase() + r.eligibility_rule.slice(1))}.</p><p>The bars show the 95% interval of the fit, from resampling whole months. Ratios are fitted on {worth.map((w) => `${fmtNum(r.pairs[w.key].overlap_days)} days for ${w.name}`).join(', ')}.</p></>}
          aside={terra && !terra.used && terra.c ? <p className="max-w-[46ch] text-sm leading-relaxed text-muted"><b className="text-ink">Terra stays out.</b> It passes in the morning, when other fires burn. Tested the same way, {terra.rolling_years?.filter((y) => y.within_level).length ?? 0} of its {terra.rolling_years?.length ?? 0} years came close to Aqua, so its counts are shown on their own and never mixed in.</p> : undefined}>
          <WhenNear height={560}><div className="space-y-9"><SameFire /><Worth rows={worth} /></div></WhenNear>
        </Sheet>
      )}

      {status !== 'insufficient' && (
        <Sheet beside testid="rules" title={all.passed === all.all ? `The ${all.all} rules, fixed before the test was run` : `${all.all - all.passed} of ${all.all} rules are not met`}
          lead={<>The test period begins on {fmtDate(v.split!)}: the last fifth of all days with fire and a record of Aqua. MAE is the mean miss per day, RMSE weighs large misses more.</>}
          aside={<FileLink className="link tap text-sm" data-testid="fusion-zip" href={`/api/export/fusion.zip?${q}`}>Report and daily values (ZIP)</FileLink>}
          notes={<p>{plain(r.gate.note ?? '')} Method {r.method_version}, rules {r.gate_version}.</p>}>
          <Rules checks={r.gate.checks} testid="fusion-checks" />
        </Sheet>
      )}

      {d.regions.available && <Cells packed={d.regions} area={area} />}
    </>
  )
}
