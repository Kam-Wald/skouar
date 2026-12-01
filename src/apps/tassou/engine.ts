import type { Detection } from './detect'
import type { Caps, TargetDef } from './matrix'
import { convertImage, type Background } from './images'
import { convertDocument } from './documents'
import { decodeAudio, encodeMp3, encodeWav } from './audio'
import { unpackToZip } from './archives'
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
