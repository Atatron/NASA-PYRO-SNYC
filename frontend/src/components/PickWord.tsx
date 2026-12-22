// A choice that is a word of the headline, for example the year the sentence is about.
import { Fragment, type ReactNode } from 'react'
import { Icon } from './ui'

export function PickWord({ label, value, options, onChange, testid }: { label: string; value: string; options: string[]; onChange: (v: string) => void; testid?: string }) {
  return (
    <span className="pick-word">
      <span aria-hidden>{value}</span>
      <Icon name="down" className="h-[.55em] w-[.55em] shrink-0 self-center opacity-70" />
      <select aria-label={label} data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0 [&_*]:bg-panel [&_*]:text-ink">
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </span>
  )
}

/** Puts a control in the place of one word of a sentence. */
export function withWord(sentence: string, word: string, control: ReactNode): ReactNode {
  const at = sentence.lastIndexOf(word)
  if (at < 0) return sentence
  // the full stop stays with the word before it, so that it never starts a line
  const rest = sentence.slice(at + word.length)
  return <Fragment>{sentence.slice(0, at)}<span className="whitespace-nowrap">{control}{rest.slice(0, 1) === '.' ? '.' : ''}</span>{rest.slice(0, 1) === '.' ? rest.slice(1) : rest}</Fragment>
}
