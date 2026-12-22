// Loading pictures into textures without any colour conversion: the shaders decode sRGB themselves.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Texture } from 'three'
import { download, type Download } from '../net'

/** Own pictures are heavy and share the site's connections; the tiles of NASA come from another host. */
async function picture(url: string, signal?: AbortSignal): Promise<Download> {
  if (url.startsWith('/')) return download(url, { heavy: true, signal })
  const r = await fetch(url, { signal })
  return { status: r.status, ok: r.ok, type: r.headers.get('content-type') ?? '', body: await r.blob() }
}

export async function loadBitmap(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
  const r = await picture(url, signal)
  if (!r.ok || r.type.includes('text/html')) throw new Error(`Image not available (${r.status})`)
  return createImageBitmap(r.body, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}

/** `around`: the picture spans all longitudes, so its left and right edges join. */
export function pictureTexture(image: ImageBitmap, around: boolean, anisotropy = 8): Texture {
  const t = new Texture(image)
  t.flipY = false
  t.colorSpace = NoColorSpace
  t.wrapS = around ? RepeatWrapping : ClampToEdgeWrapping
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.generateMipmaps = true
  t.anisotropy = anisotropy
  t.needsUpdate = true
  t.onUpdate = () => { image.close(); t.onUpdate = null } // the GPU holds its own copy now
  return t
}

export async function loadPicture(url: string, around: boolean, signal?: AbortSignal): Promise<Texture> {
  return pictureTexture(await loadBitmap(url, signal), around)
}

export function blackTexture(): DataTexture {
  const t = new DataTexture(new Uint8Array(4), 1, 1)
  t.needsUpdate = true
  return t
}
