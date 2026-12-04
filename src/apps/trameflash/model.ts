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

export type FilterName = 'aucun' | 'nb' | 'sepia' | 'vintage' | 'froid' | 'chaud'

export interface ClipFx {
  brightness: number // 0..2, 1 = neutre
  contrast: number // 0..2
  saturation: number // 0..2
  temperature: number // -1..1 (froid..chaud)
  filter: FilterName
  filterIntensity: number // 0..1
}

export const defaultFx = (): ClipFx => ({ brightness: 1, contrast: 1, saturation: 1, temperature: 0, filter: 'aucun', filterIntensity: 0.7 })

export type TransitionType = 'cut' | 'crossfade' | 'fadeblack'

export interface Transition {
  type: TransitionType // transition en SORTIE du clip
  dur: number // s
}

export interface Clip {
  id: string
  mediaId: string
  start: number // position sur la timeline (s)
  in: number // offset dans la source (s)
  dur: number // durée affichée (s)
  fx?: ClipFx
  transitionOut?: Transition
  crop?: { x: number; y: number; w: number; h: number } | null // zoom sur une zone (0..1 relatif)
  blurRegion?: { x: number; y: number; w: number; h: number; px: number } | null // flou local (V2d)
  speed?: number // V3b : 0.5 | 1 | 2 — le contenu avance plus vite, la durée du clip inchangée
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
  role?: 'music' | 'voice' // V2e : la voix déclenche le ducking de la musique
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

export interface Subtitle {
  id: string
  start: number
  dur: number
  text: string
}

export interface Project {
  id: string
  name: string
  format: ProjectFormat
  clips: Clip[]
  audio: AudioItem[]
  titles: TitleItem[]
  subtitles: Subtitle[]
  parentId?: string | null // V2c : variante (ex. version courte 9:16) d'un montage parent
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
  subtitles: [],
  createdAt: Date.now(),
  updatedAt: Date.now()
})

export const totalDuration = (p: Project): number =>
  Math.max(0, ...p.clips.map((c) => c.start + c.dur), ...p.audio.map((a) => a.start + a.dur), ...p.titles.map((t) => t.start + t.dur), ...p.subtitles.map((t) => t.start + t.dur))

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
    subtitles: p.subtitles.map((t) => ({ ...t, start: shift(t.start) })),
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

/** Chaîne de filtre canvas à partir des réglages d'un clip. */
export const fxToCssFilter = (fx?: ClipFx): string => {
  if (!fx) return 'none'
  const parts: string[] = []
  if (fx.brightness !== 1) parts.push(`brightness(${fx.brightness})`)
  if (fx.contrast !== 1) parts.push(`contrast(${fx.contrast})`)
  if (fx.saturation !== 1) parts.push(`saturate(${fx.saturation})`)
  if (fx.temperature !== 0) parts.push(`sepia(${Math.min(1, Math.abs(fx.temperature) * 0.6)}) hue-rotate(${fx.temperature > 0 ? 0 : -30}deg)`)
  const k = Math.max(0, Math.min(1, fx.filterIntensity))
  const named: Record<FilterName, string> = {
    aucun: '',
    nb: `grayscale(${k})`,
    sepia: `sepia(${0.55 * k})`,
    vintage: `sepia(${0.3 * k}) contrast(${1 + 0.05 * k}) brightness(${1 + 0.02 * k})`,
    froid: `hue-rotate(${-12 * k}deg) saturate(${1 + 0.1 * k}) brightness(${1 + 0.03 * k})`,
    chaud: `sepia(${0.25 * k}) saturate(${1 + 0.15 * k}) hue-rotate(${-8 * k}deg)`
  }
  const f = named[fx.filter] ?? ''
  if (f && fx.filter !== 'aucun') parts.push(f)
  return parts.length ? parts.join(' ') : 'none'
}

