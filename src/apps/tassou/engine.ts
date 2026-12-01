import type { Detection } from './detect'
import { matrixFor, type Caps, type TargetDef } from './matrix'
import { convertImage, type Background } from './images'
import { convertDocument } from './documents'
import { decodeAudio, encodeMp3, encodeWav } from './audio'
import { unpackToZip, assertNotEncrypted, applyExpansionLimits, type ArchiveStats } from './archives'
import { unzipFiles, zipFiles, blobToU8 } from '../../shared/zip'
import { detectBuffer } from './detect'
import type { QualityLevel } from './matrix'

export interface EngineOutput {
  files: { name: string; blob: Blob }[]
  outFormat: string
  targetReached: boolean
  trials: number
  info?: string
}

export interface EngineOptions {
  quality: QualityLevel
  sizeTargetBytes?: number
  background?: Background
  bitrate?: number
  dpi?: 150 | 300
}

export async function runConversion(file: File, det: Detection, target: TargetDef, opts: EngineOptions, caps: Caps): Promise<EngineOutput> {
  switch (det.kind) {
    case 'image': {
      const r = await convertImage(file, det, target, { quality: opts.quality, sizeTargetBytes: opts.sizeTargetBytes, background: opts.background })
      return { files: [{ name: '', blob: r.blob }], outFormat: r.outFormat, targetReached: r.targetReached, trials: r.trials }
    }
    case 'audio': {
      const { buffer, info } = await decodeAudio(file)
      if (target.id === 'wav') {
        return { files: [{ name: '', blob: encodeWav(buffer) }], outFormat: 'wav', targetReached: true, trials: 1, info: `${info.duration.toFixed(1)} s · ${info.sampleRate} Hz · ${info.channels} canal(aux)` }
      }
      if (target.id === 'mp3') {
        const kbps = opts.bitrate ?? (opts.quality === 'strong' ? 96 : opts.quality === 'light' ? 192 : 128)
        const blob = await encodeMp3(buffer, kbps, caps)
        return { files: [{ name: '', blob }], outFormat: 'mp3', targetReached: true, trials: 1, info: `${info.duration.toFixed(1)} s · MP3 ${kbps} kb/s` }
      }
      throw new Error(`Sortie audio ${target.id} non disponible sur cet appareil (encodeur manquant)`)
    }
    case 'document': {
      const r = await convertDocument(det.format as 'txt' | 'md' | 'html' | 'csv' | 'json' | 'pdf', target.id, file, opts.dpi)
      if ('blob' in r) return { files: [{ name: '', blob: r.blob }], outFormat: r.outFormat, targetReached: true, trials: 1 }
      return { files: r.files, outFormat: r.outFormat, targetReached: true, trials: 1 }
    }
    case 'archive': {
      if (target.id === 'zip-contents') {
        const r = await convertZipContents(file, opts, caps)
        return { files: [{ name: '', blob: r.blob }], outFormat: 'zip', targetReached: true, trials: 1, info: r.info }
      }
      const r = await unpackToZip(file, det.format ?? 'zip')
      return {
        files: [{ name: '', blob: r.blob }],
        outFormat: 'zip',
        targetReached: true,
        trials: 1,
        info: `${r.stats.entries} entrée(s) · compressé ${r.stats.compressedBytes} o · décompressé ${r.stats.uncompressedBytes} o`
      }
    }
    default:
      throw new Error('Type de fichier non convertible')
  }
}

export interface ZipContentsResult {
  blob: Blob
  info: string
}

export async function convertZipContents(file: File, opts: EngineOptions, caps: Caps): Promise<ZipContentsResult> {
  const raw = await blobToU8(file)
  await assertNotEncrypted(raw)
  const entries = await unzipFiles(new Blob([raw as unknown as BlobPart]))
  applyExpansionLimits(entries)
  const converted: { name: string; data: Uint8Array }[] = []
  const excluded: string[] = []
  const failed: string[] = []
  for (const e of entries) {
    const name = e.name
    const base = name.split('/').pop() ?? name
    const entryDet = detectBuffer(base, '', e.data.length > 65536 ? e.data.subarray(0, 65536) : e.data)
    if (entryDet.kind === 'unknown' || entryDet.kind === 'refused' || entryDet.status === 'corrupt') {
      excluded.push(name)
      continue
    }
    const m = matrixForEntry(entryDet, caps)
    const target = m.targets[0]
    if (!target) {
      excluded.push(name)
      continue
    }
    try {
      const sub = new File([e.data as unknown as BlobPart], base)
      const r = await runConversion(sub, entryDet, target, opts, caps)
      const ext = r.outFormat === 'jpeg' ? 'jpg' : r.outFormat
      const newBase = base.replace(/\.[a-z0-9]{1,10}$/i, '') + '.' + ext
      const newName = name.slice(0, name.length - base.length) + newBase
      const out = r.files[0]
      converted.push({ name: newName, data: await blobToU8(out.blob) })
    } catch {
      failed.push(name)
    }
  }
  const blob = await zipFiles(converted)
  const info = `${converted.length} converti(s)${excluded.length ? ` · ${excluded.length} exclu(s)` : ''}${failed.length ? ` · ${failed.length} échec(s)` : ''}`
  return { blob, info }
}

function matrixForEntry(det: Detection, caps: Caps) {
  return matrixFor(det, caps)
}
