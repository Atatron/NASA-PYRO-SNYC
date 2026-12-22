import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { download } from './net'

type Step = number | 'hang' | 'break' // bytes to send, or what happens instead
const asked: { credentials?: string; cache?: string; range: string | null; signal: AbortSignal }[] = []

/** A network whose tries follow a script: every try sends its steps, one per second. */
function network(...tries: { status?: number; steps: Step[]; silent?: boolean }[]) {
  vi.stubGlobal('fetch', vi.fn((_: string, init: RequestInit = {}) => {
    const { status = 200, steps, silent } = tries[Math.min(asked.length, tries.length - 1)], signal = init.signal ?? new AbortController().signal
    asked.push({ credentials: init.credentials, cache: init.cache, range: new Headers(init.headers).get('range'), signal })
    const cut = (fail: (e: Error) => void) => signal.addEventListener('abort', () => fail(new DOMException('aborted', 'AbortError')))
    if (silent) return new Promise((_, no) => cut(no))
    let i = 0
    const body = new ReadableStream({
      start(c) { cut((e) => { try { c.error(e) } catch { /* finished */ } }) },
      async pull(c) {
        const s = steps[i++]
        if (s === undefined) return c.close()
        if (s === 'break') return c.error(new TypeError('network error'))
        if (s === 'hang') return new Promise(() => {})
        await new Promise((r) => setTimeout(r, 1000))
        if (!signal.aborted) c.enqueue(new Uint8Array(s).fill(i))
      },
    }, { highWaterMark: 0 })
    return Promise.resolve(new Response(body, { status, headers: { 'content-type': 'application/x-test' } }))
  }))
}
const lanes = () => asked.map((a) => a.credentials)
async function run<T>(p: Promise<T>, seconds = 60): Promise<T> {
  p.catch(() => {})
  await vi.advanceTimersByTimeAsync(seconds * 1000)
  return p
}

beforeEach(() => { vi.useFakeTimers(); asked.length = 0 })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('download', () => {
  it('returns the whole file with one request when nothing goes wrong', async () => {
    network({ steps: [2, 3] })
    const got = await run(download('/a.bin', { headers: { Range: 'bytes=0-4' } }))
    expect([got.status, got.ok, got.type, [...new Uint8Array(await got.body.arrayBuffer())]]).toEqual([200, true, 'application/x-test', [1, 1, 2, 2, 2]])
    expect([asked.length, asked[0].range]).toEqual([1, 'bytes=0-4'])
  })

  it('keeps heavy files off the connection that carries the data', async () => {
    network({ steps: [1] })
    await run(download('/a.bin')); await run(download('/picture.webp', { heavy: true }))
    expect(lanes()).toEqual(['same-origin', 'omit'])
  })

  it('asks again on the other connection when no answer comes', async () => {
    network({ steps: [], silent: true }, { steps: [4] })
    const got = await run(download('/a.bin'), 5)
    expect([got.body.size, lanes(), asked[0].signal.aborted]).toEqual([4, ['same-origin', 'omit'], true])
  })

  it('asks again when an answer stops half way, and does not mix the two halves', async () => {
    network({ steps: [2, 'hang'] }, { steps: [1, 4] })
    expect([...new Uint8Array(await (await run(download('/a.bin'))).body.arrayBuffer())]).toEqual([1, 2, 2, 2, 2])
  })

  it('does not let the browser join a second try to the download that hangs', async () => {
    network({ steps: [2, 'hang'] }, { steps: [1] })
    await run(download('/a.bin'))
    expect(asked.map((a) => a.cache)).toEqual(['default', 'reload']) // 'reload' starts afresh and still keeps the file for the next visit
  })

  it('waits for a slow line as long as something arrives', async () => {
    network({ steps: Array(30).fill(1) }) // half a minute in all, one byte a second
    expect([(await run(download('/a.bin'))).body.size, asked.length]).toEqual([30, 1])
  })

  it('tries four times and then says what went wrong', async () => {
    network({ steps: [1, 'break'] })
    await expect(run(download('/a.bin'))).rejects.toThrow('network error')
    expect(lanes()).toEqual(['same-origin', 'omit', 'same-origin', 'omit'])
  })

  it('believes a refusal when it hears it twice, and asks a protected copy of the site again with credentials', async () => {
    network({ status: 404, steps: [] })
    expect([(await run(download('/a.bin'))).status, asked.length]).toEqual([404, 2])
    asked.length = 0
    network({ status: 401, steps: [] }, { steps: [3] })
    expect([(await run(download('/picture.webp', { heavy: true }))).body.size, lanes()]).toEqual([3, ['omit', 'same-origin']])
  })

  it('stops at once when the page no longer wants the file', async () => {
    network({ steps: [1, 'hang'] })
    const stop = new AbortController(), p = download('/a.bin', { signal: stop.signal })
    p.catch(() => {})
    await vi.advanceTimersByTimeAsync(1500); stop.abort()
    await expect(run(p)).rejects.toThrow('aborted')
    expect(asked.length).toBe(1)
  })
})
