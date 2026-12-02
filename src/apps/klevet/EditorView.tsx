import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AudioPlayer } from './player'
import { buildWaveform, peaksFor, type Waveform } from './waveform'
import { clamp, fmtTime, parseTimeInput, type Marker, type SaveState } from './model'
import {
  addMarker,
  deleteRange,
  duplicateSegment,
  insertSourceAt,
  keepRange,
  montageDuration,
  moveSegmentTo,
  normalizeSel,
  removeMarker,
  renderMontage,
  segmentIndexAt,
  setSegmentFx,
  splitAt,
  updateMarker,
  type EditSegment,
  type EditState,
  type Selection
} from './edit'
import { pcmToBuffer } from './audioBuffer'
import { matchGainDb } from './silences'
import SilencePanel from './SilencePanel'
import SeparatePanel from './SeparatePanel'
import { decodeAudio } from '../tassou/audio'
import { notify } from '../../shared/notify'
import { onCmd } from '../../shared/cmdbar'
import { saveSource, type ProjectRow, type SourceRow } from './store'
import { uid } from '../../shared/db'
import ExportDialog from './ExportDialog'
import { buildProjectPackage } from './package'

interface EditorViewProps {
  project: ProjectRow
  sources: Map<string, Float32Array[]>
  sourceRows: SourceRow[]
  markers: Marker[]
  readOnly: boolean
  saveState: SaveState
  mp3Ok: boolean
  onRename: (name: string) => void
  onEdit: (segments: EditSegment[], markers: Marker[]) => void
  onClose: () => void
}

