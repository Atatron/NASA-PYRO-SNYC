// The settings of a comparison, written as the sentence they mean.
import { FileLink } from '../components/FileLink'
import { Loading } from '../components/ui'
import { PickWord } from '../components/PickWord'
import { usePairSettings, type PairState } from '../harmonization'
import { fmtDate } from '../util'
import type { PairAnswer } from './usePair'
import { MODIS, VIIRS, nameOf } from './words'

const TOL = { '10 minutes': 10, '20 minutes': 20, '30 minutes': 30, '60 minutes': 60, '90 minutes': 90 }
const GRID = { '0.1°': 0.1, '0.25°': 0.25, '0.5°': 0.5, '1°': 1 }
const METRIC = { detections: 'detections', 'fire power': 'frp_sum' }
const UNITS = { 'pairs only': 'matched', 'pairs and cells that only VIIRS saw': 'matched_plus_proxy' }
const TEST = { '10%': 0.1, '20%': 0.2, '30%': 0.3 }
const DAYS = { 'all days that both have': 'all', 'the days chosen above': 'range' }

function Word<K extends keyof PairState>({ of, name, options }: { of: K; name: string; options: Record<string, unknown> }) {
  const h = usePairSettings()
  return <PickWord label={name} testid={`pair-${of}`} value={nameOf(options, h[of])} options={Object.keys(options)} onChange={(v) => h.set({ [of]: options[v] } as Partial<PairState>)} />
}

export function Settings({ p, area }: { p: PairAnswer; area: string }) {
  const ask = !p.running && (p.stale || !p.data)
  return (
    <div data-testid="pair-settings">
      <p className="max-w-[62ch] text-[1.0625rem] leading-[2.1] [&_.pick-word]:leading-snug [&_svg]:h-2.5 [&_svg]:w-2.5">
        Compare <Word of="viirs" name="VIIRS satellite" options={VIIRS} /> with <Word of="modis" name="MODIS satellite" options={MODIS} /> over <Word of="days" name="Days to use" options={DAYS} />.
        Two events are a pair when they lie in the same cell of <Word of="grid" name="Cell size" options={GRID} /> and at most <Word of="tol" name="Largest time difference" options={TOL} /> apart.
        Count <Word of="metric" name="What is counted" options={METRIC} />, fit the equation on <Word of="unitSet" name="Events used for the fit" options={UNITS} /> and test it on the last <Word of="testFraction" name="Share kept for the test" options={TEST} />.
      </p>
      <div className="mt-4 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted" aria-live="polite">
        {!p.days ? <span>These two have no days in common in this range.</span>
          : p.running ? <Loading label="The server compares every detection of both satellites" />
            : ask ? <><button type="button" className="btn btn-primary" data-testid="pair-run" onClick={p.start}>Run this comparison</button><span className="max-w-[60ch]">{area}, {fmtDate(p.days[0])} to {fmtDate(p.days[1])}. {p.data ? 'The result below belongs to other settings.' : 'It takes up to a minute.'}</span></>
              : <><span>{area}, {fmtDate(p.days[0])} to {fmtDate(p.days[1])}</span>{p.query && <FileLink className="link tap text-ink" data-testid="pair-zip" href={`/api/export/harmonization.zip?${p.query}`}>Report and pairs (ZIP)</FileLink>}</>}
      </div>
    </div>
  )
}
