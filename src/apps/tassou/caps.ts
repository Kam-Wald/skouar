import { DEFAULT_CAPS, type Caps } from './matrix'
import { loadMp3Encoder } from './mp3Encoder'

const TINY_AVIF =
  'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxVm00RDBJbWFnZQ==' +
  'AAAAABtZGF0YQAAAAAAcGhpcWIAAAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAAAADBwaWN0AAAAAAAAAAEAAQAAAQAAABQAAAApliceAAAAAAHnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAAAADBwaWN0AAAAAAAAAAEAAQAAAQAAABQAAAAaMIAAAB9pbmZlAgEKAgECAAAAAQAAAWQAAAK0cTA0AQAA'

export async function detectCaps(): Promise<Caps> {
  const caps: Caps = { ...DEFAULT_CAPS }
  try {
    const c = document.createElement('canvas')
    caps.webpEncode = c.toDataURL('image/webp').startsWith('data:image/webp')
  } catch {
    caps.webpEncode = false
  }
  caps.compressionStream = typeof (globalThis as unknown as { CompressionStream?: unknown }).CompressionStream === 'function'
  try {
    const ok = await Promise.race([
      new Promise<boolean>((res) => {
        const imgEl = new Image()
        imgEl.onload = () => res(imgEl.width > 0)
        imgEl.onerror = () => res(false)
        imgEl.src = TINY_AVIF
      }),
      new Promise<boolean>((res) => setTimeout(() => res(false), 2000))
    ])
    caps.avifDecode = ok
  } catch {
    caps.avifDecode = false
  }
  try {
    await import('heic2any')
    caps.heicDecode = true
  } catch {
    caps.heicDecode = false
  }
  try {
    await loadMp3Encoder()
    caps.mp3Encode = true
  } catch {
    caps.mp3Encode = false
  }
  return caps
}
