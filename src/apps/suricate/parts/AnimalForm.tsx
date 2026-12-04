import { useEffect, useRef, useState } from 'react'
import { useDismiss } from '../../../shared/useDismiss'
import { SPECIES } from '../logic'
import { fileToDataUrlResized } from '../media'
import { uid, type SrAnimal } from '../store'

interface Props {
  initial?: SrAnimal | null
  onSave: (a: SrAnimal) => Promise<void>
  onCancel: () => void
}

export default function AnimalForm({ initial, onSave, onCancel }: Props): JSX.Element {
  const [id] = useState(() => initial?.id ?? uid())
  const [createdAt] = useState(() => initial?.createdAt ?? Date.now())
  const [name, setName] = useState(initial?.name ?? '')
  const [photo, setPhoto] = useState(initial?.photo ?? '')
  const [species, setSpecies] = useState(initial?.species ?? 'chat')
  const [breed, setBreed] = useState(initial?.breed ?? '')
  const [birth, setBirth] = useState(initial?.birth ?? '')
  const [refWeight, setRefWeight] = useState(initial?.refWeight !== undefined ? String(initial.refWeight) : '')
  const [summary, setSummary] = useState(initial?.summary ?? '')
  const [sudden, setSudden] = useState(String(initial?.alertConfig?.suddenLossPct ?? 5))
  const [cumul, setCumul] = useState(String(initial?.alertConfig?.cumulativeLossPct ?? 10))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const photoRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const dialogTitle = initial ? `Éditer ${initial.name}` : 'Nouveau compagnon'
  useDismiss('sranimal', true, () => { if (!busy) onCancel() })
  useEffect(() => {
    const opener = document.activeElement
    nameRef.current?.focus()
    return () => { if (opener instanceof HTMLElement) opener.focus() }
  }, [])

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    try {
      setPhoto(await fileToDataUrlResized(f))
      setErr('')
    } catch (err2) {
      setErr(String(err2 instanceof Error ? err2.message : err2))
    }
    setBusy(false)
  }

  const save = async (): Promise<void> => {
    const n = name.trim()
    if (!n) {
      setErr('Le nom est obligatoire')
      return
    }
    const rw = refWeight.trim() ? Number(refWeight.replace(',', '.')) : undefined
    setBusy(true)
    setErr('')
    try {
      await onSave({
        id,
        name: n,
        photo: photo || undefined,
        species,
        breed: breed.trim() || undefined,
        birth: birth || undefined,
        refWeight: rw !== undefined && Number.isFinite(rw) && rw > 0 ? rw : undefined,
        summary: summary.trim() || undefined,
        alertConfig: { suddenLossPct: Number(sudden) || 5, cumulativeLossPct: Number(cumul) || 10 },
        customKinds: initial?.customKinds,
        createdAt
      })
    } catch {
      setErr('Impossible d’enregistrer le compagnon. Réessaie.')
      setBusy(false)
    }
  }

  return (
    <div className="modal-overlay sr-animal-overlay">
      <form className="modal skouar-form-dialog sr-animal-dialog" data-pop="sranimal" role="dialog" aria-modal="true" aria-label={dialogTitle}
        onSubmit={(event) => { event.preventDefault(); if (!busy) void save() }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('input:not([type="file"]):not(:disabled), select:not(:disabled), button:not(:disabled)'))
          const first = controls[0]
          const last = controls.at(-1)
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
          if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
        }}>
        <header className="modal-head">
          <h2>{dialogTitle}</h2>
          <button type="button" className="sr-btn ghost" aria-label="Fermer" disabled={busy} onClick={onCancel}>×</button>
        </header>
        <div className="sr-form-grid">
          <label className="sr-f-lbl">
            Nom *
            <input className="sr-input" ref={nameRef} aria-label="Nom du compagnon" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="sr-f-lbl">
            Photo
            <input ref={photoRef} type="file" accept="image/*" aria-label="Photo du compagnon" className="sr-file-hidden" onChange={(e) => void onPhoto(e)} />
            <button type="button" className="sr-btn" onClick={() => photoRef.current?.click()}>
              {photo ? '📷 Changer la photo' : '📷 Ajouter une photo'}
            </button>
          </label>
          {photo && <img src={photo} alt="" className="sr-form-ph" />}
          <label className="sr-f-lbl">
            Espèce
            <select className="sr-input" aria-label="Espèce" value={species} onChange={(e) => setSpecies(e.target.value)}>
              {SPECIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="sr-f-lbl">
            Race
            <input className="sr-input" aria-label="Race" value={breed} onChange={(e) => setBreed(e.target.value)} />
          </label>
          <label className="sr-f-lbl">
            Date de naissance
            <input className="sr-input" aria-label="Date de naissance" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} />
          </label>
          <label className="sr-f-lbl">
            Poids de référence (kg)
            <input className="sr-input" aria-label="Poids de référence en kg" type="text" inputMode="decimal" value={refWeight} onChange={(e) => setRefWeight(e.target.value)} />
          </label>
          <label className="sr-f-lbl sr-f-wide">
            Particularités (résumé en une ligne)
            <input className="sr-input" aria-label="Résumé des particularités" placeholder="ex. allergique au poulet, craintif" value={summary} onChange={(e) => setSummary(e.target.value)} />
          </label>
          <label className="sr-f-lbl">
            Seuil perte brutale (%)
            <input className="sr-input" aria-label="Seuil de perte brutale en pourcent" type="text" inputMode="decimal" value={sudden} onChange={(e) => setSudden(e.target.value)} />
          </label>
          <label className="sr-f-lbl">
            Seuil perte cumulée (%)
            <input className="sr-input" aria-label="Seuil de perte cumulée en pourcent" type="text" inputMode="decimal" value={cumul} onChange={(e) => setCumul(e.target.value)} />
          </label>
        </div>
        {err && <p className="sr-err" role="alert">{err}</p>}
        <div className="sr-pop-actions">
          <button type="submit" className="sr-btn primary" aria-label={initial ? 'Enregistrer les modifications' : 'Créer le compagnon'} disabled={busy}>
            {initial ? 'Enregistrer' : 'Créer'}
          </button>
          <button type="button" className="sr-btn" disabled={busy} onClick={onCancel}>
            Annuler
          </button>
        </div>
      </form>
    </div>
  )
}
