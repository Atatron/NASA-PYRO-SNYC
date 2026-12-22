import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Title } from './Story'

const words = (html: string) => [...html.matchAll(/<(h1|p)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim())

describe('first picture', () => {
  const page = readFileSync('index.html', 'utf8'), title = words(renderToStaticMarkup(<Title watch={() => {}} still={false} setStill={() => {}} calm />))
  it('says the same before and after the program has loaded', () => {
    expect(title).toHaveLength(3)
    expect(words(page.slice(page.indexOf('id="first"'))).slice(0, 3)).toEqual(title)
  })
  it('explains the still picture where the globe cannot be drawn', () => {
    const still = renderToStaticMarkup(<Title watch={null} still={false} setStill={() => {}} calm />)
    expect(still).toContain('the picture stands still')
    expect(still).not.toContain('watch-day')
  })
})
