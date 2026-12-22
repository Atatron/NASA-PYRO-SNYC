// Loading pictures into textures without any colour conversion: the shaders decode sRGB themselves.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Texture } from 'three'

export async function loadBitmap(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
  const r = await fetch(url, { signal })
  if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`Image not available (${r.status})`)
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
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
