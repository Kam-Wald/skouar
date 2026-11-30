import { useRef, useState } from 'react'
import { SPECIES } from '../logic'
import { fileToDataUrlResized } from '../media'
import { uid, type SrAnimal } from '../store'

interface Props {
  initial?: SrAnimal | null
  onSave: (a: SrAnimal) => void
  onCancel: () => void
}

export default function AnimalForm({ initial, onSave, onCancel }: Props): JSX.Element {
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

  const save = (): void => {
    const n = name.trim()
    if (!n) {
      setErr('Le nom est obligatoire')
      return
    }
    const rw = refWeight.trim() ? Number(refWeight.replace(',', '.')) : undefined
    onSave({
      id: initial?.id ?? uid(),
      name: n,
      photo: photo || undefined,
      species,
      breed: breed.trim() || undefined,
      birth: birth || undefined,
      refWeight: rw !== undefined && Number.isFinite(rw) && rw > 0 ? rw : undefined,
      summary: summary.trim() || undefined,
      alertConfig: { suddenLossPct: Number(sudden) || 5, cumulativeLossPct: Number(cumul) || 10 },
      customKinds: initial?.customKinds,
      createdAt: initial?.createdAt ?? Date.now()
    })
  }

  return (
    <div className="sr-pop sr-form" data-pop="sranimal" role="dialog" aria-label={initial ? `Éditer ${initial.name}` : 'Nouveau compagnon'}>
      <h3 className="sr-pop-title">{initial ? `✏️ Éditer ${initial.name}` : '🐾 Nouveau compagnon'}</h3>
      <div className="sr-form-grid">
        <label className="sr-f-lbl">
          Nom *
          <input className="sr-input" aria-label="Nom du compagnon" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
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
      {err && <p className="sr-err">{err}</p>}
      <div className="sr-pop-actions">
        <button type="button" className="sr-btn primary" aria-label={initial ? 'Enregistrer les modifications' : 'Créer le compagnon'} disabled={busy} onClick={save}>
          {initial ? 'Enregistrer' : 'Créer'}
        </button>
        <button type="button" className="sr-btn" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  )
}
