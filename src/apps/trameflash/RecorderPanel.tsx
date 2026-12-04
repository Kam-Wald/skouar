import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Trash2, Check } from 'lucide-react'
import { notify } from '../../shared/notify'
import { uid } from './store'
import type { MediaRow } from './store'
import { addAudio, type Project } from './model'

interface Props {
  project: Project
  projectId: string
  playhead: number
  onDone: (p: Project, row: MediaRow) => Promise<void>
  onClose: () => void
}

type RecState = 'idle' | 'recording' | 'recorded'

/** Voix off : enregistre au micro depuis la position de lecture, aperçu, garder ou recommencer. */
export default function RecorderPanel({ project, projectId, playhead, onDone, onClose }: Props): JSX.Element {
  const [state, setState] = useState<RecState>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const cleanup = (): void => {
    if (timerRef.current) clearInterval(timerRef.current)
    mediaRef.current?.stop()
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    mediaRef.current = null
  }
  useEffect(() => cleanup, [])

  const start = async (): Promise<void> => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : ''
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      chunksRef.current = []
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' })
        setUrl(URL.createObjectURL(blob))
        setState('recorded')
        stream.getTracks().forEach((t) => t.stop())
      }
      mediaRef.current = rec
      rec.start(200)
      setState('recording')
      setElapsed(0)
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000)
    } catch {
      setError('Micro indisponible ou refusé. Autorise le micro dans le navigateur.')
      setState('idle')
    }
  }

  const stop = (): void => {
    if (timerRef.current) clearInterval(timerRef.current)
    mediaRef.current?.state !== 'inactive' && mediaRef.current?.stop()
  }

  const keep = async (): Promise<void> => {
    if (!url) return
    const blob = await (await fetch(url)).blob()
    const dur = elapsed > 0 ? elapsed : 1
    const row: MediaRow = {
      id: uid(), projectId, name: `Voix off ${new Date().toLocaleTimeString('fr-FR')}.webm`,
      kind: 'audio', mime: blob.type || 'audio/webm', size: blob.size,
      duration: dur, width: null, height: null, blob
    }
    const item = addAudio(project, row)
    item.audio[item.audio.length - 1].role = 'voice'
    // place la prise à la position de lecture
    const p = { ...item, audio: item.audio.map((a) => a.id === item.audio[item.audio.length - 1].id ? { ...a, start: playhead, in: 0 } : a) }
    await onDone(p, row)
    notify('Voix off ajoutée à la timeline')
    onClose()
  }

  return (
    <div className="ck-pop-backdrop">
      <div className="ck-pop tf-recorder" role="dialog" aria-label="Enregistrer une voix off" data-pop="tf-voice">
        <h3><Mic size={16} aria-hidden /> Voix off — depuis {Math.floor(playhead / 60)}:{String(Math.floor(playhead % 60)).padStart(2, '0')}</h3>
        {error && <p role="alert" className="tf-muted">{error}</p>}
        <div className="tf-rec-status" aria-live="polite">
          {state === 'idle' && <span>Prêt.</span>}
          {state === 'recording' && <span className="tf-rec-live">● Enregistrement… {elapsed}s</span>}
          {state === 'recorded' && <span>Prise de {elapsed}s — écoute ci-dessous.</span>}
        </div>
        {url && <audio controls src={url} className="tf-rec-audio" />}
        <div className="ck-pop-actions">
          {state === 'idle' && <button type="button" className="db-btn primary" onClick={() => void start()}><Mic size={14} aria-hidden /> Enregistrer</button>}
          {state === 'recording' && <button type="button" className="db-btn danger" onClick={stop}><Square size={14} aria-hidden /> Arrêter</button>}
          {state === 'recorded' && <>
            <button type="button" className="db-btn primary" onClick={() => void keep()}><Check size={14} aria-hidden /> Garder</button>
            <button type="button" className="db-btn" onClick={() => { setUrl(null); setState('idle'); setElapsed(0) }}><Trash2 size={14} aria-hidden /> Recommencer</button>
          </>}
          <button type="button" className="db-btn" onClick={() => { cleanup(); onClose() }}>Fermer</button>
        </div>
      </div>
    </div>
  )
}
