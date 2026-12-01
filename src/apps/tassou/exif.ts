export interface ExifInfo {
  orientation: number
  hasGps: boolean
  tags: string[]
}

const TAG_NAMES: Record<number, string> = {
  0x010f: 'appareil',
  0x0110: 'modèle',
  0x0112: 'orientation',
  0x0132: 'date',
  0x8769: 'EXIF',
  0x8825: 'GPS'
}

export function parseExif(buf: Uint8Array): ExifInfo {
  const info: ExifInfo = { orientation: 1, hasGps: false, tags: [] }
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return info
  let off = 2
  while (off + 4 <= buf.length) {
    if (buf[off] !== 0xff) break
    const marker = buf[off + 1]
    if (marker === 0xd9 || marker === 0xda) break
    const len = (buf[off + 2] << 8) | buf[off + 3]
    if (marker === 0xe1 && len >= 8) {
      const seg = buf.subarray(off + 4, off + 2 + len)
      const head = String.fromCharCode(...seg.subarray(0, 6))
      if (head === 'Exif\0\0') parseTiff(seg.subarray(6), info)
    }
    off += 2 + len
  }
  return info
}

function parseTiff(t: Uint8Array, info: ExifInfo): void {
  if (t.length < 8) return
  const le = t[0] === 0x49 && t[1] === 0x49
  const u16 = (o: number): number => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1])
  const u32 = (o: number): number => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) >>> 0 : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]) >>> 0)
  if (u16(2) !== 42) return
  const ifd0 = u32(4)
  const readIfd = (base: number): void => {
    if (base + 2 > t.length) return
    const n = u16(base)
    for (let i = 0; i < n; i++) {
      const e = base + 2 + i * 12
      if (e + 12 > t.length) break
      const tag = u16(e)
      if (TAG_NAMES[tag]) info.tags.push(TAG_NAMES[tag])
      if (tag === 0x0112) info.orientation = u16(e + 8) || 1
      if (tag === 0x8825) info.hasGps = true
    }
  }
  readIfd(ifd0)
}
