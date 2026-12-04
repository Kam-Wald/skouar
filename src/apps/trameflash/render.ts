// Moteur de rendu/export Trameflash V0 — 100 % local : canvas 2D + WebAudio + MediaRecorder.
import { FORMAT_SIZE, clipAt, fxToCssFilter, musicGainAt, sourcePos, totalDuration, type Clip, type MediaMeta, type Project } from './model'

export interface ExportCaps {
  webmVp9: boolean
  webmVp8: boolean
  mp4: boolean
  mime: string | null // meilleur choix disponible
  label: string
}

export function exportCaps(): ExportCaps {
  const tryMime = (m: string): boolean => {
    try { return typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m) } catch { return false }
  }
  const webmVp9 = tryMime('video/webm;codecs=vp9,opus')
  const webmVp8 = tryMime('video/webm;codecs=vp8,opus')
  const mp4 = tryMime('video/mp4;codecs=h264,aac') || tryMime('video/mp4')
  const mime = mp4 ? (tryMime('video/mp4;codecs=h264,aac') ? 'video/mp4;codecs=h264,aac' : 'video/mp4') : webmVp9 ? 'video/webm;codecs=vp9,opus' : webmVp8 ? 'video/webm;codecs=vp8,opus' : null
  return { webmVp9, webmVp8, mp4, mime, label: mp4 ? 'MP4 (H.264)' : webmVp9 || webmVp8 ? 'WebM (VP9/VP8)' : 'Aucun encodeur MediaRecorder disponible' }
}

export interface RenderSource {
  meta: MediaMeta
  url: string // blob URL
}

export interface RenderProgress {
  t: number
  total: number
  phase: 'préparation' | 'rendu' | 'finalisation'
}

const loadVideo = (url: string): Promise<HTMLVideoElement> => new Promise((resolve, reject) => {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  v.onloadeddata = () => resolve(v)
  v.onerror = () => reject(new Error('vidéo illisible'))
  v.src = url
})

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('image illisible'))
  img.src = url
})

const seekVideo = (v: HTMLVideoElement, t: number): Promise<void> => new Promise((resolve) => {
  if (Math.abs(v.currentTime - t) < 0.05) return resolve()
  const on = () => { v.removeEventListener('seeked', on); resolve() }
  v.addEventListener('seeked', on)
  v.currentTime = t
  setTimeout(resolve, 1200) // borne de sécurité
})

/**
 * Rend le projet en blob vidéo (MediaRecorder sur canvas.captureStream + piste audio mixée).
 * Annulable via signal. V0 : piste vidéo principale + titres incrustés + pistes audio mixées.
 */
