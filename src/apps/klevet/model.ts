import { MAX_PCM_BYTES } from '../tassou/audio'

export interface Marker {
  id: string
  label: string
  /** temps dans le montage (secondes) */
  t: number
  /** temps dans la source d'origine, conservé quand le contenu est déplacé */
  sourceT?: number
}

export interface Segment {
  id: string
  sourceId: string
  /** début dans la source (secondes) */
  start: number
  /** durée du segment (secondes) */
  duration: number
}

export interface ProjectMeta {
  id: string
  name: string
  sourceId: string
  duration: number
  sampleRate: number
  channels: number
  segments: Segment[]
  createdAt: number
  updatedAt: number
}

export type SaveState = 'saving' | 'saved' | 'error'

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const ss = s.toFixed(1).padStart(4, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.round(sec % 60)
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`
  return `${s} s`
}

export function wholeSegment(sourceId: string, id: string, duration: number): Segment {
  return { id, sourceId, start: 0, duration }
}

/** Budget d'enregistrement : on reste sous le plafond de PCM décodé partagé avec Tassou. */
export const RECORD_BUDGET_BYTES = MAX_PCM_BYTES

export function recordBudgetSeconds(sampleRate: number, channels: number): number {
  if (!sampleRate || !channels) return 0
  return RECORD_BUDGET_BYTES / (sampleRate * channels * 2)
}

export function recordBudgetReached(frames: number, channels: number): boolean {
  return frames * channels * 2 >= RECORD_BUDGET_BYTES
}

export function recordBudgetWarning(frames: number, channels: number): boolean {
  return frames * channels * 2 >= RECORD_BUDGET_BYTES * 0.8
}

export function parseTimeInput(v: string): number | null {
  const m = v.trim().match(/^(?:(\d+):)?(\d{1,2}):([0-5]?\d(?:[.,]\d{1,3})?)$|^(\d+(?:[.,]\d{1,3})?)$/)
  if (!m) return null
  if (m[4] !== undefined) return parseFloat(m[4].replace(',', '.'))
  const h = m[1] ? parseInt(m[1], 10) : 0
  const mi = parseInt(m[2], 10)
  const s = parseFloat(m[3].replace(',', '.'))
  return h * 3600 + mi * 60 + s
}
