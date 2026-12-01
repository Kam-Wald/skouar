export type SourceKind = 'image' | 'audio' | 'document' | 'archive'

export type DetectStatus = 'ok' | 'extension-mismatch' | 'unknown' | 'corrupt' | 'refused'

export interface Detection {
  kind: SourceKind | 'unknown' | 'refused'
  format: string | null
  label: string
  status: DetectStatus
  detail: string
}

const EXT_FORMATS: Record<string, string> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  gif: 'gif',
  webp: 'webp',
  bmp: 'bmp',
  svg: 'svg',
  avif: 'avif',
  heic: 'heic',
  heif: 'heic',
  mp3: 'mp3',
  wav: 'wav',
  ogg: 'ogg',
  opus: 'ogg',
  m4a: 'm4a',
  aac: 'aac',
  flac: 'flac',
  pdf: 'pdf',
  zip: 'zip',
  gz: 'gz',
  tgz: 'tgz',
  tar: 'tar',
  rar: 'rar',
  csv: 'csv',
  json: 'json',
  md: 'md',
  markdown: 'md',
  html: 'html',
  htm: 'html',
  txt: 'txt',
  docx: 'docx',
  odt: 'odt'
}

const FORMAT_LABELS: Record<string, string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  gif: 'GIF',
  webp: 'WebP',
  bmp: 'BMP',
  svg: 'SVG',
  avif: 'AVIF',
  heic: 'HEIC',
  mp3: 'MP3',
  wav: 'WAV',
  ogg: 'OGG',
  m4a: 'M4A',
  aac: 'AAC',
  flac: 'FLAC',
  pdf: 'PDF',
  zip: 'ZIP',
  gz: 'GZ',
  tgz: 'TAR.GZ',
  tar: 'TAR',
  rar: 'RAR',
  csv: 'CSV',
  json: 'JSON',
  md: 'Markdown',
  html: 'HTML',
  txt: 'TXT',
  docx: 'DOCX',
  odt: 'ODT'
}

const KIND_OF: Record<string, SourceKind> = {
  png: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  avif: 'image',
  heic: 'image',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  aac: 'audio',
  flac: 'audio',
  pdf: 'document',
  csv: 'document',
  json: 'document',
  md: 'document',
  html: 'document',
  txt: 'document',
  zip: 'archive',
  gz: 'archive',
  tgz: 'archive',
  tar: 'archive'
}

const ascii = (buf: Uint8Array, start: number, len: number): string => {
  let s = ''
  for (let i = start; i < Math.min(start + len, buf.length); i++) s += String.fromCharCode(buf[i])
  return s
}

const has = (buf: Uint8Array, sig: number[], start = 0): boolean => {
  if (buf.length < start + sig.length) return false
  return sig.every((b, i) => buf[start + i] === b)
}

const extOf = (name: string): string => {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim())
  return m ? m[1].toLowerCase() : ''
}

const looksLikeCsv = (text: string): boolean => {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) return false
  for (const d of [',', ';', '\t']) {
    const counts = lines.slice(0, 5).map((l) => l.split(d).length)
    if (counts.every((c) => c > 1) && new Set(counts).size === 1) return true
  }
  return false
}

