import { useEffect, useRef, useState } from 'react'
import { fmtTime, recordBudgetSeconds, type Marker } from './model'
import { micLabel, startRecording, type RecHandle } from './recorder'
import { encodeWav } from '../tassou/audio'

interface RecorderViewProps {
  onDone: (res: { blob: Blob; name: string; markers: Marker[]; duration: number; sampleRate: number; channels: number }) => void
  onCancel: () => void
}

type RecState = 'idle' | 'starting' | 'recording' | 'denied' | 'error'

export default function RecorderView({ onDone, onCancel }: RecorderViewProps) {
  const [state, setState] = useState<RecState>('idle')
  const [err, setErr] = useState('')
  const [level, setLevel] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [paused, setPaused] = useState(false)
  const [markers, setMarkers] = useState<Marker[]>([])
  const [label, setLabel] = useState('')
  const [device, setDevice] = useState<string | null>(null)
  const [warn, setWarn] = useState(false)
  const budget = recordBudgetSeconds(48000, 2)
  const recRef = useRef<RecHandle | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      recRef.current?.release()
    }
  }, [])

  const start = async (): Promise<void> => {
    setState('starting')
    setErr('')
    try {
      const rec = await startRecording()
      recRef.current = rec
      rec.onLevel((rms) => setLevel(Math.min(1, rms * 3)))
      setDevice(await micLabel())
      setState('recording')
      timerRef.current = setInterval(() => {
        const r = recRef.current
        if (!r) return
        setElapsed(r.elapsed())
        setWarn(r.budgetWarning())
      }, 200)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (/denied|permission|not allowed/i.test(msg)) {
        setState('denied')
        setErr('Autorisation micro refusée — l’import de fichiers reste disponible depuis l’accueil.')
      } else {
        setState('error')
        setErr(msg)
      }
    }
  }

  const stop = async (): Promise<void> => {
    const rec = recRef.current
    if (!rec) return
    if (timerRef.current) clearInterval(timerRef.current)
    try {
      const res = await rec.stop()
      recRef.current = null
      const blob = encodeWav(res.buffer)
      onDone({
        blob,
        name: `Prise ${new Date().toLocaleString('fr-FR')}.wav`,
        markers: res.markers,
        duration: res.buffer.duration,
        sampleRate: res.buffer.sampleRate,
        channels: res.buffer.numberOfChannels
      })
    } catch (e) {
      setState('error')
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  const addMarker = (): void => {
    const rec = recRef.current
    if (!rec) return
    const m = rec.addMarker(label)
    setMarkers(rec.listMarkers())
    setLabel('')
  }

  const togglePause = (): void => {
    const rec = recRef.current
    if (!rec) return
    if (rec.isPaused()) {
      rec.resume()
      setPaused(false)
    } else {
      rec.pause()
      setPaused(true)
    }
  }

  return (
    <section className="kl-rec" aria-label="Enregistrement au micro">
      <h2 className="kl-rec-title">🎤 Enregistrer une prise</h2>
      {state === 'idle' && (
        <div className="kl-rec-idle">
          <p>L’accès au micro est demandé après ce clic. Rien n’est envoyé ailleurs : le son reste sur l’appareil.</p>
          <button type="button" className="kl-btn primary big" onClick={() => void start()}>
            ● Démarrer l’enregistrement
          </button>
          <p className="kl-hint">Budget d’enregistrement : environ {fmtTime(budget)} de PCM décodé (plafond partagé 500 Mo, estimé à 48 kHz stéréo).</p>
          <button type="button" className="kl-mini" onClick={onCancel}>
            Annuler
          </button>
        </div>
      )}
      {state === 'starting' && <p role="status">Demande d’accès au micro…</p>}
      {(state === 'denied' || state === 'error') && (
        <div className="kl-rec-err" role="alert">
          <p>{err}</p>
          <button type="button" className="kl-btn" onClick={onCancel}>
            Retour à l’accueil
          </button>
        </div>
      )}
      {state === 'recording' && (
        <div className="kl-rec-live">
          <div className="kl-meter" aria-hidden>
            <div className="kl-meter-fill" style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
          <p className="kl-rec-time" role="status">
            {paused ? '⏸ En pause — ' : '● '}
            {fmtTime(elapsed)}
          </p>
          {device && <p className="kl-rec-dev">Périphérique : {device}</p>}
          {warn && <p className="kl-rec-warn" role="alert">Le budget d’enregistrement approche de sa limite — pensez à arrêter la prise.</p>}
          <div className="kl-rec-markers">
            <input
              className="kl-input"
              value={label}
              placeholder="Libellé du marqueur…"
              aria-label="Libellé du marqueur"
              onChange={(e) => setLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addMarker()
                }
              }}
            />
            <button type="button" className="kl-btn" onClick={addMarker}>
              🚩 Marque
            </button>
          </div>
          {markers.length > 0 && (
            <ul className="kl-rec-markerlist">
              {markers.map((m) => (
                <li key={m.id}>
                  🚩 {m.label} — {fmtTime(m.t)}
                </li>
              ))}
            </ul>
          )}
          <div className="kl-rec-actions">
            <button type="button" className="kl-btn" onClick={togglePause}>
              {paused ? '▶ Reprendre' : '⏸ Pause'}
            </button>
            <button type="button" className="kl-btn danger" onClick={() => void stop()}>
              ■ Arrêter
            </button>
          </div>
          <p className="kl-hint">À l’arrêt, la prise s’ouvre directement dans l’éditeur.</p>
        </div>
      )}
    </section>
  )
}
