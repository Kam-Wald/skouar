// Modèle pur de montage Trameflash (V0) : clips vidéo/image, piste audio, titres.
import { uid } from '../../shared/db'

export type MediaKind = 'video' | 'audio' | 'image'
export type ProjectFormat = '16:9' | '9:16' | '1:1'

export const FORMAT_SIZE: Record<ProjectFormat, { width: number; height: number; label: string }> = {
  '16:9': { width: 1280, height: 720, label: '16:9 — 1280×720' },
  '9:16': { width: 720, height: 1280, label: '9:16 — 720×1280 (vertical)' },
  '1:1': { width: 1080, height: 1080, label: '1:1 — 1080×1080' }
}

export interface MediaMeta {
  id: string
  name: string
  kind: MediaKind
  mime: string
  size: number
  duration: number | null // secondes (vidéo/audio), null pour image
  width: number | null
  height: number | null
}

export interface Clip {
  id: string
  mediaId: string
  start: number // position sur la timeline (s)
  in: number // offset dans la source (s)
  dur: number // durée affichée (s)
}

export interface AudioItem {
  id: string
  mediaId: string
  start: number // position timeline (s)
  in: number // offset source (s)
  dur: number
  volume: number // 0..1
  fadeIn: number // s
  fadeOut: number // s
}

export interface TitleItem {
  id: string
  text: string
  start: number
  dur: number
  x: number // 0..1 relatif
  y: number
  size: number // px à 1080p de référence
  color: string
  bg: string | null
}

export interface Project {
  id: string
  name: string
  format: ProjectFormat
  clips: Clip[]
  audio: AudioItem[]
  titles: TitleItem[]
  createdAt: number
  updatedAt: number
}

export const newProject = (name: string, format: ProjectFormat = '16:9'): Project => ({
  id: uid(),
  name,
  format,
  clips: [],
  audio: [],
  titles: [],
  createdAt: Date.now(),
  updatedAt: Date.now()
})

export const totalDuration = (p: Project): number =>
  Math.max(0, ...p.clips.map((c) => c.start + c.dur), ...p.audio.map((a) => a.start + a.dur), ...p.titles.map((t) => t.start + t.dur))

/** Clip visible à l'instant t sur la piste vidéo principale. */
export const clipAt = (p: Project, t: number): (Clip & { local: number }) | null => {
  const c = p.clips.filter((x) => t >= x.start && t < x.start + x.dur).sort((a, b) => b.start - a.start)[0]
  return c ? { ...c, local: t - c.start } : null
}

export const addClip = (p: Project, media: MediaMeta, dur?: number): Project => {
  const d = dur ?? (media.duration ?? 5)
  const clip: Clip = { id: uid(), mediaId: media.id, start: totalDuration(p), in: 0, dur: d }
  return { ...p, clips: [...p.clips, clip], updatedAt: Date.now() }
}

export const addAudio = (p: Project, media: MediaMeta): Project => {
  const item: AudioItem = { id: uid(), mediaId: media.id, start: 0, in: 0, dur: media.duration ?? 10, volume: 0.8, fadeIn: 0, fadeOut: 0 }
  return { ...p, audio: [...p.audio, item], updatedAt: Date.now() }
}

export const addTitle = (p: Project): Project => {
  const t: TitleItem = { id: uid(), text: 'Titre', start: 0, dur: 3, x: 0.5, y: 0.85, size: 64, color: '#ffffff', bg: 'rgba(0,0,0,0.45)' }
  return { ...p, titles: [...p.titles, t], updatedAt: Date.now() }
}

/**
 * Supprime un clip. `ripple` = true : les clips suivants sont rapprochés (décalés de -dur),
 * les pistes audio/titres aussi (préserve la synchro relative). `ripple` = false : laisse le vide.
 */
export function removeClip(p: Project, id: string, ripple: boolean): Project {
  const clip = p.clips.find((c) => c.id === id)
  if (!clip) return p
  const rest = p.clips.filter((c) => c.id !== id)
  const clips = ripple ? rest.map((c) => c.start > clip.start ? { ...c, start: c.start - clip.dur } : c) : rest
  const shift = (start: number) => (ripple && start > clip.start + clip.dur ? start - clip.dur : start >= clip.start && start < clip.start + clip.dur ? clip.start : start)
  return {
    ...p,
    clips,
    audio: p.audio.map((a) => ({ ...a, start: shift(a.start) })),
    titles: p.titles.map((t) => ({ ...t, start: shift(t.start) })),
    updatedAt: Date.now()
  }
}

/** Coupe un clip à la position timeline `at` (si dans le clip). Retourne le projet + id du second morceau. */
export function splitClip(p: Project, id: string, at: number): { project: Project; secondId: string | null } {
  const clip = p.clips.find((c) => c.id === id)
  if (!clip || at <= clip.start || at >= clip.start + clip.dur) return { project: p, secondId: null }
  const first: Clip = { ...clip, dur: at - clip.start }
  const second: Clip = { ...clip, id: uid(), start: at, in: clip.in + (at - clip.start), dur: clip.start + clip.dur - at }
  return { project: { ...p, clips: [...p.clips.filter((c) => c.id !== id), first, second].sort((a, b) => a.start - b.start), updatedAt: Date.now() }, secondId: second.id }
}

/** Déplace un clip (avec accrochage au début/fin des autres et à 0). */
export function moveClip(p: Project, id: string, targetStart: number, snap = 0.25): Project {
  const clip = p.clips.find((c) => c.id === id)
  if (!clip) return p
  let s = Math.max(0, targetStart)
  const edges = [0, ...p.clips.filter((c) => c.id !== id).flatMap((c) => [c.start, c.start + c.dur])]
  for (const e of edges) if (Math.abs(s - e) <= snap) { s = e; break }
  return { ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, start: s } : c)).sort((a, b) => a.start - b.start), updatedAt: Date.now() }
}

/** Remplace le média d'un clip en gardant position/durée ; null si la source est trop courte. */
export function replaceClipMedia(p: Project, clipId: string, media: MediaMeta): Project | null {
  const clip = p.clips.find((c) => c.id === clipId)
  if (!clip) return p
  const avail = media.duration ?? Infinity
  if (clip.in + clip.dur > avail + 1e-6) return null
  return { ...p, clips: p.clips.map((c) => (c.id === clipId ? { ...c, mediaId: media.id, in: Math.min(c.in, Math.max(0, avail - c.dur)) } : c)), updatedAt: Date.now() }
}

export const validateProject = (raw: unknown): Project => {
  if (!raw || typeof raw !== 'object') throw new Error('Projet illisible')
  const p = raw as Partial<Project>
  if (typeof p.id !== 'string' || typeof p.name !== 'string') throw new Error('Projet invalide (id/name)')
  if (!['16:9', '9:16', '1:1'].includes(p.format ?? '')) throw new Error('Format inconnu')
  const arr = (v: unknown): never[] => (Array.isArray(v) ? v as never[] : [])
  return {
    id: p.id,
    name: p.name,
    format: p.format as ProjectFormat,
    clips: arr(p.clips),
    audio: arr(p.audio),
    titles: arr(p.titles),
    createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
    updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now()
  }
}
