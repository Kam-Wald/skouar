import { useMemo, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { SEVERITIES, SEV_RANK, dayKey, relDate } from '../logic'
import { del, put, uid, type SrFood, type SrFoodRule } from '../store'
import type { SrData } from '../data'

interface Props {
  data: SrData
  currentId: string | null
  reload: () => Promise<void>
  onSelect: (id: string) => void
}

interface Undo {
  label: string
  restore: () => Promise<void>
}

const emptyFood = (): { food: string; forWhom: string; quantity: string; effect: string; notes: string; at: string } => ({
  food: '',
  forWhom: '',
  quantity: '',
  effect: '',
  notes: '',
  at: dayKey()
})

export default function AlimentationView({ data, currentId, reload, onSelect }: Props): JSX.Element {
  const now = Date.now()
  const [filterId, setFilterId] = useState<string>('all')
  const [foodOpen, setFoodOpen] = useState(false)
  const [foodEdit, setFoodEdit] = useState<SrFood | null>(null)
  const [ff, setFf] = useState(emptyFood())
  const [ruleOpen, setRuleOpen] = useState(false)
  const [ruleEdit, setRuleEdit] = useState<SrFoodRule | null>(null)
  const [rf, setRf] = useState({ text: '', severity: 'interdit' as SrFoodRule['severity'] })
  const [err, setErr] = useState('')
  const [undo, setUndo] = useState<Undo | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('srfood', foodOpen, () => { setFoodOpen(false); setFoodEdit(null) })
  useDismiss('srrule', ruleOpen, () => { setRuleOpen(false); setRuleEdit(null) })

  const animal = data.animals.find((a) => a.id === currentId) ?? data.animals[0] ?? null

  const foods = useMemo(() => {
    const list = filterId === 'all' ? data.foods : data.foods.filter((f) => f.animalId === filterId)
    return [...list].sort((a, b) => b.at - a.at)
  }, [data.foods, filterId])
  const rules = useMemo(() => [...data.foodRules].sort((a, b) => (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9)), [data.foodRules])

  const armUndo = (label: string, restore: () => Promise<void>): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current)
    setUndo({ label, restore })
    undoTimer.current = setTimeout(() => setUndo(null), 8000)
  }

  const saveFood = async (): Promise<void> => {
    if (!animal) return
    const food = ff.food.trim()
    if (!food) {
      setErr('Le nom de l’aliment est obligatoire')
      return
    }
    const at = ff.at ? new Date(`${ff.at}T12:00:00`).getTime() : now
    await put<SrFood>('foods', {
      id: foodEdit?.id ?? uid(),
      animalId: animal.id,
      food,
      forWhom: ff.forWhom.trim() || undefined,
      quantity: ff.quantity.trim() || undefined,
      effect: ff.effect.trim() || undefined,
      notes: ff.notes.trim() || undefined,
      at
    })
    setFoodOpen(false)
    setFoodEdit(null)
    setFf(emptyFood())
    setErr('')
    await reload()
    notify(`Essai « ${food} » ajouté 🍽`)
  }

  const removeFood = async (f: SrFood): Promise<void> => {
    await del('foods', f.id)
    armUndo(`l’essai « ${f.food} »`, async () => {
      await put<SrFood>('foods', f)
    })
    await reload()
    notify('Essai supprimé')
  }

  const saveRule = async (): Promise<void> => {
    const text = rf.text.trim()
    if (!text) {
      setErr('Le texte est obligatoire')
      return
    }
    await put<SrFoodRule>('foodRules', { id: ruleEdit?.id ?? uid(), text, severity: rf.severity })
    setRuleOpen(false)
    setRuleEdit(null)
    setRf({ text: '', severity: 'interdit' })
    setErr('')
    await reload()
    notify('Règle enregistrée 🚫' )
  }

  const removeRule = async (r: SrFoodRule): Promise<void> => {
    await del('foodRules', r.id)
    armUndo(`la règle « ${r.text} »`, async () => {
      await put<SrFoodRule>('foodRules', r)
    })
    await reload()
    notify('Règle supprimée')
  }

  const doUndo = async (): Promise<void> => {
    if (!undo) return
    await undo.restore()
    setUndo(null)
    if (undoTimer.current) clearTimeout(undoTimer.current)
    await reload()
    notify('Suppression annulée ↩')
  }

  const nameOf = (id: string): string => data.animals.find((a) => a.id === id)?.name ?? ''

  return (
    <div className="sr-view">
      <header className="sr-view-head">
        <h1 className="sr-view-title">
          <span aria-hidden>🍽</span> Alimentation
        </h1>
        <p className="sr-view-sub">Ce qui a été essayé, ce qui a été observé, et les interdits bien visibles.</p>
      </header>

      <div className="sr-chips" role="group" aria-label="Filtrer par compagnon">
        <button
          type="button"
          className={`sr-chip${filterId === 'all' ? ' active' : ''}`}
          aria-label="Tous les compagnons"
          aria-pressed={filterId === 'all'}
          onClick={() => setFilterId('all')}
        >
          Tous
        </button>
        {data.animals.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`sr-chip${filterId === a.id ? ' active' : ''}`}
            aria-label={`Alimentation de ${a.name}`}
            aria-pressed={filterId === a.id}
            onClick={() => {
              setFilterId(a.id)
              onSelect(a.id)
            }}
          >
            {a.name}
          </button>
        ))}
      </div>

      {undo && (
        <div className="sr-banner amber sr-undo" role="status">
          {undo.label} supprimé(e)
          <button type="button" className="sr-btn" aria-label="Annuler la suppression" onClick={() => void doUndo()}>
            Annuler
          </button>
        </div>
      )}

      <section className="sr-card" aria-label="Précautions et interdits">
        <h2 className="sr-h2">🚫 Précautions & interdits</h2>
        <p className="sr-hint">Les interdits remontent sur le document de garde (Soigneurs & garde → PDF).</p>
        {rules.length === 0 && <p className="sr-hint">Aucune règle pour l’instant.</p>}
        <ul className="sr-list">
          {rules.map((r) => (
            <li key={r.id} className="sr-measure-line">
              <span>
                <span className={`sr-sev sr-sev-${r.severity}`}>{SEVERITIES.find((s) => s.id === r.severity)?.label ?? r.severity}</span> <strong>{r.text}</strong>
              </span>
              <span className="sr-sched-actions">
                <button
                  type="button"
                  className="sr-btn sr-mini"
                  aria-label={`Éditer la règle ${r.text}`}
                  onClick={() => {
                    setRuleEdit(r)
                    setRf({ text: r.text, severity: r.severity })
                    setRuleOpen(true)
                  }}
                >
                  ✏️
                </button>
                <button type="button" className="sr-btn sr-mini" aria-label={`Supprimer la règle ${r.text}`} onClick={() => void removeRule(r)}>
                  🗑
                </button>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="sr-btn" aria-label="Nouvelle précaution ou interdit" onClick={() => { setRuleEdit(null); setRf({ text: '', severity: 'interdit' }); setRuleOpen(true) }}>
          + Nouvelle règle
        </button>
      </section>

      <section className="sr-card" aria-label="Journal alimentaire">
        <h2 className="sr-h2">🍽 Journal alimentaire{filterId !== 'all' ? ` — ${nameOf(filterId)}` : ''}</h2>
        <button type="button" className="sr-btn primary" aria-label="Nouvel essai alimentaire" disabled={!animal} onClick={() => { setFoodEdit(null); setFf(emptyFood()); setFoodOpen(true) }}>
          + Nouvel essai
        </button>
        {!animal && <p className="sr-hint">Crée d’abord un compagnon pour noter un essai.</p>}
        {foods.length === 0 && <p className="sr-hint">Aucun essai{filterId !== 'all' ? ` pour ${nameOf(filterId)}` : ''} — récents en premier.</p>}
        <ul className="sr-list">
          {foods.map((f) => (
            <li key={f.id} className="sr-measure-line sr-sched">
              <span>
                <strong>{f.food}</strong> <span className="sr-hint">· {nameOf(f.animalId)}</span>
                <br />
                <span className="sr-hint">
                  {relDate(f.at, now)}
                  {f.forWhom ? ` · pour ${f.forWhom}` : ''}
                  {f.quantity ? ` · ${f.quantity}` : ''}
                </span>
                {f.effect && <p className="sr-event-line">👁 {f.effect}</p>}
                {f.notes && <p className="sr-event-line">📝 {f.notes}</p>}
              </span>
              <span className="sr-sched-actions">
                <button
                  type="button"
                  className="sr-btn sr-mini"
                  aria-label={`Éditer l’essai ${f.food}`}
                  onClick={() => {
                    setFoodEdit(f)
                    setFf({ food: f.food, forWhom: f.forWhom ?? '', quantity: f.quantity ?? '', effect: f.effect ?? '', notes: f.notes ?? '', at: dayKey(new Date(f.at)) })
                    setFoodOpen(true)
                  }}
                >
                  ✏️
                </button>
                <button type="button" className="sr-btn sr-mini" aria-label={`Supprimer l’essai ${f.food}`} onClick={() => void removeFood(f)}>
                  🗑
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {foodOpen && animal && (
        <div className="sr-pop sr-form" data-pop="srfood" role="dialog" aria-label={foodEdit ? `Éditer l’essai ${foodEdit.food}` : 'Nouvel essai alimentaire'}>
          <h3 className="sr-pop-title">🍽 {foodEdit ? `Éditer : ${foodEdit.food}` : `Nouvel essai — ${animal.name}`}</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl">
              Aliment *
              <input className="sr-input" aria-label="Nom de l’aliment" autoFocus value={ff.food} onChange={(e) => setFf({ ...ff, food: e.target.value })} placeholder="ex. Croquettes au saumon" />
            </label>
            <label className="sr-f-lbl">
              Pour qui
              <input className="sr-input" aria-label="Pour qui (précision)" value={ff.forWhom} onChange={(e) => setFf({ ...ff, forWhom: e.target.value })} placeholder={`ex. uniquement ${animal.name}`} />
            </label>
            <label className="sr-f-lbl">
              Quantité / fréquence
              <input className="sr-input" aria-label="Quantité ou fréquence" value={ff.quantity} onChange={(e) => setFf({ ...ff, quantity: e.target.value })} placeholder="ex. 2 cuillères, 2×/jour" />
            </label>
            <label className="sr-f-lbl">
              Date
              <input className="sr-input" aria-label="Date de l’essai" type="date" value={ff.at} onChange={(e) => setFf({ ...ff, at: e.target.value })} />
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Effet observé (transit, appétit…)
              <input className="sr-input" aria-label="Effet observé" value={ff.effect} onChange={(e) => setFf({ ...ff, effect: e.target.value })} placeholder="ex. crottes normales, appétit bon" />
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Notes
              <input className="sr-input" aria-label="Notes de l’essai" value={ff.notes} onChange={(e) => setFf({ ...ff, notes: e.target.value })} />
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label={foodEdit ? 'Enregistrer l’essai' : 'Créer l’essai'} onClick={() => void saveFood()}>
              {foodEdit ? 'Enregistrer' : 'Créer'}
            </button>
            <button type="button" className="sr-btn" onClick={() => { setFoodOpen(false); setFoodEdit(null) }}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {ruleOpen && (
        <div className="sr-pop sr-form" data-pop="srrule" role="dialog" aria-label={ruleEdit ? `Éditer la règle ${ruleEdit.text}` : 'Nouvelle règle alimentaire'}>
          <h3 className="sr-pop-title">🚫 {ruleEdit ? `Éditer : ${ruleEdit.text}` : 'Nouvelle règle alimentaire'}</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl sr-f-wide">
              Texte *
              <input className="sr-input" aria-label="Texte de la règle" autoFocus value={rf.text} onChange={(e) => setRf({ ...rf, text: e.target.value })} placeholder="ex. Pas de chocolat" />
            </label>
            <label className="sr-f-lbl">
              Sévérité
              <select className="sr-input" aria-label="Sévérité de la règle" value={rf.severity} onChange={(e) => setRf({ ...rf, severity: e.target.value as SrFoodRule['severity'] })}>
                {SEVERITIES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label={ruleEdit ? 'Enregistrer la règle' : 'Créer la règle'} onClick={() => void saveRule()}>
              {ruleEdit ? 'Enregistrer' : 'Créer'}
            </button>
            <button type="button" className="sr-btn" onClick={() => { setRuleOpen(false); setRuleEdit(null) }}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
