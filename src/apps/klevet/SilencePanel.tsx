import { useMemo, useState } from 'react'
import { fmtTime } from './model'
import { applyCuts, detectPauses, matchGainDb, planCuts, DEFAULT_PAUSE_PARAMS, type Pause } from './silences'
import { applyGainDb, highPass } from './process'
import { montageDuration, renderMontage, segmentsFromIntervals, type EditSegment, type EditState } from './edit'
import type { Marker } from './model'

interface SilencePanelProps {
  edit: EditState
  srcs: Map<string, Float32Array[]>
  sampleRate: number
  readOnly: boolean
  onApply: (segments: EditSegment[], markers: Marker[]) => void
  onPreview: (channels: Float32Array[] | null, label: string) => void
  onPlayAt: (t: number) => void
}

export default function SilencePanel({ edit, srcs, sampleRate, readOnly, onApply, onPreview, onPlayAt }: SilencePanelProps) {
  const [open, setOpen] = useState(false)
  const [thresholdDb, setThresholdDb] = useState(-34)
  const [minPause, setMinPause] = useState(DEFAULT_PAUSE_PARAMS.minPause)
  const [keep, setKeep] = useState(DEFAULT_PAUSE_PARAMS.keep)
  const [pauses, setPauses] = useState<Pause[] | null>(null)
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [voiceGain, setVoiceGain] = useState(0)
  const [hpHz, setHpHz] = useState(120)
  const [voiceOn, setVoiceOn] = useState(false)

  const montage = useMemo(() => renderMontage(edit, (id) => srcs.get(id), sampleRate), [edit, srcs, sampleRate])
  const dur = montageDuration(edit.segments)

  const active = useMemo(() => (pauses ?? []).filter((_, i) => !excluded.has(i)), [pauses, excluded])
  const cuts = useMemo(() => planCuts(active, keep), [active, keep])
  const shortened = useMemo(
    () => (pauses ? applyCuts(montage.channels, sampleRate, cuts) : null),
    [pauses, montage, sampleRate, cuts]
  )
  const saved = shortened ? dur - shortened.newDuration : 0

  const detect = (): void => {
    const p = detectPauses(montage.channels, sampleRate, {
      threshold: Math.pow(10, thresholdDb / 20),
      minPause,
      keep
    })
    setPauses(p)
    setExcluded(new Set())
  }

  const previewShort = (): void => {
    if (!shortened || !shortened.frames) return
    onPreview(shortened.channels, `Silences raccourcis (−${fmtTime(saved)})`)
  }

  const applyShort = (): void => {
    if (!shortened || !pauses) return
    const intervals: { start: number; end: number }[] = []
    let cursor = 0
    for (const c of cuts) {
      if (c.from > cursor) intervals.push({ start: cursor, end: c.from })
      cursor = Math.max(cursor, c.to)
    }
    if (cursor < dur) intervals.push({ start: cursor, end: dur })
    const next = segmentsFromIntervals(edit, intervals)
    const markers = edit.markers.map((m) => ({ ...m, t: shortened.map(m.t) }))
    onApply(next.segments, markers)
    onPreview(null, '')
    setPauses(null)
  }

  const previewVoice = (): void => {
    let ch = montage.channels
    if (voiceGain) ch = applyGainDb(ch, voiceGain)
    if (hpHz > 0) ch = highPass(ch, sampleRate, hpHz)
    onPreview(ch, `Voix : gain ${voiceGain >= 0 ? '+' : ''}${voiceGain} dB${hpHz > 0 ? ` · coupe-bas ${hpHz} Hz` : ''}`)
  }

  const matchDb = useMemo(() => {
    if (!shortened) return 0
    return matchGainDb(montage.channels, shortened.channels)
  }, [montage, shortened])

  return (
    <section className="kl-silence">
      <button type="button" className="kl-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        🔕 Silences & voix {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="kl-silence-body">
          <div className="kl-fxbar">
            <label className="kl-field">
              Seuil (dB)
              <input className="kl-input sm" type="number" step="1" value={thresholdDb} aria-label="Seuil sonore en dB" onChange={(e) => setThresholdDb(parseFloat(e.target.value) || 0)} />
            </label>
            <label className="kl-field">
              Pause min (s)
              <input className="kl-input sm" type="number" step="0.1" min="0.1" value={minPause} aria-label="Durée minimale d’une pause en secondes" onChange={(e) => setMinPause(parseFloat(e.target.value) || 0.4)} />
            </label>
            <label className="kl-field">
              Conservé (s)
              <input className="kl-input sm" type="number" step="0.05" min="0" value={keep} aria-label="Durée conservée au début de chaque pause" onChange={(e) => setKeep(parseFloat(e.target.value) || 0)} />
            </label>
            <button type="button" className="kl-btn" onClick={detect}>
              Repérer les silences
            </button>
          </div>
          {pauses && shortened && (
            <>
              <p className="kl-hint" role="status">
                {pauses.length} pause{pauses.length > 1 ? 's' : ''} repérée{pauses.length > 1 ? 's' : ''} · durée estimée après traitement :{' '}
                <strong>{fmtTime(shortened.newDuration)}</strong> (gain <strong>{fmtTime(saved)}</strong>)
                {matchDb !== 0 && <> · niveau rapproché à l’écoute : {matchDb >= 0 ? '+' : ''}{matchDb.toFixed(1)} dB</>}
              </p>
              <ul className="kl-markerlist">
                {pauses.map((p, i) => (
                  <li key={i}>
                    <label className="kl-field">
                      <input
                        type="checkbox"
                        checked={!excluded.has(i)}
                        aria-label={`Inclure la pause ${i + 1} (${fmtTime(p.start)} → ${fmtTime(p.end)})`}
                        onChange={() =>
                          setExcluded((s) => {
                            const n = new Set(s)
                            if (n.has(i)) n.delete(i)
                            else n.add(i)
                            return n
                          })
                        }
                      />
                      {fmtTime(p.start)} → {fmtTime(p.end)} ({fmtTime(p.end - p.start)})
                    </label>
                    <button type="button" className="kl-mini" onClick={() => onPlayAt(shortened.map(p.start))}>
                      ▶ raccord
                    </button>
                  </li>
                ))}
              </ul>
              <div className="kl-exp-actions">
                <button type="button" className="kl-btn" onClick={previewShort}>
                  ▶ Aperçu du raccourci
                </button>
                <button type="button" className="kl-btn primary" disabled={readOnly || !cuts.length} onClick={applyShort}>
                  Appliquer (annulable)
                </button>
              </div>
              <p className="kl-hint">
                Une pause repérée = niveau faible sur la durée réglée. Une voix basse ou un fond régulier demande un seuil plus haut. Les marqueurs situés dans une
                pause supprimée sont ramenés à la jonction.
              </p>
            </>
          )}
          <div className="kl-fxbar">
            <span className="kl-sel-info">Voix (aperçu)</span>
            <label className="kl-field">
              Gain (dB)
              <input className="kl-input sm" type="number" step="0.5" value={voiceGain} aria-label="Gain voix en dB" onChange={(e) => setVoiceGain(parseFloat(e.target.value) || 0)} />
            </label>
            <label className="kl-field">
              Coupe-bas (Hz)
              <input className="kl-input sm" type="number" step="10" min="0" value={hpHz} aria-label="Fréquence du filtre coupe-bas en Hz" onChange={(e) => setHpHz(parseFloat(e.target.value) || 0)} />
            </label>
            <label className="kl-loop">
              <input type="checkbox" checked={voiceOn} onChange={(e) => { setVoiceOn(e.target.checked); if (e.target.checked) previewVoice(); else onPreview(null, '') }} />
              Aperçu voix
            </label>
          </div>
        </div>
      )}
    </section>
  )
}
