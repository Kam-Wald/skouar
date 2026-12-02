import { useMemo, useState } from 'react'
import { fmtTime } from './model'
import { centerExtract, mixPreview, previewWindow, type SoloMode } from './separate'
import { montageDuration, renderMontage, type EditSegment, type EditState } from './edit'
import type { Marker } from './model'
import { uid } from '../../shared/db'
import { pcmToBuffer } from './audioBuffer'
import { encodeWav } from '../tassou/audio'
import { saveSource } from './store'

const PREVIEW_SECONDS = 60

interface SeparatePanelProps {
  projectId: string
  edit: EditState
  srcs: Map<string, Float32Array[]>
  sampleRate: number
  readOnly: boolean
  onApply: (segments: EditSegment[], markers: Marker[], added?: Map<string, Float32Array[]>) => void
  onPreview: (channels: Float32Array[] | null, label: string) => void
  onPlayAt: (t: number) => void
}

export default function SeparatePanel({ projectId, edit, srcs, sampleRate, readOnly, onApply, onPreview, onPlayAt }: SeparatePanelProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<SoloMode>('original')
  const [applied, setApplied] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const montage = useMemo(() => renderMontage(edit, (id) => srcs.get(id), sampleRate), [edit, srcs, sampleRate])
  const dur = montageDuration(edit.segments)
  const stereo = montage.channels.length >= 2

  const sep = useMemo(() => {
    if (!open || !stereo) return null
    return centerExtract(previewWindow(montage.channels, sampleRate, PREVIEW_SECONDS))
  }, [open, stereo, montage, sampleRate])

  const listen = (m: SoloMode): void => {
    setMode(m)
    if (!sep) return
    const win = previewWindow(montage.channels, sampleRate, PREVIEW_SECONDS)
    onPreview(mixPreview(win, sep.voice, sep.accomp, m), `Séparation — ${labelOf(m)}`)
  }

  const mkSource = async (channels: Float32Array[], name: string): Promise<{ sid: string; added: Map<string, Float32Array[]> }> => {
    const blob = encodeWav(pcmToBuffer(channels, sampleRate))
    const sid = uid()
    await saveSource(projectId, { id: sid, name, mime: 'audio/wav', size: blob.size, blob })
    return { sid, added: new Map([[sid, channels]]) }
  }

  const commit = async (kind: 'voice' | 'accomp' | 'both'): Promise<void> => {
    if (!stereo || busy) return
    setBusy(true)
    try {
      const full = centerExtract(montage.channels)
      if (!full) return
      if (kind === 'both') {
        const v = await mkSource(full.voice, 'voix.wav')
        const a = await mkSource(full.accomp, 'accompagnement.wav')
        const seg = (sid: string): EditSegment => ({ id: uid(), sourceId: sid, start: 0, duration: full.frames / sampleRate })
        const added = new Map([...v.added, ...a.added])
        onApply([...edit.segments, seg(v.sid), seg(a.sid)], edit.markers, added)
        setApplied('Les deux pistes « voix » et « accompagnement » ont été ajoutées à la fin du montage — annulable (Ctrl+Z). La piste originale est conservée.')
      } else {
        const ch = kind === 'voice' ? full.voice : full.accomp
        const s = await mkSource(ch, kind === 'voice' ? 'voix seule.wav' : 'sans voix.wav')
        const seg: EditSegment = { id: uid(), sourceId: s.sid, start: 0, duration: full.frames / sampleRate }
        onApply([seg], edit.markers, s.added)
        setApplied(kind === 'voice' ? 'Le montage ne contient plus que la voix — annulable (Ctrl+Z).' : 'La voix a été retirée du montage — annulable (Ctrl+Z).')
      }
      onPreview(null, '')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="kl-silence">
      <button type="button" className="kl-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        🎤 Séparer la voix {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="kl-silence-body">
          <p className="kl-hint" role="status">
            Module ML de séparation : <strong>Indisponible sur cet appareil</strong> — aucun modèle à 2 sorties n’a encore passé les mesures réelles de
            qualité, mémoire et compatibilité dans cette version. Aucun fichier audio n’est transmis, y compris pendant une préparation.
          </p>
          {!stereo ? (
            <p className="kl-rec-warn" role="alert">
              Source mono : la séparation voix/accompagnement est indisponible (l’extraction du canal central exige une source stéréo).
            </p>
          ) : (
            <>
              <p className="kl-hint">
                Extraction locale du canal central (stéréo) — aperçu limité à {Math.min(PREVIEW_SECONDS, dur).toFixed(0)} s. Des traces de chant non centré, de
                réverbération ou d’instruments centraux peuvent rester.
              </p>
              <div className="kl-exp-actions" role="group" aria-label="Écouter les sorties">
                {(['original', 'voice', 'accomp', 'mix'] as SoloMode[]).map((m) => (
                  <button key={m} type="button" className={`kl-btn${mode === m ? ' primary' : ''}`} onClick={() => listen(m)}>
                    {labelOf(m)}
                  </button>
                ))}
                <button type="button" className="kl-mini" onClick={() => onPlayAt(0)}>
                  ▶ depuis le début
                </button>
              </div>
              <div className="kl-exp-actions">
                <button type="button" className="kl-btn primary" disabled={readOnly || busy} onClick={() => void commit('voice')}>
                  🎤 Garder la voix
                </button>
                <button type="button" className="kl-btn" disabled={readOnly || busy} onClick={() => void commit('accomp')}>
                  🎸 Retirer la voix
                </button>
                <button type="button" className="kl-btn" disabled={readOnly || busy} onClick={() => void commit('both')}>
                  ➕ Ajouter les deux pistes
                </button>
              </div>
              {applied && <p className="kl-hint" role="status">{applied}</p>}
            </>
          )}
        </div>
      )}
    </section>
  )
}

function labelOf(m: SoloMode): string {
  return m === 'original' ? '▶ Original' : m === 'voice' ? '🎤 Voix seule' : m === 'accomp' ? '🎸 Accompagnement seul' : '🔀 Les deux'
}
