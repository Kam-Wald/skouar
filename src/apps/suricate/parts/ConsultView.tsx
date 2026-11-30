import { useMemo, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { DAY, consultPdfLines, dayKey } from '../logic'
import { buildPdf, downloadPdf, safeFileName } from '../../skrid/pdf'
import type { SrData } from '../data'

interface Props {
  data: SrData
  animalId: string
  onClose: () => void
}

const PERIOD_CHOICES = [
  { days: 30, label: '30 derniers jours' },
  { days: 90, label: '90 derniers jours' },
  { days: 180, label: '6 derniers mois' },
  { days: 365, label: '1 an' }
]

export default function ConsultView({ data, animalId, onClose }: Props): JSX.Element {
  const animal = data.animals.find((a) => a.id === animalId) ?? null
  const now = Date.now()
  const [days, setDays] = useState(90)
  const [note, setNote] = useState('')
  const [fileIds, setFileIds] = useState<Set<string>>(() => new Set(data.files.filter((f) => f.animalId === animalId && f.at >= now - 30 * DAY).map((f) => f.id)))
  useDismiss('srconsult', true, onClose)

  const recentFiles = useMemo(() => data.files.filter((f) => f.animalId === animalId && f.at >= now - 30 * DAY).sort((a, b) => b.at - a.at), [data.files, animalId, now])

  const lines = useMemo(
    () =>
      animal
        ? consultPdfLines(animal, data, { days, contextNote: note, fileIds: Array.from(fileIds) }, now)
        : [],
    [animal, data, days, note, fileIds, now]
  )

  if (!animal) return <></>

  const toggleFile = (id: string): void => {
    setFileIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const exportPdf = (): void => {
    const bytes = buildPdf(lines, { format: 'a4', font: 'sans', bottomNum: true, footerText: `Consultation de ${animal.name} — Skouar` })
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    downloadPdf(bytes, `consultation-${safeFileName(animal.name)}-${stamp}.pdf`)
    notify(`Consultation de ${animal.name} exportée en PDF 🩺`)
  }

  return (
    <div className="sr-pop sr-consult" data-pop="srconsult" role="dialog" aria-label={`Préparer la consultation pour ${animal.name}`}>
      <h3 className="sr-pop-title">🩺 Consultation — {animal.name}</h3>
      <p className="sr-hint">L’aperçu ci-dessous est éditable (période, note de contexte, pièces jointes) avant l’export PDF.</p>
      <div className="sr-form-grid">
        <label className="sr-f-lbl">
          Période couverte
          <select className="sr-input" aria-label="Période couverte par la consultation" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {PERIOD_CHOICES.map((p) => (
              <option key={p.days} value={p.days}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="sr-f-lbl sr-f-wide">
          Note de contexte pour le soigneur
          <textarea className="sr-input sr-textarea" aria-label="Note de contexte pour le soigneur" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. toux le matin depuis 3 jours, appétit diminué…" />
        </label>
      </div>
      {recentFiles.length > 0 && (
        <fieldset className="sr-consult-files">
          <legend className="sr-f-lbl">Pièces jointes récentes à inclure (30 j)</legend>
          {recentFiles.map((f) => (
            <label key={f.id} className="sr-check">
              <input type="checkbox" aria-label={`Inclure la pièce jointe ${f.name}`} checked={fileIds.has(f.id)} onChange={() => toggleFile(f.id)} />
              {f.kind === 'pdf' ? '📕' : '🖼'} {f.name} <span className="sr-hint">· {dayKey(new Date(f.at))}</span>{' '}
              <a href={f.data} download={f.name} aria-label={`Télécharger ${f.name}`} className="sr-link">
                télécharger
              </a>
            </label>
          ))}
        </fieldset>
      )}
      <div className="sr-consult-preview" aria-label="Aperçu du document de consultation">
        {lines.map((l, i) => (
          <p key={i} style={{ fontWeight: l.font === 2 ? 700 : 400, fontSize: l.size >= 15 ? 14 : 12, margin: '2px 0' }}>
            {l.text}
          </p>
        ))}
      </div>
      <div className="sr-pop-actions">
        <button type="button" className="sr-btn primary" aria-label={`Exporter la consultation de ${animal.name} (PDF)`} onClick={exportPdf}>
          📄 Exporter la consultation (PDF)
        </button>
        <button type="button" className="sr-btn" aria-label="Fermer la préparation de consultation" onClick={onClose}>
          Fermer
        </button>
      </div>
    </div>
  )
}
