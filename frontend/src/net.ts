// Downloads of the site's own files that survive a hanging connection.
// A browser sends everything for one site through a single connection. Measured on the live site, a few megabytes of pictures can make
// that connection hang, and the detections then came after 20 seconds instead of 3. Requests without credentials travel on a
// connection of their own: heavy files use that one, and a download that stops is asked again on the connection it did not use.

export interface Download { status: number; ok: boolean; type: string; body: Blob }
interface Options { heavy?: boolean; headers?: Record<string, string>; signal?: AbortSignal }

/** One entry per try: how long it may go without receiving anything, in ms. */
const PATIENCE = [3000, 5000, 9000, 20000]

export async function download(url: string, { heavy = false, headers, signal }: Options = {}): Promise<Download> {
  let refused: Download | null = null, failure: unknown
  for (const [i, patience] of PATIENCE.entries()) {
    const apart = heavy === (i % 2 === 0)
    try {
      // a browser would join a second request for a file to the one that still fills its cache, and wait with it: 'reload' starts afresh
      const got = await attempt(url, { headers, credentials: apart ? 'omit' : 'same-origin', cache: i ? 'reload' : 'default' }, patience, signal)
      if (got.ok || refused) return got
      refused = got // believed when heard twice: a file can be missing while a new version goes live, and a protected copy of the site wants credentials
    } catch (e) {
      if (signal?.aborted) throw e
      failure = e
    }
  }
  if (refused) return refused
  throw failure
}

async function attempt(url: string, init: RequestInit, patience: number, page?: AbortSignal): Promise<Download> {
  const stop = new AbortController(), quit = () => stop.abort(), parts: Uint8Array<ArrayBuffer>[] = []
  let timer = setTimeout(quit, patience)
  const alive = () => { clearTimeout(timer); timer = setTimeout(quit, patience) }
  page?.addEventListener('abort', quit)
  if (page?.aborted) quit()
  try {
    const r = await fetch(url, { ...init, signal: stop.signal }), reader = r.body?.getReader()
    alive()
    for (let x = await reader?.read(); x && !x.done; x = await reader!.read()) { parts.push(x.value); alive() }
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, ok: r.ok, type, body: new Blob(parts, { type }) }
  } finally {
    clearTimeout(timer)
    page?.removeEventListener('abort', quit)
  }
}
