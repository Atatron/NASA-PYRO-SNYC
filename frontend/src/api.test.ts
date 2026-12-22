import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerTo, getJSON, reasonOf, remember } from './api'

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers })
let answers: Response[] = []
const asked = vi.fn(async () => answers.shift()!)

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('fetch', asked); asked.mockClear() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('a question to a busy server', () => {
  it('is asked again after the time the server names', async () => {
    answers = [answer(503, { detail: 'busy' }, { 'retry-after': '5' }), answer(200, { n: 1 })]
    const got = getJSON('/api/a')
    await vi.advanceTimersByTimeAsync(4900)
    expect(asked).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(await got).toEqual({ n: 1 })
  })
  it('gives up after three more attempts, with the reason of the server', async () => {
    answers = Array.from({ length: 5 }, () => answer(503, { detail: 'Many questions are waiting.' }, { 'retry-after': '5' }))
    const got = expect(getJSON('/api/b')).rejects.toThrow('Many questions are waiting.')
    await vi.advanceTimersByTimeAsync(60_000)
    await got
    expect(asked).toHaveBeenCalledTimes(4)
  })
  it('says at once when the wait would be long, or when no time is named', async () => {
    answers = [answer(503, { detail: 'no archive' }, { 'retry-after': '30' }), answer(503, { detail: 'no key' })]
    await expect(getJSON('/api/c')).rejects.toThrow('no archive')
    await expect(getJSON('/api/d')).rejects.toThrow('no key')
    expect(asked).toHaveBeenCalledTimes(2)
  })
  it('is asked once more when its answer breaks off on the way', async () => {
    const broken = () => new Response(new ReadableStream({ pull(c) { c.error(new TypeError('network error')) } }))
    answers = [broken(), answer(200, { n: 2 }), broken(), answer(422, { detail: 'no such area' }), broken(), broken()]
    expect(await getJSON('/api/e')).toEqual({ n: 2 })
    await expect(getJSON('/api/f')).rejects.toThrow('no such area')
    await expect(getJSON('/api/g')).rejects.toThrow(reasonOf(0))
    expect(asked).toHaveBeenCalledTimes(6)
  })
})

describe('answerTo', () => {
  const old = { data: { total: 2106 }, loading: false, error: null, url: '/api/now?platforms=N20' }
  it('never hands out the answer to the question before', () => {
    expect(answerTo(old, old.url)).toBe(old)
    expect(answerTo(old, '/api/now?platforms=SNPP')).toEqual({ data: null, loading: true, error: null, url: '/api/now?platforms=SNPP' })
    expect(answerTo({ ...old, data: null, error: 'no answer' }, '/api/now?platforms=SNPP').error).toBeNull()
    expect(answerTo(old, null)).toEqual({ data: null, loading: false, error: null, url: null })
  })
  it('has an answer that came before at once', () => {
    remember('/api/now?platforms=Aqua', { total: 7 })
    expect(answerTo(old, '/api/now?platforms=Aqua')).toEqual({ data: { total: 7 }, loading: false, error: null, url: '/api/now?platforms=Aqua' })
  })
})