export default function EditorView({ project, sources, sourceRows, markers, readOnly, saveState, mp3Ok, onRename, onEdit, onClose }: EditorViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<AudioPlayer | null>(null)
  const takeRef = useRef<HTMLInputElement>(null)

  const [edit, setEdit] = useState<EditState>({ segments: project.segments as EditSegment[], markers })
  const [srcs, setSrcs] = useState<Map<string, Float32Array[]>>(sources)
  const [past, setPast] = useState<EditState[]>([])
  const [future, setFuture] = useState<EditState[]>([])
  const [sel, setSel] = useState<Selection | null>(null)
  const [selStartInput, setSelStartInput] = useState('')
  const [selEndInput, setSelEndInput] = useState('')
  const [pos, setPos] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(false)
  const [view, setView] = useState<{ start: number; end: number }>({ start: 0, end: 1 })
  const [size, setSize] = useState({ w: 600, h: 160 })
  const [exportOpen, setExportOpen] = useState(false)
  const [markerLabel, setMarkerLabel] = useState('')
  const [moveTarget, setMoveTarget] = useState('')
  const [preview, setPreview] = useState<{ channels: Float32Array[]; label: string } | null>(null)
  const [ab, setAb] = useState<'orig' | 'proc'>('orig')
  const dragRef = useRef<{ x0: number; moved: boolean; edge: 'start' | 'end' | 'move' | null } | null>(null)

  const dur = montageDuration(edit.segments)
  const display = useMemo(() => renderMontage(edit, (id) => srcs.get(id), project.sampleRate), [edit, srcs, project.sampleRate])
  const activeChannels = ab === 'proc' && preview ? preview.channels : display.channels
  const buffer = useMemo(() => pcmToBuffer(activeChannels, project.sampleRate), [activeChannels, project.sampleRate])
  const wave = useMemo<Waveform>(() => buildWaveform(activeChannels), [activeChannels])

  useEffect(() => {
    const p = playerRef.current
    if (!p) return
    if (ab === 'proc' && preview) p.setMonitorGain(Math.pow(10, matchGainDb(display.channels, preview.channels) / 20))
    else p.setMonitorGain(1)
  }, [ab, preview, display])

  useEffect(() => {
    setView({ start: 0, end: Math.max(0.001, dur) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  useEffect(() => {
    const p = new AudioPlayer()
    p.attach(buffer)
    p.onPosition((t) => setPos(Math.min(t, montageDuration(edit.segments))))
    p.onEndedFn(() => setPlaying(false))
    playerRef.current = p
    return () => p.detach()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buffer])

  const pxPerSec = size.w / Math.max(0.001, view.end - view.start)
  const tAtX = useCallback((x: number): number => view.start + x / pxPerSec, [view.start, pxPerSec])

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
    const startF = view.start * project.sampleRate
    const endF = Math.min(wave.length, view.end * project.sampleRate)
    const peaks = peaksFor(wave, Math.floor(startF), Math.ceil(endF), Math.round(w))
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#4338ca'
    for (let x = 0; x < peaks.length; x++) {
      const p = peaks[x]
      g.fillRect(x, mid - p.max * amp, 1, Math.max(1, mid - p.min * amp - (mid - p.max * amp)))
    }
    if (sel) {
      const x0 = (sel.start - view.start) * pxPerSec
      const x1 = (sel.end - view.start) * pxPerSec
      g.fillStyle = 'rgba(67, 56, 202, 0.18)'
      g.fillRect(clamp(x0, 0, w), 0, clamp(x1 - x0, 0, w), h)
      g.strokeStyle = 'rgba(67, 56, 202, 0.9)'
      g.lineWidth = 2
      for (const x of [x0, x1]) {
        if (x >= -2 && x <= w + 2) {
          g.beginPath()
          g.moveTo(clamp(x, 0, w), 0)
          g.lineTo(clamp(x, 0, w), h)
          g.stroke()
        }
      }
      g.lineWidth = 1
    }
    for (const m of edit.markers) {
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
      g.fillText(m.label, Math.min(x + 4, Math.max(0, w - 60)), 20)
    }
    const px = (pos - view.start) * pxPerSec
    if (px >= 0 && px <= w) {
      g.strokeStyle = '#dc2626'
      g.beginPath()
      g.moveTo(px, 0)
      g.lineTo(px, h)
      g.stroke()
    }
  }, [size, view, wave, project.sampleRate, sel, edit.markers, pos, pxPerSec])

  useEffect(() => {
    draw()
  }, [draw])

  const applyEdit = useCallback(
    (next: EditState, added?: Map<string, Float32Array[]>): void => {
      if (added && added.size) setSrcs((m) => new Map([...m, ...added]))
      setPast((p) => [...p.slice(-49), edit])
      setFuture([])
      setEdit(next)
      onEdit(next.segments, next.markers)
    },
    [edit, onEdit]
  )

  const undo = useCallback((): void => {
    setPast((p) => {
      if (!p.length) return p
      const prev = p[p.length - 1]
      setFuture((f) => [edit, ...f].slice(0, 50))
      setEdit(prev)
      onEdit(prev.segments, prev.markers)
      return p.slice(0, -1)
    })
  }, [edit, onEdit])

  const redo = useCallback((): void => {
    setFuture((f) => {
      if (!f.length) return f
      const next = f[0]
      setPast((p) => [...p, edit].slice(-50))
      setEdit(next)
      onEdit(next.segments, next.markers)
      return f.slice(1)
    })
  }, [edit, onEdit])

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
    p.play(sel.start, { start: sel.start, end: sel.end })
    setPlaying(true)
  }, [sel])

  useEffect(() => {
    return onCmd<{ type: string }>('klevet', (d) => {
      if (d.type === 'open-export') setExportOpen(true)
      if (d.type === 'export-package') {
        void (async () => {
          try {
            const blob = await buildProjectPackage({ ...project, segments: edit.segments as EditSegment[] }, edit.markers, sourceRows)
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `${project.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'projet'}.klevet.zip`
            document.body.appendChild(a)
            a.click()
            a.remove()
            setTimeout(() => URL.revokeObjectURL(url), 5000)
            notify('Projet éditable exporté (.klevet.zip)')
          } catch (e) {
            notify(e instanceof Error ? e.message : 'Export du projet impossible')
          }
        })()
      }
    })
  }, [edit, project, sourceRows])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, undo, redo])

  const zoom = useCallback(
    (factor: number): void => {
      setView((v) => {
        const center = (v.start + v.end) / 2
        const span = clamp((v.end - v.start) * factor, Math.min(0.05, dur), Math.max(0.001, dur))
        let start = center - span / 2
        if (start < 0) start = 0
        if (start + span > dur) start = Math.max(0, dur - span)
        return { start, end: start + span }
      })
    },
    [dur]
  )

  const fit = useCallback((): void => setView({ start: 0, end: Math.max(0.001, dur) }), [dur])

  const seek = useCallback((t: number): void => {
    const tt = clamp(t, 0, dur)
    playerRef.current?.seek(tt)
    setPos(tt)
  }, [dur])

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (readOnly) return
    const rect = canvasRef.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    let edge: 'start' | 'end' | 'move' | null = null
    if (sel) {
      const x0 = (sel.start - view.start) * pxPerSec
      const x1 = (sel.end - view.start) * pxPerSec
      if (Math.abs(x - x0) <= 8) edge = 'start'
      else if (Math.abs(x - x1) <= 8) edge = 'end'
      else if (x > x0 && x < x1) edge = 'move'
    }
    dragRef.current = { x0: x, moved: false, edge }
    canvasRef.current!.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const d = dragRef.current
    if (!d) return
    const rect = canvasRef.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    if (!d.moved && Math.abs(x - d.x0) > 4) d.moved = true
    if (!d.moved) return
    const t = tAtX(x)
    if (d.edge === 'start' && sel) setSel({ ...sel, start: clamp(t, 0, sel.end - 0.01) })
    else if (d.edge === 'end' && sel) setSel({ ...sel, end: clamp(t, sel.start + 0.01, dur) })
    else if (d.edge === 'move' && sel) {
      const dt = t - tAtX(d.x0)
      const len = sel.end - sel.start
      setSel({ start: clamp(sel.start + dt, 0, dur - len), end: clamp(sel.end + dt, len, dur) })
    } else {
      const a = tAtX(d.x0)
      setSel(normalizeSel({ start: a, end: t }, dur))
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const d = dragRef.current
    dragRef.current = null
    if (!d || d.edge) return
    if (!d.moved) {
      const rect = canvasRef.current!.getBoundingClientRect()
      seek(tAtX(e.clientX - rect.left))
    }
  }

  const applySelInputs = (): void => {
    const a = parseTimeInput(selStartInput)
    const b = parseTimeInput(selEndInput)
    if (a === null || b === null) {
      notify('Format de temps attendu : 12.5 ou 1:05 ou 0:01:05,5')
      return
    }
    setSel(normalizeSel({ start: a, end: b }, dur))
  }

  const segAtPos = edit.segments[segmentIndexAt(edit.segments, sel?.start ?? pos)]

  const onTakeFile = async (f: File): Promise<void> => {
    try {
      const { buffer: ab } = await decodeAudio(f)
      const sid = uid()
      await saveSource(project.id, { id: sid, name: f.name, mime: f.type || 'audio/wav', size: f.size, blob: f })
      const chans: Float32Array[] = []
      for (let c = 0; c < ab.numberOfChannels; c++) chans.push(ab.getChannelData(c))
      setSrcs((m) => new Map(m).set(sid, chans))
      applyEdit(insertSourceAt(edit, sid, 0, ab.duration, sel?.end ?? pos))
      notify(`Prise « ${f.name} » insérée à ${fmtTime(sel?.end ?? pos)}`)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Import de la prise impossible')
    }
  }

  const saveLabel = saveState === 'saving' ? 'Enregistrement…' : saveState === 'error' ? 'Erreur d’enregistrement' : 'Enregistré'
  const saturated = display.peak > 1

  return (
    <section className="kl-editor" aria-label={`Montage ${project.name}`}>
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
        <span>{project.channels} canal{project.channels > 1 ? 'aux' : ''}</span>
        <span>{project.sampleRate} Hz</span>
        <span>{edit.segments.length} segment{edit.segments.length > 1 ? 's' : ''}</span>
        <span>{edit.markers.length} marqueur{edit.markers.length > 1 ? 's' : ''}</span>
        {saturated && <span className="kl-sat">⚠ saturation (pic {display.peak.toFixed(2)})</span>}
      </div>
      <div className="kl-wave-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="kl-wave"
          role="slider"
          aria-label="Forme d’onde — glisser pour sélectionner, poignées pour ajuster, clic pour déplacer la tête de lecture"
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
        <span className="kl-time">
          {fmtTime(pos)} / {fmtTime(dur)}
        </span>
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
        <button type="button" className="kl-btn" onClick={() => setExportOpen(true)}>
          ⬇ Exporter
        </button>
      </div>
      {preview && (
        <div className="kl-selbar">
          <span className="kl-sel-info">Aperçu : {preview.label}</span>
          <button type="button" className={`kl-btn${ab === 'orig' ? ' primary' : ''}`} onClick={() => setAb('orig')}>
            A — Original
          </button>
          <button type="button" className={`kl-btn${ab === 'proc' ? ' primary' : ''}`} onClick={() => setAb('proc')}>
            B — Traité
          </button>
          <button type="button" className="kl-btn" onClick={() => { setPreview(null); setAb('orig') }}>
            ✕ Quitter l’aperçu
          </button>
          <span className="kl-hint">même position de lecture · niveau rapproché à l’écoute</span>
        </div>
      )}
      {sel && (
        <div className="kl-selbar">
          <span className="kl-sel-info">
            Sélection {fmtTime(sel.start)} → {fmtTime(sel.end)} ({fmtTime(sel.end - sel.start)})
          </span>
          <label className="kl-field">
            Début
            <input className="kl-input sm" value={selStartInput} placeholder={fmtTime(sel.start)} aria-label="Début de la sélection" onChange={(e) => setSelStartInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applySelInputs()} />
          </label>
          <label className="kl-field">
            Fin
            <input className="kl-input sm" value={selEndInput} placeholder={fmtTime(sel.end)} aria-label="Fin de la sélection" onChange={(e) => setSelEndInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && applySelInputs()} />
          </label>
          <button type="button" className="kl-btn" onClick={applySelInputs}>
            Appliquer
          </button>
          <button type="button" className="kl-btn" onClick={playSelection}>
            ▶ Écouter
          </button>
          <button type="button" className="kl-btn" disabled={readOnly} onClick={() => sel && applyEdit(keepRange(edit, sel))}>
            Garder
          </button>
          <button type="button" className="kl-btn danger" disabled={readOnly} onClick={() => sel && applyEdit(deleteRange(edit, sel))}>
            ✂ Couper
          </button>
          <button type="button" className="kl-btn" onClick={() => setSel(null)}>
            ✕
          </button>
        </div>
      )}
      <div className="kl-editbar">
        <button type="button" className="kl-btn" disabled={readOnly || past.length === 0} onClick={undo} title="Ctrl+Z">
          ↶ Annuler
        </button>
        <button type="button" className="kl-btn" disabled={readOnly || future.length === 0} onClick={redo} title="Ctrl+Maj+Z">
          ↷ Rétablir
        </button>
        <button type="button" className="kl-btn" disabled={readOnly} onClick={() => applyEdit(splitAt(edit, sel?.start ?? pos))}>
          ✂ Scinder à {fmtTime(sel?.start ?? pos)}
        </button>
        {segAtPos && (
          <>
            <button type="button" className="kl-btn" disabled={readOnly} onClick={() => applyEdit(duplicateSegment(edit, segAtPos.id))}>
              ⧉ Dupliquer le segment
            </button>
            <label className="kl-field">
              Déplacer à (s)
              <input className="kl-input sm" value={moveTarget} placeholder={fmtTime(0)} aria-label="Nouvelle position du segment en secondes" onChange={(e) => setMoveTarget(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { const v = parseTimeInput(moveTarget); if (v !== null && segAtPos) applyEdit(moveSegmentTo(edit, segAtPos.id, v)) } }} />
            </label>
          </>
        )}
        <button type="button" className="kl-btn" onClick={() => takeRef.current?.click()} disabled={readOnly}>
          ＋ Insérer une prise…
        </button>
        <input
          ref={takeRef}
          type="file"
          accept="audio/*,.wav,.mp3,.flac,.m4a,.ogg,.opus,.aac"
          className="kl-hidden"
          aria-label="Insérer une seconde prise audio"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void onTakeFile(f)
            e.target.value = ''
          }}
        />
      </div>
      {segAtPos && (
        <div className="kl-fxbar">
          <span className="kl-sel-info">Segment courant ({fmtTime(segAtPos.duration)} s)</span>
          <label className="kl-field">
            Gain (dB)
            <input
              className="kl-input sm"
              type="number"
              step="0.5"
              defaultValue={segAtPos.gainDb ?? 0}
              aria-label="Gain du segment en dB"
              onBlur={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) applyEdit(setSegmentFx(edit, segAtPos.id, { gainDb: clamp(v, -60, 24) }))
              }}
            />
          </label>
          <label className="kl-field">
            Fondu in (s)
            <input
              className="kl-input sm"
              type="number"
              step="0.1"
              min="0"
              defaultValue={segAtPos.fadeIn ?? 0}
              aria-label="Durée du fondu d’entrée en secondes"
              onBlur={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) applyEdit(setSegmentFx(edit, segAtPos.id, { fadeIn: clamp(v, 0, segAtPos.duration) }))
              }}
            />
          </label>
          <label className="kl-field">
            Fondu out (s)
            <input
              className="kl-input sm"
              type="number"
              step="0.1"
              min="0"
              defaultValue={segAtPos.fadeOut ?? 0}
              aria-label="Durée du fondu de sortie en secondes"
              onBlur={(e) => {
                const v = parseFloat(e.target.value)
                if (Number.isFinite(v)) applyEdit(setSegmentFx(edit, segAtPos.id, { fadeOut: clamp(v, 0, segAtPos.duration) }))
              }}
            />
          </label>
        </div>
      )}
      <div className="kl-markerbar">
        <input
          className="kl-input sm"
          value={markerLabel}
          placeholder="Libellé du marqueur…"
          aria-label="Libellé du nouveau marqueur"
          onChange={(e) => setMarkerLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (!readOnly) {
                applyEdit(addMarker(edit, pos, markerLabel || 'Marque'))
                setMarkerLabel('')
              }
            }
          }}
        />
        <button type="button" className="kl-btn" disabled={readOnly} onClick={() => { applyEdit(addMarker(edit, pos, markerLabel || 'Marque')); setMarkerLabel('') }}>
          🚩 Marque à {fmtTime(pos)}
        </button>
        {edit.markers.length > 0 && (
          <ul className="kl-markerlist">
            {edit.markers.map((m) => (
              <li key={m.id}>
                <button type="button" className="kl-mini" onClick={() => seek(m.t)}>
                  🚩 {m.label} — {fmtTime(m.t)}
                </button>
                {!readOnly && (
                  <>
                    <input
                      className="kl-input xs"
                      defaultValue={m.label}
                      aria-label={`Renommer le marqueur ${m.label}`}
                      onBlur={(e) => {
                        if (e.target.value.trim() && e.target.value !== m.label) applyEdit(updateMarker(edit, m.id, { label: e.target.value.trim() }))
                      }}
                    />
                    <button type="button" className="kl-mini" aria-label={`Supprimer le marqueur ${m.label}`} onClick={() => applyEdit(removeMarker(edit, m.id))}>
                      ×
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <SilencePanel
        edit={edit}
        srcs={srcs}
        sampleRate={project.sampleRate}
        readOnly={readOnly}
        onApply={(segments, markers) => applyEdit({ segments, markers })}
        onPreview={(channels, label) => {
          setPreview(channels ? { channels, label } : null)
          setAb(channels ? 'proc' : 'orig')
        }}
        onPlayAt={(t) => {
          seek(t)
          const p = playerRef.current
          if (p) {
            p.play(t, null)
            setPlaying(true)
          }
        }}
      />
      <SeparatePanel
        projectId={project.id}
        edit={edit}
        srcs={srcs}
        sampleRate={project.sampleRate}
        readOnly={readOnly}
        onApply={(segments, markers, added) => applyEdit({ segments, markers }, added)}
        onPreview={(channels, label) => {
          setPreview(channels ? { channels, label } : null)
          setAb(channels ? 'proc' : 'orig')
        }}
        onPlayAt={(t) => {
          seek(t)
          const p = playerRef.current
          if (p) {
            p.play(t, null)
            setPlaying(true)
          }
        }}
      />
      {readOnly && <p className="kl-readonly">Projet ouvert en lecture seule — un autre onglet l’édite déjà.</p>}
      <p className="kl-hint">
        Espace : lecture/pause · Ctrl+Z / Ctrl+Maj+Z : annuler/rétablir · glisser : sélectionner (poignées ajustables) · clic : tête de lecture.
      </p>
      {exportOpen && (
        <ExportDialog
          projectName={project.name}
          edit={edit}
          sources={srcs}
          sampleRate={project.sampleRate}
          channels={project.channels}
          sel={sel}
          mp3Ok={mp3Ok}
          saveState={saveState}
          onClose={() => setExportOpen(false)}
        />
      )}
    </section>
  )
}
