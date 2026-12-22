// The rules of a test, each with what came out. Passed and failed differ in shape and word, never in colour alone.
import type { Check } from '../harmonization'
import { cls, plain } from '../util'

const NAME: Record<string, string> = { SNPP: 'Suomi NPP', N20: 'NOAA-20', N21: 'NOAA-21' }
/** The server writes for its logs; the page spells out satellites, symbols and terms of the trade. */
export const spell = (text: string): string => plain(text)
  .replace(/a fused estimate/g, 'an estimate').replace(/fused estimate/g, 'estimate').replace(/rolling-origin year/g, 'tested year').replace(/Held-out daily MAE and RMSE/, 'MAE and RMSE per test day').replace(/Held-out/g, 'Test').replace(/held-out/g, 'test')
  .replace(/Σ (?:fused|estimate) \/ Σ (Aqua|MODIS) = ([\d.]+)/g, '$2 times the $1 total')
  .replace(/\b(SNPP|N20|N21)\b/g, (k) => NAME[k]).replace(/([\d.])×/g, '$1 times').replace(/\s*≥\s*/g, ' at least ').replace(/\|MBE\|/g, 'mean bias').replace(/(\d) %/g, '$1%').replace(/ \(docs\/[^)]*\)/g, '').replace(/(?<![\d.,])1 (year|day|month|cell)s\b/g, '1 $1')

export function Rules({ checks, testid }: { checks: Check[]; testid?: string }) {
  return (
    <ul data-testid={testid}>
      {checks.map((c) => (
        <li key={c.id} className="grid gap-x-8 gap-y-0.5 border-t border-line py-3 text-sm first:border-t-0 first:pt-0 md:grid-cols-[6.5rem_minmax(0,1fr)_minmax(0,1.5fr)]">
          <span className={cls('flex items-start gap-2', c.passed ? 'text-muted' : 'font-bold text-flag')}>
            <svg aria-hidden viewBox="0 0 12 12" className="mt-[5px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">{c.passed ? <path d="m1.5 6.5 3 3 6-7" /> : <path d="m2 2 8 8M10 2l-8 8" />}</svg>{c.passed ? 'met' : 'not met'}
          </span>
          <span><b className="block font-bold">{spell(c.label)}</b>{c.value !== 'fitted' && <span className="num">{spell(c.value)}</span>}</span>
          <span className="text-[13px] leading-relaxed text-muted">{spell(c.rule)}</span>
        </li>
      ))}
    </ul>
  )
}