/** Durée max de transition en sortie d'un clip (limitée par le média suivant et le média source). */
export const maxTransitionOut = (p: Project, clip: Clip, mediaDur: number | null): number => {
  const next = p.clips.filter((c) => c.start >= clip.start + clip.dur).sort((a, b) => a.start - b.start)[0]
  const nextOverlap = next ? Math.min(clip.dur, next.dur) : clip.dur
  const srcLimit = mediaDur != null ? Math.max(0, mediaDur - clip.in - clip.dur) : clip.dur
  return Math.max(0, Math.min(nextOverlap, srcLimit, 3))
}

export const addSubtitle = (p: Project, at: number): Project => {
  const sub: Subtitle = { id: uid(), start: at, dur: 2, text: 'Sous-titre' }
  return { ...p, subtitles: [...p.subtitles, sub], updatedAt: Date.now() }
}

const srtTime = (s: number): string => {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  const ms = Math.round((s - Math.floor(s)) * 1000)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms).padStart(3, '0')}`
}

export const exportSrt = (p: Project): string => {
  const subs = [...p.subtitles].sort((a, b) => a.start - b.start)
  return subs.map((s, i) => `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.start + s.dur)}\n${s.text.replace(/\n/g, ' ')}\n`).join('\n')
}

/** Parse .srt (tolérant : virgule ou point, retours à la ligne multiples). */
export function parseSrt(text: string): Subtitle[] {
  const norm = text.replace(/\r/g, '')
  const blocks = norm.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
  const subs: Subtitle[] = []
  for (const b of blocks) {
    const lines = b.split('\n')
    const timeLine = lines.find((l) => l.includes('-->'))
    if (!timeLine) continue
    const [a, z] = timeLine.split('-->').map((x) => x.trim())
    const toSec = (t: string): number => {
      const m = t.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/)
      if (!m) return 0
      return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / (m[4].length === 3 ? 1000 : 100)
    }
    const start = toSec(a)
    const end = toSec(z)
    const text2 = lines.slice(lines.indexOf(timeLine) + 1).join('\n').trim()
    if (end > start && text2) subs.push({ id: uid(), start, dur: end - start, text: text2 })
  }
  return subs.sort((a, b) => a.start - b.start)
}

/** Crée une variante (version courte) : mêmes médias (pas de duplication), timeline/cadrage indépendants. */
export function createVariant(parent: Project, name: string, format: ProjectFormat): Project {
  return {
    ...parent,
    id: uid(),
    name,
    format,
    parentId: parent.id,
    clips: parent.clips.map((c) => ({ ...c, id: uid() })),
    audio: parent.audio.map((a) => ({ ...a, id: uid() })),
    titles: parent.titles.map((t) => ({ ...t, id: uid() })),
    subtitles: parent.subtitles.map((t) => ({ ...t, id: uid() })),
    createdAt: Date.now(),
    updatedAt: Date.now()
  }
}

/** Plages de ducking : pendant chaque item « voice », la musique baisse. */
export function duckRanges(p: Project, depth = 0.75): { start: number; end: number; depth: number }[] {
  const voices = p.audio.filter((a) => a.role === 'voice')
  return voices.map((v) => ({ start: v.start, end: v.start + v.dur, depth }))
}

/** Volume effectif d'une piste musique à l'instant t (ducking inclus). */
export const musicGainAt = (p: Project, item: AudioItem, t: number, depth = 0.75): number => {
  if (item.role !== 'music') return item.volume
  const duck = duckRanges(p, depth).some((r) => t >= r.start && t < r.end)
  return duck ? item.volume * (1 - depth) : item.volume
}

/** Style de titre réutilisable (V3b), stocké en kv. */
export interface TitleStyle {
  id: string
  name: string
  size: number
  color: string
  bg: string | null
  x: number
  y: number
}

export const SPEEDS = [0.5, 1, 2] as const

/** Position dans la source pour un clip à l'instant local (vitesse incluse). */
export const sourcePos = (c: Clip, local: number): number => c.in + local * (c.speed ?? 1)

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
    subtitles: arr(p.subtitles),
    createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
    updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now()
  }
}
