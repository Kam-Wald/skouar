import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AudioPlayer } from './player'
import { buildWaveform, peaksFor, type Waveform } from './waveform'
import { clamp, fmtTime, type Marker, type SaveState } from './model'
import type { ProjectRow } from './store'

interface Selection {
  start: number
  end: number
}

interface EditorViewProps {
  project: ProjectRow
  buffer: AudioBuffer
  markers: Marker[]
  readOnly: boolean
  saveState: SaveState
  onRename: (name: string) => void
  onExportWav: () => void
  onClose: () => void
}

export default function EditorView({ project, buffer, markers, readOnly, saveState, onRename, onExportWav, onClose }: EditorViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<AudioPlayer | null>(null)
  const wave = useMemo<Waveform>(() => {
    const chans: Float32Array[] = []
    for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c))
    return buildWaveform(chans)
  }, [buffer])

  const [view, setView] = useState<{ start: number; end: number }>({ start: 0, end: Math.max(0.001, buffer.duration) })
  const [sel, setSel] = useState<Selection | null>(null)
  const [pos, setPos] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(false)
  const dragRef = useRef<{ x0: number; moved: boolean } | null>(null)
  const [size, setSize] = useState({ w: 600, h: 160 })

  const dur = buffer.duration
  const pxPerSec = size.w / Math.max(0.001, view.end - view.start)
  const tAtX = useCallback((x: number): number => view.start + x / pxPerSec, [view.start, pxPerSec])

  useEffect(() => {
    const p = new AudioPlayer()
    p.attach(buffer)
    p.onPosition((t) => setPos(t))
    p.onEndedFn(() => setPlaying(false))
    playerRef.current = p
    return () => p.detach()
  }, [buffer])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize({ w: Math.max(50, r.width), h: Math.max(80, r.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const draw = useCallback(() => {
    const cv = canvasRef.current
    if (!cv) return
    const dpr = window.devicePixelRatio || 1
    const w = size.w
    const h = size.h
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    const g = cv.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    const mid = h / 2
    const amp = h / 2 - 4
    const startF = view.start * buffer.sampleRate
    const endF = Math.min(wave.length, view.end * buffer.sampleRate)
    const peaks = peaksFor(wave, Math.floor(startF), Math.ceil(endF), Math.round(w))
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#4338ca'
    g.beginPath()
    for (let x = 0; x < peaks.length; x++) {
      const p = peaks[x]
      const y0 = mid - p.max * amp
      const y1 = mid - p.min * amp
      g.fillRect(x, y0, 1, Math.max(1, y1 - y0))
    }
    if (sel) {
      const x0 = (sel.start - view.start) * pxPerSec
      const x1 = (sel.end - view.start) * pxPerSec
      g.fillStyle = 'rgba(67, 56, 202, 0.18)'
      g.fillRect(clamp(x0, 0, w), 0, clamp(x1 - x0, 0, w), h)
      g.strokeStyle = 'rgba(67, 56, 202, 0.8)'
      g.beginPath()
      g.moveTo(clamp(x0, 0, w), 0)
      g.lineTo(clamp(x0, 0, w), h)
      g.moveTo(clamp(x1, 0, w), 0)
      g.lineTo(clamp(x1, 0, w), h)
      g.stroke()
    }
    for (const m of markers) {
      if (m.t < view.start || m.t > view.end) continue
      const x = (m.t - view.start) * pxPerSec
      g.strokeStyle = '#d97706'
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, h)
      g.stroke()
      g.fillStyle = '#d97706'
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 8, 5)
      g.lineTo(x, 10)
      g.closePath()
      g.fill()
      g.font = '11px sans-serif'
      g.fillText(m.label, Math.min(x + 4, w - 60), 20)
    }
    const px = (pos - view.start) * pxPerSec
    if (px >= 0 && px <= w) {
      g.strokeStyle = '#dc2626'
      g.beginPath()
      g.moveTo(px, 0)
      g.lineTo(px, h)
      g.stroke()
    }
  }, [size, view, wave, buffer.sampleRate, sel, markers, pos, pxPerSec])

  useEffect(() => {
    draw()
  }, [draw])

  const togglePlay = useCallback((): void => {
    const p = playerRef.current
    if (!p) return
    if (p.isPlaying()) {
      p.pause()
      setPlaying(false)
    } else {
      const range = loop && sel ? { start: sel.start, end: sel.end } : null
      p.play(range ? range.start : pos, range)
      setPlaying(true)
    }
  }, [loop, sel, pos])

  const playSelection = useCallback((): void => {
    const p = playerRef.current
    if (!p || !sel) return
    p.play(sel.start, loop ? { start: sel.start, end: sel.end } : { start: sel.start, end: sel.end })
    setPlaying(true)
  }, [sel, loop])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay])

  const zoom = useCallback((factor: number): void => {
    setView((v) => {
      const center = (v.start + v.end) / 2
      const span = clamp((v.end - v.start) * factor, Math.min(0.05, dur), dur)
      let start = center - span / 2
      if (start < 0) start = 0
      if (start + span > dur) start = Math.max(0, dur - span)
      return { start, end: start + span }
    })
  }, [dur])

  const fit = useCallback((): void => setView({ start: 0, end: Math.max(0.001, dur) }), [dur])

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (readOnly) return
    const rect = canvasRef.current!.getBoundingClientRect()
    dragRef.current = { x0: e.clientX - rect.left, moved: false }
    canvasRef.current!.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const d = dragRef.current
    if (!d) return
    const rect = canvasRef.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    if (!d.moved && Math.abs(x - d.x0) > 4) d.moved = true
    if (d.moved) {
      const a = tAtX(d.x0)
      const b = tAtX(x)
      setSel({ start: Math.min(a, b), end: Math.max(a, b) })
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const d = dragRef.current
    dragRef.current = null
    if (!d) return
    if (!d.moved) {
      const rect = canvasRef.current!.getBoundingClientRect()
      const t = clamp(tAtX(e.clientX - rect.left), 0, dur)
      setSel(null)
      playerRef.current?.seek(t)
      setPos(t)
    }
  }

  const saveLabel = saveState === 'saving' ? 'Enregistrement…' : saveState === 'error' ? 'Erreur d’enregistrement' : 'Enregistré'

  return (
    <section className="kl-editor" aria-label={` Montage ${project.name}`}>
      <header className="kl-ed-head">
        <button type="button" className="kl-mini" onClick={onClose}>
          ← Projets
        </button>
        <input
          className="kl-name"
          value={project.name}
          aria-label="Nom du projet"
          disabled={readOnly}
          onChange={(e) => onRename(e.target.value)}
        />
        <span className={`kl-save kl-save-${saveState}`} role="status">
          {saveLabel}
        </span>
      </header>
      <div className="kl-ed-meta">
        <span>Durée {fmtTime(dur)}</span>
        <span>{buffer.numberOfChannels} canal{buffer.numberOfChannels > 1 ? 'aux' : ''}</span>
        <span>{buffer.sampleRate} Hz</span>
        {markers.length > 0 && <span>{markers.length} marqueur{markers.length > 1 ? 's' : ''}</span>}
      </div>
      <div className="kl-wave-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="kl-wave"
          role="slider"
          aria-label="Forme d’onde — glisser pour sélectionner, cliquer pour déplacer la tête de lecture"
          aria-valuemin={0}
          aria-valuemax={Math.round(dur * 10)}
          aria-valuenow={Math.round(pos * 10)}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />
      </div>
      <div className="kl-transport">
        <button type="button" className="kl-btn primary" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Lecture'}>
          {playing ? '⏸ Pause' : '▶ Lecture'}
        </button>
        <span className="kl-time" aria-live="off">
          {fmtTime(pos)} / {fmtTime(dur)}
        </span>
        {sel && (
          <>
            <span className="kl-sel-info">
              Sélection {fmtTime(sel.start)} → {fmtTime(sel.end)} ({fmtTime(sel.end - sel.start)})
            </span>
            <button type="button" className="kl-btn" onClick={playSelection}>
              ▶ Sélection
            </button>
            <button type="button" className="kl-btn" onClick={() => setSel(null)}>
              ✕ Effacer
            </button>
          </>
        )}
        <label className="kl-loop">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} disabled={!sel} />
          Boucler la sélection
        </label>
        <span className="kl-spacer" />
        <button type="button" className="kl-btn" onClick={() => zoom(0.5)} aria-label="Zoom avant">
          ＋
        </button>
        <button type="button" className="kl-btn" onClick={() => zoom(2)} aria-label="Zoom arrière">
          －
        </button>
        <button type="button" className="kl-btn" onClick={fit}>
          Ajuster à la piste
        </button>
        <button type="button" className="kl-btn" onClick={onExportWav}>
          ⬇ WAV
        </button>
      </div>
      {readOnly && <p className="kl-readonly">Projet ouvert en lecture seule — un autre onglet l’édite déjà.</p>}
      <p className="kl-hint">Espace : lecture/pause · glisser sur la forme d’onde : sélectionner · clic : déplacer la tête de lecture.</p>
    </section>
  )
}
