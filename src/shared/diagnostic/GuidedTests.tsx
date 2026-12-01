import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../notify'
import { STATUS_LABELS, type GuidedResult } from './model'

export interface GuidedDef {
  id: string
  symptom: string
  hint: string
}

export const GUIDED_TESTS: GuidedDef[] = [
  { id: 'storage', symptom: '« Mes données ne semblent pas s’enregistrer »', hint: 'Écrit, relit puis supprime une valeur temporaire dans un espace dédié au diagnostic. Aucune donnée utilisateur n’est touchée.' },
  { id: 'audio', symptom: '« Je n’entends rien »', hint: 'Un son court est joué localement. Dis-moi ensuite si tu l’as entendu.' },
  { id: 'micro', symptom: '« Mon micro ne réagit pas »', hint: 'Demande la permission après un clic, puis affiche un niveau qui réagit à ta voix. Rien n’est enregistré.' },
  { id: 'camera', symptom: '« La caméra ne marche pas »', hint: 'Ouvre un aperçu local volontaire. Aucune photo ni vidéo n’est enregistrée.' },
  { id: 'pointer', symptom: '« Le stylet ou le tactile se comporte bizarrement »', hint: 'Trace dans la zone : le type de pointeur et la variation de pression sont affichés.' },
  { id: 'file', symptom: '« Un fichier ne s’ouvre pas ou ne se convertit pas »', hint: 'Teste d’abord un fichier de démonstration embarqué, ou choisis ton propre fichier (son nom restera hors de la fiche).' },
  { id: 'slow', symptom: '« Skouar est lent ou s’affiche mal »', hint: 'Vérifications courtes pour orienter : zoom, orientation, stockage, petit essai.' }
]

interface Props {
  testId: string
  onResult: (r: GuidedResult) => void
  onClose: () => void
}

const finish = (onResult: (r: GuidedResult) => void, testId: string, label: string, status: GuidedResult['status'], value?: string, detail?: string): void => {
  onResult({ testId, label, ranAt: Date.now(), status, value, detail })
}

function StorageTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle')
  const runId = useRef(0)
  const run = async (): Promise<void> => {
    const id = ++runId.current
    setPhase('running')
    const DB = 'skouar-diagnostic'
    const KEY = 'test-ecriture'
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('kv')
      }
      const db = await new Promise<IDBDatabase>((res, rej) => {
        req.onsuccess = () => res(req.result)
        req.onerror = () => rej(req.error)
      })
      if (id !== runId.current) {
        db.close()
        return
      }
      const tx = db.transaction('kv', 'readwrite')
      const os = tx.objectStore('kv')
      const val = `diag-${Date.now()}`
      await new Promise<void>((res, rej) => {
        const w = os.put(val, KEY)
        w.onsuccess = () => res()
        w.onerror = () => rej(w.error)
      })
      const back = await new Promise<unknown>((res, rej) => {
        const g = os.get(KEY)
        g.onsuccess = () => res(g.result)
        g.onerror = () => rej(g.error)
      })
      await new Promise<void>((res, rej) => {
        const d = os.delete(KEY)
        d.onsuccess = () => res()
        d.onerror = () => rej(d.error)
      })
      tx.commit?.()
      db.close()
      if (id !== runId.current) return
      if (back === val) {
        finish(onResult, 'storage', 'Écriture IndexedDB (espace diagnostic)', 'verified', 'Écriture, relecture et suppression OK', 'Confirme la capacité d’écriture du navigateur à cet instant. Pour un souci limité à une appli, ouvre ensuite cette appli et son parcours de sauvegarde.')
        setPhase('done')
      } else {
        finish(onResult, 'storage', 'Écriture IndexedDB (espace diagnostic)', 'to-check', 'Relecture différente de la valeur écrite')
        setPhase('done')
      }
    } catch (e) {
      try {
        indexedDB.deleteDatabase(DB)
      } catch {
        // nettoyage best-effort
      }
      if (id !== runId.current) return
      const err = e as DOMException
      const quota = err?.name === 'QuotaExceededError' || err?.code === 22 || err?.code === 1014
      finish(onResult, 'storage', 'Écriture IndexedDB (espace diagnostic)', quota ? 'to-check' : 'unavailable', quota ? 'Quota atteint' : `Échec d’écriture (${err?.name ?? 'erreur'})`, quota ? 'Le navigateur indique un quota plein : exporte une sauvegarde et libère de l’espace.' : 'Erreur d’écriture — aucune donnée utilisateur n’a été modifiée. Essaie dans un autre profil navigateur.')
      setPhase('done')
    }
  }
  useEffect(() => () => {
    runId.current++
  }, [])
  return (
    <div className="diag-test">
      <p>Ce test écrit, relit et supprime une valeur temporaire dans une base dédiée (<code>skouar-diagnostic</code>). Aucune donnée utilisateur n’est lue ni modifiée.</p>
      <div className="diag-test-actions">
        <button type="button" className="db-btn" onClick={() => void run()} disabled={phase === 'running'}>
          {phase === 'running' ? 'Test en cours…' : 'Lancer le test d’écriture'}
        </button>
        <button type="button" className="db-btn" onClick={onClose}>Annuler</button>
      </div>
    </div>
  )
}

function AudioTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const [phase, setPhase] = useState<'idle' | 'playing' | 'ask' | 'done'>('idle')
  const ctxRef = useRef<AudioContext | null>(null)
  const runId = useRef(0)
  useEffect(() => () => {
    runId.current++
    try {
      void ctxRef.current?.close()
    } catch {
      // ignore
    }
  }, [])
  const play = async (): Promise<void> => {
    const id = ++runId.current
    setPhase('playing')
    try {
      const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) {
        finish(onResult, 'audio', 'Sortie audio', 'unavailable', 'WebAudio indisponible dans ce navigateur')
        setPhase('done')
        return
      }
      const ctx = new Ctor()
      ctxRef.current = ctx
      if (id !== runId.current) return
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      gain.gain.value = 0.15
      osc.connect(gain).connect(ctx.destination)
      osc.frequency.value = 880
      osc.start()
      osc.stop(ctx.currentTime + 0.6)
      if (id !== runId.current) return
      finish(onResult, 'audio', 'Sortie audio', 'verified', 'Lecture lancée (son court à 880 Hz)', 'Le navigateur a accepté de lire le son. Reste à confirmer que tu l’as entendu.')
      setPhase('ask')
    } catch {
      if (id !== runId.current) return
      finish(onResult, 'audio', 'Sortie audio', 'to-check', 'Lecture bloquée par le navigateur', 'Vérifie le volume, la sortie Bluetooth ou le périphérique audio sélectionné.')
      setPhase('done')
    }
  }
  return (
    <div className="diag-test">
      <p>Un son court (880 Hz, volume modéré) est joué localement.</p>
      <div className="diag-test-actions">
        {phase === 'idle' && <button type="button" className="db-btn" onClick={() => void play()}>▶ Lire le son de test</button>}
        {phase === 'playing' && <span role="status">Lecture en cours…</span>}
        {phase === 'ask' && (
          <>
            <span>As-tu entendu le son ?</span>
            <button type="button" className="db-btn" onClick={() => { finish(onResult, 'audio', 'Sortie audio — ressenti', 'verified', 'Son entendu'); setPhase('done') }}>Oui, entendu</button>
            <button type="button" className="db-btn" onClick={() => { finish(onResult, 'audio', 'Sortie audio — ressenti', 'to-check', 'Son non entendu', 'Contrôle le volume, la sortie Bluetooth ou le périphérique sélectionné dans les réglages de l’appareil.'); setPhase('done') }}>Non, pas de son</button>
          </>
        )}
        {phase !== 'idle' && phase !== 'ask' && phase !== 'playing' && <button type="button" className="db-btn" onClick={() => void play()}>Rejouer</button>}
        <button type="button" className="db-btn" onClick={onClose}>Fermer le test</button>
      </div>
    </div>
  )
}

function MicroTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle')
  const [level, setLevel] = useState(0)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef(0)
  const runId = useRef(0)
  const stop = useCallback((): void => {
    runId.current++
    cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setLevel(0)
  }, [])
  useEffect(() => stop, [stop])
  const run = async (): Promise<void> => {
    const id = ++runId.current
    setPhase('running')
    if (!navigator.mediaDevices?.getUserMedia) {
      finish(onResult, 'micro', 'Microphone', 'unavailable', 'API getUserMedia indisponible')
      setPhase('done')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (id !== runId.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) {
        finish(onResult, 'micro', 'Microphone', 'verified', 'Micro ouvert (analyse indisponible)', 'Le flux micro est ouvert.')
        setPhase('done')
        return
      }
      const ctx = new Ctor()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      src.connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      let peak = 0
      const tick = (): void => {
        analyser.getByteTimeDomainData(data)
        let m = 0
        for (let i = 0; i < data.length; i++) m = Math.max(m, Math.abs(data[i] - 128))
        peak = Math.max(peak, m)
        setLevel(m)
        rafRef.current = requestAnimationFrame(tick)
      }
      tick()
      finish(onResult, 'micro', 'Microphone', 'verified', 'Micro ouvert — parle pour voir le niveau', 'Le signal est traité en mémoire uniquement, sans enregistrement.')
      setPhase('done')
      setTimeout(() => {
        if (id !== runId.current) return
        finish(onResult, 'micro', 'Microphone — niveau observé', peak > 8 ? 'verified' : 'to-check', peak > 8 ? `Signal détecté (crête ${peak})` : 'Aucun signal détecté', peak > 8 ? undefined : 'Vérifie que le bon micro est sélectionné et qu’il n’est pas coupé.')
      }, 4000)
    } catch (e) {
      const err = e as DOMException
      if (id !== runId.current) return
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        finish(onResult, 'micro', 'Microphone', 'denied', 'Autorisation refusée', 'Autorise le micro dans les réglages du navigateur puis relance le test.')
      } else if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') {
        finish(onResult, 'micro', 'Microphone', 'unavailable', 'Micro indisponible', 'Aucun périphérique micro détecté par le navigateur.')
      } else {
        finish(onResult, 'micro', 'Microphone', 'unavailable', `Erreur : ${err?.name ?? 'inconnue'}`)
      }
      setPhase('done')
    }
  }
  return (
    <div className="diag-test">
      <p>Après ton clic, le navigateur demande la permission d’accéder au micro. L’indicateur réagit à ta voix en direct — rien n’est enregistré ni conservé ; la capture s’arrête à la fermeture.</p>
      <div className="diag-test-actions">
        <button type="button" className="db-btn" onClick={() => void run()} disabled={phase === 'running'}>Ouvrir le micro et écouter le niveau</button>
        {phase !== 'idle' && (
          <>
            <meter min={0} max={128} value={level} aria-label="Niveau micro" style={{ width: 160 }} />
            <button type="button" className="db-btn" onClick={() => { stop(); onClose() }}>Arrêter et fermer</button>
          </>
        )}
        {phase === 'idle' && <button type="button" className="db-btn" onClick={onClose}>Annuler</button>}
      </div>
    </div>
  )
}

function CameraTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle')
  const [facing, setFacing] = useState<'user' | 'environment'>('environment')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const runId = useRef(0)
  const stop = useCallback((): void => {
    runId.current++
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])
  useEffect(() => stop, [stop])
  const open = async (face: 'user' | 'environment'): Promise<void> => {
    const id = ++runId.current
    stop()
    setPhase('running')
    if (!navigator.mediaDevices?.getUserMedia) {
      finish(onResult, 'camera', 'Caméra', 'unavailable', 'API getUserMedia indisponible')
      setPhase('done')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face } })
      if (id !== runId.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        void videoRef.current.play().catch(() => {})
      }
      finish(onResult, 'camera', 'Caméra', 'verified', `Flux ouvert (caméra ${face === 'user' ? 'avant' : 'arrière'}) — image disponible`, 'Aperçu local uniquement : aucune photo ni vidéo n’est enregistrée.')
      setPhase('done')
    } catch (e) {
      const err = e as DOMException
      if (id !== runId.current) return
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        finish(onResult, 'camera', 'Caméra', 'denied', 'Autorisation refusée', 'Autorise la caméra dans les réglages du navigateur puis relance le test.')
      } else if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') {
        finish(onResult, 'camera', 'Caméra', 'unavailable', 'Aucun flux ouvert', 'Aucune caméra utilisable avec ce réglage. Essaie l’autre caméra.')
      } else {
        finish(onResult, 'camera', 'Caméra', 'unavailable', `Erreur : ${err?.name ?? 'inconnue'}`)
      }
      setPhase('done')
    }
  }
  return (
    <div className="diag-test">
      <p>Aperçu local déclenché volontairement. Le flux est fermé dès que tu quittes le test.</p>
      <div className="diag-test-actions">
        <button type="button" className="db-btn" onClick={() => void open('environment')} disabled={phase === 'running'}>Tester la caméra arrière</button>
        <button type="button" className="db-btn" onClick={() => void open('user')} disabled={phase === 'running'}>Tester la caméra avant</button>
        <button type="button" className="db-btn" onClick={() => { stop(); onClose() }}>{phase === 'idle' ? 'Annuler' : 'Arrêter et fermer'}</button>
      </div>
      <video ref={videoRef} muted playsInline className="diag-cam" aria-label="Aperçu caméra (local uniquement)" style={{ display: phase === 'done' ? 'block' : 'none' }} />
      <input type="hidden" value={facing} onChange={(e) => setFacing(e.target.value as 'user' | 'environment')} aria-hidden />
    </div>
  )
}

function PointerTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [info, setInfo] = useState('Trace dans la zone ci-dessous.')
  const drawing = useRef(false)
  const sawPressure = useRef(false)
  const lastType = useRef('')
  const lastPressure = useRef(0)
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    const pos = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const down = (e: PointerEvent): void => {
      drawing.current = true
      sawPressure.current = false
      lastType.current = e.pointerType
      c.setPointerCapture(e.pointerId)
      const [x, y] = pos(e)
      ctx.beginPath()
      ctx.moveTo(x, y)
      if (e.pressure > 0 && e.pressure !== 0.5) sawPressure.current = true
      lastPressure.current = e.pressure
      setInfo(`Pointeur : ${e.pointerType}${e.pressure > 0 ? ` — pression ${Math.round(e.pressure * 100)} %` : ''}`)
    }
    const move = (e: PointerEvent): void => {
      if (!drawing.current) return
      const [x, y] = pos(e)
      ctx.lineTo(x, y)
      ctx.stroke()
      if (e.pressure > 0 && Math.abs(e.pressure - lastPressure.current) > 0.05) sawPressure.current = true
      lastPressure.current = e.pressure
      setInfo(`Pointeur : ${e.pointerType} — pression ${Math.round(e.pressure * 100)} %${sawPressure.current ? ' (varie)' : ''}`)
    }
    const up = (): void => {
      drawing.current = false
      const type = lastType.current || 'inconnu'
      finish(onResult, 'pointer', 'Stylet / tactile', 'verified', `Type : ${type}${sawPressure.current ? ' — la pression varie pendant le tracé' : ' — pression constante'}`, sawPressure.current ? undefined : 'Si la pression est constante avec un stylet, vérifie le couple appareil + stylet + navigateur, ou compare avec une appli système.')
    }
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    return () => {
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up)
    }
  }, [onResult])
  const clear = (): void => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height)
    setInfo('Zone effacée. Trace à nouveau si besoin.')
  }
  return (
    <div className="diag-test">
      <p>{info}</p>
      <canvas ref={canvasRef} width={420} height={160} className="diag-pad" aria-label="Zone de test du pointeur" />
      <div className="diag-test-actions">
        <button type="button" className="db-btn" onClick={clear}>Effacer le test</button>
        <button type="button" className="db-btn" onClick={onClose}>Fermer le test</button>
      </div>
    </div>
  )
}

const DEMO_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02, 0x08, 0x02, 0x00, 0x00, 0x00, 0xfd, 0xd4, 0x9a, 0x73,
  0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0x60, 0x00, 0x02, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
])

function FileTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle')
  const fileRef = useRef<HTMLInputElement>(null)
  const runId = useRef(0)
  useEffect(() => () => {
    runId.current++
  }, [])
  const runOn = async (file: File, label: string): Promise<void> => {
    const id = ++runId.current
    setPhase('running')
    try {
      const { detectFile, formatLabel } = await import('../../apps/tassou/detect')
      const { detectCaps } = await import('../../apps/tassou/caps')
      const { matrixFor } = await import('../../apps/tassou/matrix')
      const det = await detectFile(file)
      if (id !== runId.current) return
      const caps = await detectCaps()
      const m = matrixFor(det, caps)
      if (det.status === 'unknown') {
        finish(onResult, 'file', label, 'unavailable', 'Format inconnu', 'Aucune cible proposée. Le fichier n’est pas reconnu par la détection de Tassou.')
      } else if (det.status === 'corrupt' || det.status === 'refused') {
        finish(onResult, 'file', label, 'unavailable', det.status === 'corrupt' ? 'Fichier corrompu ou illisible' : 'Format refusé', det.detail || 'Lecture impossible dans la limite de l’appli.')
      } else if (det.status === 'extension-mismatch') {
        const targets = m.targets.map((t) => t.label).join(', ') || 'aucune'
        finish(onResult, 'file', label, 'verified', `${formatLabel(det.format)} détecté malgré l’extension — cibles : ${targets}`, m.unavailable.length ? `Non disponibles ici : ${m.unavailable.join(', ')}` : undefined)
      } else {
        const targets = m.targets.map((t) => t.label).join(', ') || 'aucune'
        finish(onResult, 'file', label, m.targets.length ? 'verified' : 'to-check', `${formatLabel(det.format)} reconnu — cibles : ${targets}`, m.unavailable.length ? `Non disponibles ici : ${m.unavailable.join(', ')}` : 'Conversion possible selon la matrice Tassou.')
      }
      setPhase('done')
    } catch (e) {
      if (id !== runId.current) return
      finish(onResult, 'file', label, 'unavailable', 'Lecture impossible', (e as Error)?.message ? 'Fichier illisible dans la limite de lecture de l’appli.' : 'Fichier illisible.')
      setPhase('done')
    }
  }
  const runDemo = async (): Promise<void> => {
    const f = new File([DEMO_PNG as BlobPart], 'demo.png', { type: 'image/png' })
    await runOn(f, 'Fichier de démonstration embarqué (PNG)')
  }
  return (
    <div className="diag-test">
      <p>Le fichier de démonstration embarqué teste un parcours connu. Tu peux aussi choisir ton propre fichier — son nom et son contenu ne seront pas repris dans la fiche d’assistance.</p>
      <div className="diag-test-actions">
        <button type="button" className="db-btn" onClick={() => void runDemo()} disabled={phase === 'running'}>Tester le fichier de démonstration</button>
        <button type="button" className="db-btn" onClick={() => fileRef.current?.click()} disabled={phase === 'running'}>Choisir un fichier…</button>
        <input
          ref={fileRef}
          type="file"
          className="diag-hidden"
          aria-label="Choisir un fichier à tester"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void runOn(f, 'Fichier choisi par l’utilisateur')
            e.target.value = ''
          }}
        />
        <button type="button" className="db-btn" onClick={onClose}>Fermer le test</button>
      </div>
    </div>
  )
}

function SlowTest({ onResult, onClose }: Omit<Props, 'testId'>): JSX.Element {
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const toggle = (k: string): void => setChecks((c) => ({ ...c, [k]: !c[k] }))
  const all = ['zoom', 'orient', 'stockage', 'essai'].every((k) => checks[k])
  return (
    <div className="diag-test">
      <p>Vérifications courtes pour orienter — aucun score de performance global ni conclusion sur le matériel.</p>
      <fieldset className="diag-checks">
        <label><input type="checkbox" checked={!!checks.zoom} onChange={() => toggle('zoom')} /> Zoom de la page revenu à 100 %, onglet rouvert (écarte un débordement d’affichage)</label>
        <label><input type="checkbox" checked={!!checks.orient} onChange={() => toggle('orient')} /> Orientation portrait/paysage testée</label>
        <label><input type="checkbox" checked={!!checks.stockage} onChange={() => toggle('stockage')} /> Stockage local accessible (catégorie « Stockage local » ci-dessus)</label>
        <label><input type="checkbox" checked={!!checks.essai} onChange={() => toggle('essai')} /> Essai réalisé avec un petit projet / petit fichier pour comparer</label>
      </fieldset>
      <div className="diag-test-actions">
        <button
          type="button"
          className="db-btn"
          onClick={() => {
            finish(onResult, 'slow', 'Lenteur / affichage — vérifications', all ? 'verified' : 'to-check', all ? 'Les 4 vérifications sont cochées' : 'Vérifications partielles', 'Pour une appli lente avec un dossier précis, compare avec un petit exemple. Où observes-tu le symptôme exactement ?')
          }}
        >
          Enregistrer le résultat
        </button>
        <button type="button" className="db-btn" onClick={onClose}>Fermer le test</button>
      </div>
    </div>
  )
}

export default function GuidedTest({ testId, onResult, onClose }: Props): JSX.Element {
  const def = GUIDED_TESTS.find((t) => t.id === testId)
  const common = { onResult, onClose }
  return (
    <div className="diag-guided" role="group" aria-label={def?.symptom ?? 'Test guidé'}>
      <h4>{def?.symptom ?? testId}</h4>
      {def && <p className="diag-hint">{def.hint}</p>}
      {testId === 'storage' && <StorageTest {...common} />}
      {testId === 'audio' && <AudioTest {...common} />}
      {testId === 'micro' && <MicroTest {...common} />}
      {testId === 'camera' && <CameraTest {...common} />}
      {testId === 'pointer' && <PointerTest {...common} />}
      {testId === 'file' && <FileTest {...common} />}
      {testId === 'slow' && <SlowTest {...common} />}
      {!GUIDED_TESTS.some((t) => t.id === testId) && <p className="diag-hint">Test inconnu.</p>}
    </div>
  )
}

export { STATUS_LABELS }
