import { useRef, useState } from 'react'
import { MED_KINDS, dayKey } from '../logic'
import { uid, type SrMedEvent } from '../store'

interface Props {
  animalId: string
  initial?: SrMedEvent | null
  onSave: (e: SrMedEvent, files: File[]) => void
  onCancel: () => void
}

export default function MedEventForm({ animalId, initial, onSave, onCancel }: Props): JSX.Element {
  const [at, setAt] = useState(initial ? dayKey(new Date(initial.at)) : dayKey())
  const [kind, setKind] = useState<SrMedEvent['kind']>(initial?.kind ?? 'visite')
  const [motive, setMotive] = useState(initial?.motive ?? '')
  const [clinic, setClinic] = useState(initial?.clinic ?? '')
  const [result, setResult] = useState(initial?.result ?? '')
  const [prescription, setPrescription] = useState(initial?.prescription ?? '')
  const [weight, setWeight] = useState(initial?.weightMeasured !== undefined ? String(initial.weightMeasured) : '')
  const [nextAppt, setNextAppt] = useState(initial?.nextAppt ? dayKey(new Date(initial.nextAppt)) : '')
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const onFiles = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const list = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (list.length) setFiles((f) => [...f, ...list])
  }

  const save = (): void => {
    const atV = at ? new Date(`${at}T12:00:00`).getTime() : Date.now()
    if (!Number.isFinite(atV)) {
      setErr('Date invalide')
      return
    }
    const w = weight.trim() ? Number(weight.replace(',', '.')) : undefined
    if (w !== undefined && !Number.isFinite(w)) {
      setErr('Poids invalide')
      return
    }
    onSave(
      {
        id: initial?.id ?? uid(),
        animalId,
        at: atV,
        kind,
        motive: motive.trim() || undefined,
        clinic: clinic.trim() || undefined,
        result: result.trim() || undefined,
        prescription: prescription.trim() || undefined,
        weightMeasured: w,
        nextAppt: nextAppt ? new Date(`${nextAppt}T12:00:00`).getTime() : undefined
      },
      files
    )
  }

  return (
    <div className="sr-pop sr-form" data-pop="srevent" role="dialog" aria-label={initial ? `Éditer l’événement ${initial.motive ?? initial.kind}` : 'Nouvel événement médical'}>
      <h3 className="sr-pop-title">🩺 {initial ? `Éditer : ${initial.motive ?? initial.kind}` : 'Nouvel événement médical'}</h3>
      <div className="sr-form-grid">
        <label className="sr-f-lbl">
          Date
          <input className="sr-input" aria-label="Date de l’événement" type="date" value={at} onChange={(e) => setAt(e.target.value)} />
        </label>
        <label className="sr-f-lbl">
          Type
          <select className="sr-input" aria-label="Type d’événement" value={kind} onChange={(e) => setKind(e.target.value as SrMedEvent['kind'])}>
            {MED_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="sr-f-lbl sr-f-wide">
          Motif
          <input className="sr-input" aria-label="Motif de la visite" value={motive} onChange={(e) => setMotive(e.target.value)} placeholder="ex. contrôle annuel, boiterie…" />
        </label>
        <label className="sr-f-lbl">
          Clinique / soigneur
          <input className="sr-input" aria-label="Clinique ou soigneur" value={clinic} onChange={(e) => setClinic(e.target.value)} />
        </label>
        <label className="sr-f-lbl sr-f-wide">
          Diagnostic ou résultat
          <input className="sr-input" aria-label="Diagnostic ou résultat" value={result} onChange={(e) => setResult(e.target.value)} />
        </label>
        <label className="sr-f-lbl sr-f-wide">
          Prescription
          <input className="sr-input" aria-label="Prescription" value={prescription} onChange={(e) => setPrescription(e.target.value)} placeholder="ordonnance, soins…" />
        </label>
        <label className="sr-f-lbl">
          Poids mesuré (kg)
          <input className="sr-input" aria-label="Poids mesuré en kg" type="text" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </label>
        <label className="sr-f-lbl">
          Prochain rendez-vous
          <input className="sr-input" aria-label="Prochain rendez-vous (date)" type="date" value={nextAppt} onChange={(e) => setNextAppt(e.target.value)} />
        </label>
        <div className="sr-f-lbl sr-f-wide">
          Pièces jointes (PDF ou image, 8 Mo max chacune)
          <input ref={fileRef} type="file" multiple accept="image/*,application/pdf" aria-label="Ajouter une pièce jointe" className="sr-file-hidden" onChange={onFiles} />
          <button type="button" className="sr-btn" onClick={() => fileRef.current?.click()}>
            📎 Ajouter une pièce jointe
          </button>
          {files.length > 0 && (
            <ul className="sr-list">
              {files.map((f, i) => (
                <li key={i} className="sr-measure-line">
                  <span>📄 {f.name}</span>
                  <button type="button" className="sr-btn sr-mini sr-link-del" aria-label={`Retirer la pièce jointe ${f.name}`} onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {err && <p className="sr-err">{err}</p>}
      <div className="sr-pop-actions">
        <button type="button" className="sr-btn primary" aria-label={initial ? 'Enregistrer les modifications' : 'Créer l’événement'} onClick={save}>
          {initial ? 'Enregistrer' : 'Créer'}
        </button>
        <button type="button" className="sr-btn" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  )
}
