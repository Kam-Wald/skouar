import { useState } from 'react'
import { notify } from '../../shared/notify'
import { applySilenceCut, detectSilences, DEFAULT_SILENCE, type SilenceZone } from './silences'
import type { AudioItem, Project } from './model'
import type { MediaRow } from './store'

interface Props {
  project: Project
  item: AudioItem
  media: MediaRow | undefined
  urlOf: (id: string) => string
  onApply: (p: Project) => Promise<void>
  onClose: () => void
}

/** Nettoyage assisté des silences d'une piste audio (V2b). */
export default function SilencePanel({ project, item, media, urlOf, onApply, onClose }: Props): JSX.Element {
  const [params, setParams] = useState(DEFAULT_SILENCE)
  const [zones, setZones] = useState<SilenceZone[] | null>(null)
  const [excluded, setExcluded] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState<number | null>(null)
  const audioRef = useState(() => ({ el: null as HTMLAudioElement | null }))[0]

  const analyze = async (): Promise<void> => {
    if (!media) return
    setBusy(true)
    try {
      const buf = await (await fetch(urlOf(media.id))).arrayBuffer()
      const ctx = new OfflineAudioContext(1, 1, 44100)
      const audioBuf = await ctx.decodeAudioData(buf)
      setZones(detectSilences(audioBuf, params))
      setExcluded(new Set())
    } catch {
      notify('Analyse impossible (audio illisible)')
    } finally {
      setBusy(false)
    }
  }

  const listen = (z: SilenceZone, i: number): void => {
    if (!media) return
    if (listening === i) { audioRef.el?.pause(); setListening(null); return }
    audioRef.el?.pause()
    const el = new Audio(urlOf(media.id))
    audioRef.el = el
    el.currentTime = z.start
    void el.play().catch(() => {})
    const stopAt = (z.end - z.start) * 1000
    setTimeout(() => { el.pause(); setListening(null) }, stopAt)
    setListening(i)
  }

  const apply = async (): Promise<void> => {
    if (!zones) return
    const cuts = zones.filter((_, i) => !excluded.has(i))
    const next = applySilenceCut(project, item.id, cuts)
    if (!next) { notify('Aucune coupe à appliquer'); return }
    await onApply(next)
    notify(`Silences retirés : ${cuts.reduce((a, z) => a + (z.end - z.start), 0).toFixed(1)} s`)
    onClose()
  }

  const totalCut = zones?.filter((_, i) => !excluded.has(i)).reduce((a, z) => a + (z.end - z.start), 0) ?? 0

  return (
    <div className="ck-pop-backdrop">
      <div className="ck-pop tf-silence" role="dialog" aria-label="Repérer les silences" data-pop="tf-silence">
        <h3>Repérer les silences — {media?.name ?? 'piste'}</h3>
        <div className="tf-silence-params">
          <label>Seuil <input type="range" min={-60} max={-25} step={1} value={params.thresholdDb}
            onChange={(e) => setParams({ ...params, thresholdDb: Number(e.target.value) })} aria-label="Seuil en dB" /> {params.thresholdDb} dB</label>
          <label>Durée min <input type="range" min={0.2} max={2} step={0.1} value={params.minDur}
            onChange={(e) => setParams({ ...params, minDur: Number(e.target.value) })} aria-label="Durée minimale de pause" /> {params.minDur} s</label>
          <button type="button" className="db-btn" onClick={() => void analyze()} disabled={busy}>{busy ? 'Analyse…' : 'Analyser'}</button>
        </div>
        {zones && (
          <>
            <p role="status">{zones.length} pause(s) détectée(s) — {totalCut.toFixed(1)} s retirées si appliquées.</p>
            <ul className="tf-silence-list">
              {zones.map((z, i) => (
                <li key={i}>
                  <label><input type="checkbox" checked={!excluded.has(i)} onChange={(e) => setExcluded((prev) => {
                    const next = new Set(prev)
                    if (e.target.checked) next.delete(i); else next.add(i)
                    return next
                  })} /> garder</label>
                  <span>{z.start.toFixed(2)}s → {z.end.toFixed(2)}s ({(z.end - z.start).toFixed(2)}s)</span>
                  <button type="button" className="db-btn" onClick={() => listen(z, i)} aria-label={`Écouter la zone ${i + 1}`}>{listening === i ? '■' : '▶'}</button>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="ck-pop-actions">
          <button type="button" className="db-btn" onClick={onClose}>Fermer</button>
          <button type="button" className="db-btn primary" disabled={!zones || !zones.length || busy} onClick={() => void apply()}>Appliquer les coupes</button>
        </div>
      </div>
    </div>
  )
}
