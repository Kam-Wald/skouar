import { sendBlobToTrameflash } from '../../shared/handoff'
import { useMemo, useState } from 'react'
import { encodeMp3, encodeWav } from '../tassou/audio'
import type { Caps } from '../tassou/matrix'
import { zipFiles, blobToU8 } from '../../shared/zip'
import { notify } from '../../shared/notify'
import { fmtTime, type SaveState } from './model'
import { estimateWavBytes, markerExcerpts, renderMontage, uniqueFileNames, type EditState, type Selection } from './edit'
import { pcmToBuffer } from './audioBuffer'

interface ExportDialogProps {
  projectName: string
  edit: EditState
  sources: Map<string, Float32Array[]>
  sampleRate: number
  channels: number
  sel: Selection | null
  mp3Ok: boolean
  saveState: SaveState
  onClose: () => void
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

const safeName = (s: string): string => s.replace(/[\\/:*?"<>|]/g, '_').trim() || 'montage'

export default function ExportDialog({ projectName, edit, sources, sampleRate, channels, sel, mp3Ok, onClose }: ExportDialogProps) {
  const dur = useMemo(() => edit.segments.reduce((a, s) => a + s.duration, 0), [edit.segments])
  const whole = useMemo(() => renderMontage(edit, (id) => sources.get(id), sampleRate), [edit, sources, sampleRate])
  const selRender = useMemo(
    () => (sel ? renderMontage(edit, (id) => sources.get(id), sampleRate, sel) : null),
    [edit, sources, sampleRate, sel]
  )
  const excerpts = useMemo(() => markerExcerpts(edit.markers, dur), [edit.markers, dur])
  const [names, setNames] = useState<string[]>(() => excerpts.map((e, i) => `${i + 1} — ${e.label}`))
  const [busy, setBusy] = useState(false)

  const doWav = async (r: { channels: Float32Array[]; frames: number } | null, name: string): Promise<void> => {
    if (!r || !r.frames) {
      notify('Rien à exporter sur cette plage')
      return
    }
    const buf = pcmToBuffer(r.channels, sampleRate)
    downloadBlob(encodeWav(buf), name)
    notify(`Export WAV téléchargé — ${fmtTime(r.frames / sampleRate)}`)
    const r2 = await sendBlobToTrameflash(encodeWav(pcmToBuffer(r.channels, sampleRate)), name, 'klevet')
    notify(r2.stored ? 'Aussi envoyé dans la boîte de réception de Trameflash 🎬' : 'WAV téléchargé — importe-le dans Trameflash (trop lourd)')
  }

  const doMp3 = async (): Promise<void> => {
    if (!mp3Ok) return
    setBusy(true)
    try {
      const buf = pcmToBuffer(whole.channels, sampleRate)
      const blob = await encodeMp3(buf, 192, { mp3Encode: true } as Caps)
      downloadBlob(blob, `${safeName(projectName)}.mp3`)
      notify('Export MP3 téléchargé')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Export MP3 impossible')
    } finally {
      setBusy(false)
    }
  }

  const exportExcerpt = (i: number): void => {
    const ex = excerpts[i]
    if (!ex) return
    const r = renderMontage(edit, (id) => sources.get(id), sampleRate, { start: ex.start, end: ex.end })
    const fileNames = uniqueFileNames(names, 'wav')
    doWav(r, fileNames[i])
  }

  const exportAllZip = async (): Promise<void> => {
    if (!excerpts.length) return
    setBusy(true)
    try {
      const fileNames = uniqueFileNames(names, 'wav')
      const entries: { name: string; data: Uint8Array }[] = []
      for (let i = 0; i < excerpts.length; i++) {
        const ex = excerpts[i]
        const r = renderMontage(edit, (id) => sources.get(id), sampleRate, { start: ex.start, end: ex.end })
        const buf = pcmToBuffer(r.channels, sampleRate)
        const blob = encodeWav(buf)
        entries.push({ name: fileNames[i], data: await blobToU8(blob) })
      }
      downloadBlob(await zipFiles(entries), `${safeName(projectName)} — extraits.zip`)
      notify(`${entries.length} extraits exportés en ZIP`)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Export ZIP impossible')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="kl-modal-back" role="dialog" aria-modal="true" aria-label="Exporter le montage">
      <div className="kl-modal">
        <h3 className="kl-modal-title">⬇ Exporter — {projectName}</h3>
        <section className="kl-exp-block">
          <h4>Montage entier</h4>
          <p className="kl-hint">
            Durée {fmtTime(dur)} · {channels} canal{channels > 1 ? 'aux' : ''} · WAV estimé{' '}
            {(estimateWavBytes(whole.frames, channels) / 1048576).toFixed(2)} Mo{whole.peak > 1 ? ' · ⚠ saturation détectée (pic > 0 dBFS)' : ''}
          </p>
          <div className="kl-exp-actions">
            <button type="button" className="kl-btn primary" onClick={() => doWav(whole, `${safeName(projectName)}.wav`)}>
              WAV (PCM 16 bits)
            </button>
            {mp3Ok && (
              <button type="button" className="kl-btn" disabled={busy} onClick={() => void doMp3()}>
                MP3 192 kb/s
              </button>
            )}
          </div>
        </section>
        {selRender && sel && (
          <section className="kl-exp-block">
            <h4>Sélection ({fmtTime(sel.start)} → {fmtTime(sel.end)})</h4>
            <p className="kl-hint">
              Durée {fmtTime(selRender.frames / sampleRate)} · WAV estimé{' '}
              {(estimateWavBytes(selRender.frames, channels) / 1048576).toFixed(2)} Mo
              {selRender.peak > 1 ? ' · ⚠ saturation détectée' : ''}
            </p>
            <div className="kl-exp-actions">
              <button type="button" className="kl-btn" onClick={() => doWav(selRender, `${safeName(projectName)} — extrait.wav`)}>
                WAV de la sélection
              </button>
            </div>
          </section>
        )}
        <section className="kl-exp-block">
          <h4>Extraits délimités par les marqueurs ({excerpts.length})</h4>
          {excerpts.length < 2 ? (
            <p className="kl-hint">Il faut au moins deux marqueurs pour découper des extraits.</p>
          ) : (
            <>
              <ul className="kl-exp-list">
                {excerpts.map((ex, i) => (
                  <li key={i} className="kl-exp-row">
                    <input
                      className="kl-input"
                      value={names[i] ?? ''}
                      aria-label={`Nom de l’extrait ${i + 1}`}
                      onChange={(e) => setNames((ns) => ns.map((n, k) => (k === i ? e.target.value : n)))}
                    />
                    <span className="kl-hint">
                      {fmtTime(ex.start)} → {fmtTime(ex.end)}
                    </span>
                    <button type="button" className="kl-btn" onClick={() => exportExcerpt(i)}>
                      ⬇ WAV
                    </button>
                  </li>
                ))}
              </ul>
              <div className="kl-exp-actions">
                <button type="button" className="kl-btn primary" disabled={busy} onClick={() => void exportAllZip()}>
                  ⬇ Tout télécharger (ZIP)
                </button>
              </div>
            </>
          )}
        </section>
        <button type="button" className="kl-btn" onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  )
}