export async function renderProject(
  project: Project,
  sources: Map<string, RenderSource>,
  opts: { mime: string; fps?: number; onProgress?: (p: RenderProgress) => void; signal?: AbortSignal }
): Promise<Blob> {
  const { width, height } = FORMAT_SIZE[project.format]
  const fps = opts.fps ?? 30
  const total = Math.max(0.1, totalDuration(project))
  opts.onProgress?.({ t: 0, total, phase: 'préparation' })

  // Préparer les sources
  const videos = new Map<string, HTMLVideoElement>()
  const images = new Map<string, HTMLImageElement>()
  const audioCtx = new AudioContext()
  const mixDest = audioCtx.createMediaStreamDestination()
  const buffers = new Map<string, AudioBuffer>()
  for (const clip of project.clips) {
    const src = sources.get(clip.mediaId)
    if (!src) continue
    if (src.meta.kind === 'video' && !videos.has(clip.mediaId)) videos.set(clip.mediaId, await loadVideo(src.url))
    if (src.meta.kind === 'image' && !images.has(clip.mediaId)) images.set(clip.mediaId, await loadImage(src.url))
  }
  for (const a of project.audio) {
    const src = sources.get(a.mediaId)
    if (!src || buffers.has(a.mediaId)) continue
    const buf = await (await fetch(src.url)).arrayBuffer()
    buffers.set(a.mediaId, await audioCtx.decodeAudioData(buf))
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, width, height)

  // Audio : vidéo courante + pistes audio programmées
  const audioNodes: { stop: () => void }[] = []
  for (const a of project.audio) {
    const buf = buffers.get(a.mediaId)
    if (!buf) continue
    const srcNode = audioCtx.createBufferSource()
    srcNode.buffer = buf
    const gain = audioCtx.createGain()
    // ducking V2e : la musique baisse pendant les prises « voice » (automation sur la durée du rendu)
    if (a.role === 'music') {
      gain.gain.setValueAtTime(a.volume, 0)
      for (const v of project.audio.filter((x) => x.role === 'voice')) {
        gain.gain.setValueAtTime(a.volume * 0.25, Math.max(0, v.start))
        gain.gain.setValueAtTime(a.volume, Math.max(0, v.start + v.dur))
      }
      gain.gain.setValueAtTime(a.volume, total)
    } else {
      gain.gain.value = a.volume
    }
    srcNode.connect(gain).connect(mixDest)
    srcNode.connect(gain).connect(audioCtx.destination)
    srcNode.start(0, a.in, a.dur)
    audioNodes.push({ stop: () => { try { srcNode.stop() } catch {} } })
  }

  const stream = canvas.captureStream(fps)
  const audioTrack = mixDest.stream.getAudioTracks()[0]
  if (audioTrack) stream.addTrack(audioTrack)
  const rec = new MediaRecorder(stream, { mimeType: opts.mime, videoBitsPerSecond: 6_000_000 })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }

  const done = new Promise<Blob>((resolve, reject) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: opts.mime.split(';')[0] }))
    rec.onerror = () => reject(new Error('Échec de l’encodage'))
  })

  rec.start(250)
  const step = 1 / fps
  const startAt = performance.now()
  for (let t = 0; t < total; t += step) {
    if (opts.signal?.aborted) { rec.stop(); audioNodes.forEach((n) => n.stop()); await audioCtx.close().catch(() => {}); throw new DOMException('Export annulé', 'AbortError') }
    const c = clipAt(project, t)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    const drawClipFrame = async (clip: Clip, local: number): Promise<void> => {
      const src = sources.get(clip.mediaId)
      ctx.filter = fxToCssFilter(clip.fx)
      if (src?.meta.kind === 'video') {
        const v = videos.get(clip.mediaId)
        if (v) { await seekVideo(v, Math.min(sourcePos(clip, local), (src.meta.duration ?? sourcePos(clip, local) + 1) - 0.05)); drawCover(ctx, v, width, height, clip.crop) }
      } else if (src?.meta.kind === 'image') {
        const img = images.get(clip.mediaId)
        if (img) drawCover(ctx, img, width, height, clip.crop)
      }
      ctx.filter = 'none'
      if (clip.blurRegion) blurRegion(ctx, clip.blurRegion, width, height)
    }
    if (c) {
      const end = c.start + c.dur
      const tr = c.transitionOut
      const inTr = tr && tr.type !== 'cut' && tr.dur > 0 && t >= end - tr.dur
      if (inTr) {
        const k = (t - (end - tr.dur)) / tr.dur // 0..1
        const next = project.clips.filter((x) => x.start >= end - 1e-6).sort((a, b) => a.start - b.start)[0]
        await drawClipFrame(c, c.local)
        if (tr.type === 'crossfade' && next) {
          const nLocal = Math.max(0, t - next.start)
          ctx.globalAlpha = Math.min(1, k)
          await drawClipFrame(next, nLocal)
          ctx.globalAlpha = 1
        } else if (tr.type === 'fadeblack') {
          ctx.fillStyle = `rgba(0,0,0,${Math.min(1, k)})`
          ctx.fillRect(0, 0, width, height)
        }
      } else {
        await drawClipFrame(c, c.local)
      }
    }
    // Sous-titres incrustés (V2a)
    for (const sub of project.subtitles) {
      if (t < sub.start || t >= sub.start + sub.dur) continue
      const fs = (44 / 1080) * height
      ctx.font = `600 ${fs}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const lines = sub.text.split('\n')
      const y0 = height * 0.9 - (lines.length - 1) * fs * 0.7
      for (const [i, line] of lines.entries()) {
        const w = ctx.measureText(line).width + fs * 0.7
        ctx.fillStyle = 'rgba(0,0,0,0.65)'
        ctx.fillRect(width / 2 - w / 2, y0 + i * fs * 1.3 - fs * 0.75, w, fs * 1.5)
        ctx.fillStyle = '#fff'
        ctx.fillText(line, width / 2, y0 + i * fs * 1.3)
      }
    }
    // Titres incrustés
    for (const ti of project.titles) {
      if (t < ti.start || t >= ti.start + ti.dur) continue
      const fs = (ti.size / 1080) * height
      ctx.font = `700 ${fs}px system-ui, sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const x = ti.x * width
      const y = ti.y * height
      if (ti.bg) { const w = ctx.measureText(ti.text).width + fs * 0.6; ctx.fillStyle = ti.bg; ctx.fillRect(x - w / 2, y - fs * 0.8, w, fs * 1.6) }
      ctx.fillStyle = ti.color
      ctx.fillText(ti.text, x, y)
    }
    opts.onProgress?.({ t, total, phase: 'rendu' })
    // laisse le navigateur peindre / cadencer
    const elapsed = (performance.now() - startAt) / 1000
    const wait = t - elapsed
    if (wait > 0) await new Promise((r) => setTimeout(r, wait * 1000))
  }
  opts.onProgress?.({ t: total, total, phase: 'finalisation' })
  rec.stop()
  audioNodes.forEach((n) => n.stop())
  const blob = await done
  await audioCtx.close().catch(() => {})
  return blob
}

function drawCover(ctx: CanvasRenderingContext2D, el: HTMLVideoElement | HTMLImageElement, w: number, h: number, crop?: { x: number; y: number; w: number; h: number } | null): void {
  const iw = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth
  const ih = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight
  if (!iw || !ih) return
  if (crop && crop.w > 0.01 && crop.h > 0.01) {
    // zoom sur la zone : on dessine le sous-rectangle en plein cadre
    const sx = crop.x * iw
    const sy = crop.y * ih
    const sw = crop.w * iw
    const sh = crop.h * ih
    ctx.drawImage(el, sx, sy, sw, sh, 0, 0, w, h)
    return
  }
  const s = Math.max(w / iw, h / ih)
  const dw = iw * s
  const dh = ih * s
  ctx.drawImage(el, (w - dw) / 2, (h - dh) / 2, dw, dh)
}

/** Flou local approché : la zone est pixellisée (downscale/upscale) puis adoucie. */
function blurRegion(ctx: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number; px: number }, w: number, h: number): void {
  const dx = r.x * w
  const dy = r.y * h
  const dw = r.w * w
  const dh = r.h * h
  if (dw < 4 || dh < 4) return
  const off = document.createElement('canvas')
  off.width = Math.max(2, Math.round(dw / r.px))
  off.height = Math.max(2, Math.round(dh / r.px))
  const octx = off.getContext('2d')!
  octx.drawImage(ctx.canvas, dx, dy, dw, dh, 0, 0, off.width, off.height)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(off, 0, 0, off.width, off.height, dx, dy, dw, dh)
  ctx.restore()
}
