import type { Caps } from './matrix'
import { loadMp3Encoder } from './mp3Encoder'

export interface AudioInfo {
  duration: number
  sampleRate: number
  channels: number
}

export const MAX_PCM_BYTES = 500 * 1024 * 1024

export async function decodeAudio(file: File): Promise<{ buffer: AudioBuffer; info: AudioInfo }> {
  const buf = await file.arrayBuffer()
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) throw new Error('Web Audio indisponible sur cet appareil')
  const ctx = new Ctx()
  let buffer: AudioBuffer
  try {
    buffer = await ctx.decodeAudioData(buf.slice(0))
  } catch {
    throw new Error('Audio illisible ou codec non décodable ici — fichier corrompu ou format non pris en charge sur cet appareil')
  } finally {
    void ctx.close().catch(() => {})
  }
  const pcmBytes = buffer.length * buffer.numberOfChannels * 2
  if (pcmBytes > MAX_PCM_BYTES) throw new Error('PCM décodé trop volumineux (plafond 500 Mo)')
  return {
    buffer,
    info: { duration: buffer.duration, sampleRate: buffer.sampleRate, channels: buffer.numberOfChannels }
  }
}

export function encodeWav(buffer: AudioBuffer, targetRate?: number): Blob {
  const rate = targetRate ?? buffer.sampleRate
  const channels = buffer.numberOfChannels
  let frames = buffer.length
  let data: Float32Array[] = []
  if (targetRate && targetRate !== buffer.sampleRate) {
    const ratio = buffer.sampleRate / targetRate
    frames = Math.floor(buffer.length / ratio)
    for (let c = 0; c < channels; c++) {
      const src = buffer.getChannelData(c)
      const out = new Float32Array(frames)
      for (let i = 0; i < frames; i++) out[i] = src[Math.floor(i * ratio)]
      data.push(out)
    }
  } else {
    for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c))
  }
  const bytes = frames * channels * 2
  const out = new Uint8Array(44 + bytes)
  const dv = new DataView(out.buffer)
  const w = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i)
  }
  w(0, 'RIFF')
  dv.setUint32(4, 36 + bytes, true)
  w(8, 'WAVE')
  w(12, 'fmt ')
  dv.setUint32(16, 16, true)
  dv.setUint16(20, 1, true)
  dv.setUint16(22, channels, true)
  dv.setUint32(24, rate, true)
  dv.setUint32(28, rate * channels * 2, true)
  dv.setUint16(32, channels * 2, true)
  dv.setUint16(34, 16, true)
  w(36, 'data')
  dv.setUint32(40, bytes, true)
  let o = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]))
      dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      o += 2
    }
  }
  return new Blob([out], { type: 'audio/wav' })
}

export async function encodeMp3(buffer: AudioBuffer, kbps: number, caps: Caps): Promise<Blob> {
  if (!caps.mp3Encode) throw new Error('Encodeur MP3 indisponible sur cet appareil')
  const Mp3Encoder = await loadMp3Encoder()
  const enc = new Mp3Encoder(buffer.numberOfChannels, buffer.sampleRate, kbps)
  const ch = buffer.numberOfChannels
  const block = 1152
  const parts: Uint8Array[] = []
  const left = new Int16Array(block)
  const right = ch > 1 ? new Int16Array(block) : null
  for (let i = 0; i < buffer.length; i += block) {
    const n = Math.min(block, buffer.length - i)
    const l = buffer.getChannelData(0)
    for (let j = 0; j < n; j++) left[j] = Math.max(-1, Math.min(1, l[i + j])) * 0x7fff
    if (ch > 1 && right) {
      const r = buffer.getChannelData(1)
      for (let j = 0; j < n; j++) right[j] = Math.max(-1, Math.min(1, r[i + j])) * 0x7fff
    }
    const chunk = right ? enc.encodeBuffer(left.subarray(0, n), right.subarray(0, n)) : enc.encodeBuffer(left.subarray(0, n))
    if (chunk.length) parts.push(chunk)
  }
  const end = enc.flush()
  if (end.length) parts.push(end)
  return new Blob(parts as BlobPart[], { type: 'audio/mpeg' })
}
