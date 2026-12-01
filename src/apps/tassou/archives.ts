import { unzipFiles, zipFiles, type ZipEntry } from '../../shared/zip'
import { blobToU8 } from '../../shared/zip'

export const MAX_ARCHIVE_ENTRIES = 1000
export const MAX_ENTRY_UNCOMPRESSED = 100 * 1024 * 1024
export const MAX_TOTAL_UNCOMPRESSED = 500 * 1024 * 1024

export interface ArchiveStats {
  entries: number
  compressedBytes: number
  uncompressedBytes: number
}

export class ArchiveRefused extends Error {}

export function assertSafeName(name: string): void {
  const n = name.replace(/\\/g, '/')
  if (n.startsWith('/') || /^[a-zA-Z]:/.test(n) || n.split('/').includes('..')) {
    throw new ArchiveRefused(`Chemin dangereux refusé : ${name}`)
  }
}

export async function assertNotEncrypted(buf: Uint8Array): Promise<void> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let eocd = -1
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 65536; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ArchiveRefused('ZIP invalide (EOCD introuvable)')
  const count = dv.getUint16(eocd + 10, true)
  let ptr = dv.getUint32(eocd + 16, true)
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(ptr, true) !== 0x02014b50) throw new ArchiveRefused('ZIP invalide (central)')
    const flags = dv.getUint16(ptr + 8, true)
    const nameLen = dv.getUint16(ptr + 28, true)
    const extraLen = dv.getUint16(ptr + 30, true)
    const commentLen = dv.getUint16(ptr + 32, true)
    if (flags & 0x1) throw new ArchiveRefused('Archive chiffrée — refusée (aucune saisie de mot de passe)')
    ptr += 46 + nameLen + extraLen + commentLen
  }
}

export function applyExpansionLimits(entries: ZipEntry[]): void {
  if (entries.length > MAX_ARCHIVE_ENTRIES) throw new ArchiveRefused(`Trop d’entrées (${entries.length} > ${MAX_ARCHIVE_ENTRIES})`)
  let total = 0
  for (const e of entries) {
    assertSafeName(e.name)
    if (e.data.length > MAX_ENTRY_UNCOMPRESSED) throw new ArchiveRefused(`« ${e.name} » dépasse le plafond d’expansion de 100 Mo décompressés`)
    total += e.data.length
    if (total > MAX_TOTAL_UNCOMPRESSED) throw new ArchiveRefused('Poids décompressé cumulé au-delà du plafond de 500 Mo — archive dépassant le plafond d’expansion refusée')
  }
}

export function parseTar(buf: Uint8Array): ZipEntry[] {
  const out: ZipEntry[] = []
  let off = 0
  while (off + 512 <= buf.length) {
    const block = buf.subarray(off, off + 512)
    if (block.every((b) => b === 0)) break
    const name = new TextDecoder().decode(block.subarray(0, 100)).replace(/\0.*$/s, '')
    const sizeOct = new TextDecoder().decode(block.subarray(124, 136)).replace(/\0.*$/s, '').trim()
    const size = parseInt(sizeOct || '0', 8) || 0
    const type = String.fromCharCode(block[156] ?? 0x30)
    off += 512
    if (type === '0' || type === '\0') {
      if (name) out.push({ name, data: buf.subarray(off, off + size) })
    }
    off += Math.ceil(size / 512) * 512
  }
  if (!out.length) throw new ArchiveRefused('TAR illisible')
  return out
}

export async function gunzip(buf: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as unknown as { DecompressionStream?: new (f: string) => { readable: ReadableStream; writable: WritableStream } }).DecompressionStream
  if (!DS) throw new ArchiveRefused('Décompression GZ indisponible sur cet appareil')
  const ds = new DS('gzip')
  const stream = new Blob([buf as BlobPart]).stream().pipeThrough(ds)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function unpackToZip(file: File, format: string): Promise<{ blob: Blob; stats: ArchiveStats }> {
  const raw = new Uint8Array(await file.arrayBuffer())
  let entries: ZipEntry[]
  if (format === 'zip') {
    await assertNotEncrypted(raw)
    entries = await unzipFiles(new Blob([raw]))
  } else if (format === 'tar') {
    entries = parseTar(raw)
  } else if (format === 'gz') {
    entries = [{ name: file.name.replace(/\.gz$/i, '') || 'contenu', data: await gunzip(raw) }]
  } else if (format === 'tgz') {
    entries = parseTar(await gunzip(raw))
  } else {
    throw new ArchiveRefused(`Format d’archive non pris en charge : ${format}`)
  }
  applyExpansionLimits(entries)
  const blob = await zipFiles(entries)
  const uncompressed = entries.reduce((a, e) => a + e.data.length, 0)
  return { blob, stats: { entries: entries.length, compressedBytes: blob.size, uncompressedBytes: uncompressed } }
}

export async function repackZip(file: File): Promise<{ blob: Blob; stats: ArchiveStats }> {
  return unpackToZip(file, 'zip')
}