const looksLikeMarkdown = (text: string): boolean => {
  const lines = text.split(/\r?\n/)
  return lines.some((l) => /^(#{1,6}\s|\s*[-*+]\s+\[[ x]\]|\s*[-*+]\s+\S|```|\*\*[^*]+\*\*)/.test(l))
}

const looksLikeHtml = (text: string): boolean => {
  const head = text.slice(0, 512).toLowerCase()
  return head.includes('<!doctype html') || head.includes('<html') || /<\/?(p|div|table|h[1-6]|ul|ol|span|strong)\b/.test(head)
}

const detectBinary = (buf: Uint8Array): string | null => {
  if (buf.length === 0) return null
  if (has(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (has(buf, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (ascii(buf, 0, 6) === 'GIF87a' || ascii(buf, 0, 6) === 'GIF89a') return 'gif'
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 4) === 'WEBP') return 'webp'
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 4) === 'WAVE') return 'wav'
  if (ascii(buf, 0, 2) === 'BM') return 'bmp'
  if (ascii(buf, 4, 4) === 'ftyp') {
    const brand = ascii(buf, 8, 4).toLowerCase()
    if (brand.startsWith('hei') || brand === 'mif1' || brand === 'msf1') return 'heic'
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (brand.includes('m4a') || brand === 'mp42' || brand === 'isom' || brand === 'mp41' || brand === 'dash') return 'm4a'
    return 'mp4'
  }
  if (ascii(buf, 0, 4) === 'OggS') return 'ogg'
  if (ascii(buf, 0, 4) === 'fLaC') return 'flac'
  if (ascii(buf, 0, 3) === 'ID3') return 'mp3'
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    const layer = (buf[1] >> 1) & 0x3
    if (layer === 0x1) return 'mp3'
    if ((buf[1] & 0x06) === 0x02 || buf[1] === 0xf1 || buf[1] === 0xf9) return 'aac'
    return 'mp3'
  }
  if (ascii(buf, 0, 4) === '%PDF') return 'pdf'
  if (has(buf, [0x50, 0x4b, 0x03, 0x04]) || has(buf, [0x50, 0x4b, 0x05, 0x06]) || has(buf, [0x50, 0x4b, 0x07, 0x08])) return 'zip'
  if (has(buf, [0x1f, 0x8b])) return 'gz'
  if (ascii(buf, 0, 4) === 'Rar!') return 'rar'
  if (buf.length >= 262 && ascii(buf, 257, 5) === 'ustar') return 'tar'
  return null
}

const detectText = (name: string, mime: string, buf: Uint8Array): string | null => {
  if (buf.length === 0) return null
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) buf = buf.subarray(3)
  const sample = buf.length > 65536 ? buf.subarray(0, 65536) : buf
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: false }).decode(sample)
  } catch {
    return null
  }
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) return null
  const trimmed = text.trimStart()
  if (trimmed.startsWith('<svg') || trimmed.startsWith('<?xml') && trimmed.slice(0, 512).includes('<svg')) return 'svg'
  if (looksLikeHtml(trimmed)) return 'html'
  if (looksLikeCsv(trimmed)) return 'csv'
  try {
    JSON.parse(trimmed)
    return 'json'
  } catch {
    // pas du JSON
  }
  if (looksLikeMarkdown(trimmed)) return 'md'
  if (mime.startsWith('text/') || extOf(name) === 'txt') return 'txt'
  return 'txt'
}

export function detectBuffer(name: string, mime: string, buf: Uint8Array): Detection {
  const ext = extOf(name)
  if (ext === 'docx') {
    return { kind: 'refused', format: 'docx', label: FORMAT_LABELS.docx, status: 'refused', detail: 'DOCX non pris en charge en v1 — utiliser un autre outil pour ce format.' }
  }
  if (ext === 'odt') {
    return { kind: 'refused', format: 'odt', label: FORMAT_LABELS.odt, status: 'refused', detail: 'ODT non pris en charge en v1 — utiliser un autre outil pour ce format.' }
  }
  if (buf.length === 0) {
    return { kind: 'unknown', format: null, label: 'Vide', status: 'corrupt', detail: 'Le fichier est vide (0 octet).' }
  }
  const bin = detectBinary(buf)
  const format = bin ?? detectText(name, mime, buf)
  if (!format) {
    return { kind: 'unknown', format: null, label: 'Inconnu', status: 'unknown', detail: 'Signature non reconnue — format inconnu.' }
  }
  if (format === 'rar') {
    return { kind: 'refused', format: 'rar', label: FORMAT_LABELS.rar, status: 'refused', detail: 'RAR exclu de Tassou — aucune extraction RAR en v1.' }
  }
  const extFormat = EXT_FORMATS[ext]
  const mismatch = extFormat && extFormat !== format && !(extFormat === 'jpeg' && format === 'jpeg')
  const kind = KIND_OF[format] ?? 'unknown'
  const label = FORMAT_LABELS[format] ?? format.toUpperCase()
  return {
    kind,
    format,
    label,
    status: mismatch ? 'extension-mismatch' : 'ok',
    detail: mismatch ? `${label} détecté malgré l'extension .${ext} — la signature du contenu gouverne.` : `${label} détecté.`
  }
}

export async function detectFile(file: File): Promise<Detection> {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer())
  const big = new Uint8Array(await file.slice(0, Math.min(file.size, 65536)).arrayBuffer())
  const buf = big.length >= 262 ? big : head
  return detectBuffer(file.name, file.type, buf)
}

export function formatLabel(format: string | null): string {
  return (format && FORMAT_LABELS[format]) || format || '—'
}
