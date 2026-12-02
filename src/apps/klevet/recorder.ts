import { recordBudgetReached, recordBudgetWarning, type Marker } from './model'

export interface RecordingResult {
  buffer: AudioBuffer
  markers: Marker[]
  frames: number
}

export interface RecHandle {
  /** niveau RMS courant (0..1) pour le vu-mètre */
  onLevel: (cb: (rms: number) => void) => void
  /** ajoute un marqueur à la position courante de la prise */
  addMarker: (label: string) => Marker
  listMarkers: () => Marker[]
  pause: () => void
  resume: () => void
  isPaused: () => boolean
  /** durée écoulée en secondes */
  elapsed: () => number
  /** arrête la capture, libère le micro et renvoie le PCM enregistré */
  stop: () => Promise<RecordingResult>
  /** libère le micro sans rien renvoyer (fermeture du parcours) */
  release: () => void
  budgetWarning: () => boolean
  budgetReached: () => boolean
}

/** Nom du périphérique micro choisi, quand le navigateur l'expose (après autorisation). */
export async function micLabel(): Promise<string | null> {
  try {
    const devs = await navigator.mediaDevices.enumerateDevices()
    const input = devs.find((d) => d.kind === 'audioinput' && d.deviceId)
    return input?.label || null
  } catch {
    return null
  }
}

export async function startRecording(): Promise<RecHandle> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Micro indisponible sur cet appareil')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) {
    for (const t of stream.getTracks()) t.stop()
    throw new Error('Web Audio indisponible sur cet appareil')
  }
  const ctx = new Ctx()
  const source = ctx.createMediaStreamSource(stream)
  const channels = Math.min(2, ctx.destination.channelCount || 2)
  // ScriptProcessor : simple et encore supporté partout ; le buffer est accumulé en mémoire.
  const node = ctx.createScriptProcessor(4096, channels, channels)
  const mute = ctx.createGain()
  mute.gain.value = 0
  source.connect(node)
  node.connect(mute)
  mute.connect(ctx.destination)

  const chunks: Float32Array[][] = Array.from({ length: channels }, () => [])
  let frames = 0
  let paused = false
  let levelCb: ((rms: number) => void) | null = null
  let markers: Marker[] = []
  let markerSeq = 0
  const t0 = performance.now()

  node.onaudioprocess = (e) => {
    let sum = 0
    let count = 0
    for (let c = 0; c < channels; c++) {
      const data = e.inputBuffer.getChannelData(c)
      sum += data.reduce((a, v) => a + v * v, 0)
      count += data.length
      if (!paused) chunks[c].push(data.slice())
    }
    if (count > 0 && levelCb) levelCb(Math.sqrt(sum / count))
    if (!paused) frames += e.inputBuffer.length
  }

  let released = false
  const cleanup = (): void => {
    if (released) return
    released = true
    node.onaudioprocess = null
    try {
      source.disconnect()
      node.disconnect()
      mute.disconnect()
    } catch {
      // ignore
    }
    for (const t of stream.getTracks()) t.stop()
    void ctx.close().catch(() => {})
  }

  return {
    onLevel: (cb) => {
      levelCb = cb
    },
    addMarker: (label) => {
      const m: Marker = { id: `mk${++markerSeq}-${Date.now().toString(36)}`, label: label.trim() || `Marque ${markerSeq + 1}`, t: (performance.now() - t0) / 1000, sourceT: (performance.now() - t0) / 1000 }
      markers.push(m)
      return m
    },
    listMarkers: () => markers.slice(),
    pause: () => {
      paused = true
    },
    resume: () => {
      paused = false
    },
    isPaused: () => paused,
    elapsed: () => (performance.now() - t0) / 1000,
    stop: async () => {
      const rate = ctx.sampleRate
      const len = frames
      const buffer = ctx.createBuffer(channels, Math.max(1, len), rate)
      for (let c = 0; c < channels; c++) {
        const out = buffer.getChannelData(c)
        let o = 0
        for (const ch of chunks[c]) {
          if (o >= len) break
          const n = Math.min(ch.length, len - o)
          out.set(ch.subarray(0, n), o)
          o += n
        }
      }
      cleanup()
      return { buffer, markers: markers.slice(), frames: len }
    },
    release: () => cleanup(),
    budgetWarning: () => recordBudgetWarning(frames, channels),
    budgetReached: () => recordBudgetReached(frames, channels)
  }
}
