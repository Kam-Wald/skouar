import { useMemo, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { GARDE_SECTIONS, gardePdfLines } from '../logic'
import { del, put, uid, type SrContact, type SrGardeItem } from '../store'
import { buildPdf, downloadPdf, safeFileName } from '../../skrid/pdf'
import type { SrData } from '../data'

interface Props {
  data: SrData
  reload: () => Promise<void>
}

interface Undo {
  label: string
  restore: () => Promise<void>
}

const emptyContact = (): { name: string; usage: SrContact['usage']; phone: string; address: string; hours: string; notes: string } => ({
  name: '',
  usage: 'routine',
  phone: '',
  address: '',
  hours: '',
  notes: ''
})

export default function SoigneursView({ data, reload }: Props): JSX.Element {
  const [cOpen, setCOpen] = useState(false)
  const [cEdit, setCEdit] = useState<SrContact | null>(null)
  const [cf, setCf] = useState(emptyContact())
  const [gOpen, setGOpen] = useState(false)
  const [gf, setGf] = useState({ section: 'matin' as SrGardeItem['section'], text: '', animalId: '' })
  const [err, setErr] = useState('')
  const [undo, setUndo] = useState<Undo | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('srcontact', cOpen, () => { setCOpen(false); setCEdit(null) })
  useDismiss('srgarde', gOpen, () => setGOpen(false))

  const contacts = useMemo(
    () => [...data.contacts].sort((a, b) => (a.usage === 'urgence' ? 0 : 1) - (b.usage === 'urgence' ? 0 : 1) || a.priority - b.priority || a.name.localeCompare(b.name)),
    [data.contacts]
  )
  const gardeBySection = useMemo(
    () => GARDE_SECTIONS.map((sec) => ({ ...sec, items: data.gardeItems.filter((g) => g.section === sec.id).sort((a, b) => a.order - b.order) })),
    [data.gardeItems]
  )
  const nameOf = (id: string): string => data.animals.find((a) => a.id === id)?.name ?? ''

  const armUndo = (label: string, restore: () => Promise<void>): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current)
    setUndo({ label, restore })
    undoTimer.current = setTimeout(() => setUndo(null), 8000)
  }

  const copy = (text: string, what: string): void => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => notify(`${what} copié 📋`),
        () => notify('Copie impossible')
      )
    } else notify(text)
  }

  const saveContact = async (): Promise<void> => {
    const name = cf.name.trim()
    if (!name) {
      setErr('Le nom est obligatoire')
      return
    }
    const priority = cEdit?.priority ?? (cf.usage === 'urgence' ? 0 : Math.max(0, ...data.contacts.map((c) => c.priority)) + 1)
    await put<SrContact>('contacts', {
      id: cEdit?.id ?? uid(),
      name,
      usage: cf.usage,
      phone: cf.phone.trim() || undefined,
      address: cf.address.trim() || undefined,
      hours: cf.hours.trim() || undefined,
      notes: cf.notes.trim() || undefined,
      priority
    })
    setCOpen(false)
    setCEdit(null)
    setCf(emptyContact())
    setErr('')
    await reload()
    notify(`Soigneur « ${name} » enregistré 🩺`)
  }

  const removeContact = async (c: SrContact): Promise<void> => {
    await del('contacts', c.id)
    armUndo(`le soigneur « ${c.name} »`, async () => {
      await put<SrContact>('contacts', c)
    })
    await reload()
    notify('Soigneur supprimé')
  }

  const saveGarde = async (): Promise<void> => {
    const text = gf.text.trim()
    if (!text) {
      setErr('Le texte de l’étape est obligatoire')
      return
    }
    const order = data.gardeItems.filter((g) => g.section === gf.section).length
    await put<SrGardeItem>('gardeItems', { id: uid(), section: gf.section, text, order, animalId: gf.animalId || undefined })
    setGOpen(false)
    setGf({ section: gf.section, text: '', animalId: '' })
    setErr('')
    await reload()
    notify('Étape de garde ajoutée ✅')
  }

  const removeGarde = async (g: SrGardeItem): Promise<void> => {
    await del('gardeItems', g.id)
    armUndo(`l’étape « ${g.text} »`, async () => {
      await put<SrGardeItem>('gardeItems', g)
    })
    await reload()
    notify('Étape supprimée')
  }

  const doUndo = async (): Promise<void> => {
    if (!undo) return
    await undo.restore()
    setUndo(null)
    if (undoTimer.current) clearTimeout(undoTimer.current)
    await reload()
    notify('Suppression annulée ↩')
  }

  const exportGardePdf = (): void => {
    const lines = gardePdfLines(data)
    const bytes = buildPdf(lines, { format: 'a4', font: 'sans', bottomNum: true, footerText: 'Document de garde — Skouar' })
    const names = data.animals.map((a) => a.name).join('-') || 'garde'
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    downloadPdf(bytes, `document-de-garde-${safeFileName(names)}-${stamp}.pdf`)
    notify('Document de garde exporté en PDF 📄')
  }

  return (
    <div className="sr-view">
      <header className="sr-view-head">
        <h1 className="sr-view-title">
          <span aria-hidden>📋</span> Soigneurs & garde
        </h1>
        <p className="sr-view-sub">Le carnet des soignants (urgences en tête) et la routine de garde, exportable en PDF autonome.</p>
      </header>

      {undo && (
        <div className="sr-banner amber sr-undo" role="status">
          {undo.label} supprimé(e)
          <button type="button" className="sr-btn" aria-label="Annuler la suppression" onClick={() => void doUndo()}>
            Annuler
          </button>
        </div>
      )}

      <section className="sr-card" aria-label="Carnet des soignants">
        <h2 className="sr-h2">🩺 Carnet des soignants</h2>
        {contacts.length === 0 && <p className="sr-hint">Aucun soigneur enregistré — les urgences d’abord.</p>}
        <ul className="sr-list">
          {contacts.map((c) => (
            <li key={c.id} className="sr-measure-line sr-sched sr-contact">
              <span>
                <strong>{c.name}</strong>{' '}
                <span className={c.usage === 'urgence' ? 'sr-sev sr-sev-interdit' : 'sr-sev sr-sev-ok'}>{c.usage === 'urgence' ? 'URGENCE 24h/24' : 'routine'}</span>
                {c.phone && (
                  <>
                    {' '}
                    <a href={`tel:${c.phone.replace(/\s/g, '')}`} aria-label={`Appeler ${c.name}`} className="sr-link">
                      📞 {c.phone}
                    </a>
                    <button type="button" className="sr-btn sr-mini" aria-label={`Copier le numéro de ${c.name}`} onClick={() => copy(c.phone!, 'Numéro')}>
                      📋
                    </button>
                  </>
                )}
                {c.address && (
                  <>
                    <br />
                    <span className="sr-hint">📍 {c.address} </span>
                    <button type="button" className="sr-btn sr-mini" aria-label={`Copier l’adresse de ${c.name}`} onClick={() => copy(c.address!, 'Adresse')}>
                      📋
                    </button>
                  </>
                )}
                {c.hours && <p className="sr-event-line">🕒 {c.hours}</p>}
                {c.notes && <p className="sr-event-line">📝 {c.notes} (interphone, parking…)</p>}
              </span>
              <span className="sr-sched-actions">
                <button
                  type="button"
                  className="sr-btn sr-mini"
                  aria-label={`Éditer le soigneur ${c.name}`}
                  onClick={() => {
                    setCEdit(c)
                    setCf({ name: c.name, usage: c.usage, phone: c.phone ?? '', address: c.address ?? '', hours: c.hours ?? '', notes: c.notes ?? '' })
                    setCOpen(true)
                  }}
                >
                  ✏️
                </button>
                <button type="button" className="sr-btn sr-mini" aria-label={`Supprimer le soigneur ${c.name}`} onClick={() => void removeContact(c)}>
                  🗑
                </button>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="sr-btn primary" aria-label="Nouveau soigneur" onClick={() => { setCEdit(null); setCf(emptyContact()); setCOpen(true) }}>
          + Nouveau soigneur
        </button>
      </section>

      <section className="sr-card" aria-label="Mode garde">
        <h2 className="sr-h2">🏠 Mode garde</h2>
        <p className="sr-hint">Une seule routine, organisée par moment de la journée, étapes déroulées par compagnon.</p>
        {gardeBySection.map((sec) => (
          <div key={sec.id} className="sr-garde-sec">
            <h3 className="sr-h3">{sec.label}</h3>
            {sec.items.length === 0 && <p className="sr-hint">—</p>}
            <ul className="sr-list">
              {sec.items.map((g) => (
                <li key={g.id} className="sr-measure-line">
                  <span>
                    <label className="sr-check">
                      <input type="checkbox" aria-label={`Étape faite : ${g.text}`} defaultChecked={false} readOnly />
                      {g.text}
                    </label>
                    {g.animalId && <span className="sr-chip-kind">{nameOf(g.animalId)}</span>}
                  </span>
                  <button type="button" className="sr-btn sr-mini sr-link-del" aria-label={`Supprimer l’étape ${g.text}`} onClick={() => void removeGarde(g)}>
                    🗑
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="sr-pop-actions">
          <button type="button" className="sr-btn" aria-label="Nouvelle étape de garde" onClick={() => { setGf({ section: 'matin', text: '', animalId: '' }); setGOpen(true) }}>
            + Nouvelle étape
          </button>
          <button type="button" className="sr-btn primary" aria-label="Exporter le document de garde (PDF)" onClick={exportGardePdf}>
            📄 Exporter le document de garde (PDF)
          </button>
        </div>
      </section>

      {cOpen && (
        <div className="sr-pop sr-form" data-pop="srcontact" role="dialog" aria-label={cEdit ? `Éditer ${cEdit.name}` : 'Nouveau soigneur'}>
          <h3 className="sr-pop-title">🩺 {cEdit ? `Éditer : ${cEdit.name}` : 'Nouveau soigneur'}</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl">
              Nom *
              <input className="sr-input" aria-label="Nom du soigneur" autoFocus value={cf.name} onChange={(e) => setCf({ ...cf, name: e.target.value })} placeholder="ex. Clinique du Port" />
            </label>
            <label className="sr-f-lbl">
              Usage
              <select className="sr-input" aria-label="Usage du soigneur" value={cf.usage} onChange={(e) => setCf({ ...cf, usage: e.target.value as SrContact['usage'] })}>
                <option value="urgence">Urgence 24h/24</option>
                <option value="routine">Routine</option>
              </select>
            </label>
            <label className="sr-f-lbl">
              Téléphone
              <input className="sr-input" aria-label="Téléphone du soigneur" type="tel" value={cf.phone} onChange={(e) => setCf({ ...cf, phone: e.target.value })} placeholder="ex. 06 01 02 03 04" />
            </label>
            <label className="sr-f-lbl">
              Adresse
              <input className="sr-input" aria-label="Adresse du soigneur" value={cf.address} onChange={(e) => setCf({ ...cf, address: e.target.value })} />
            </label>
            <label className="sr-f-lbl">
              Horaires
              <input className="sr-input" aria-label="Horaires du soigneur" value={cf.hours} onChange={(e) => setCf({ ...cf, hours: e.target.value })} placeholder="ex. 8h-19h, urgences la nuit" />
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Notes d’accès
              <input className="sr-input" aria-label="Notes d’accès du soigneur" value={cf.notes} onChange={(e) => setCf({ ...cf, notes: e.target.value })} placeholder="interphone, parking…" />
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label={cEdit ? 'Enregistrer le soigneur' : 'Créer le soigneur'} onClick={() => void saveContact()}>
              {cEdit ? 'Enregistrer' : 'Créer'}
            </button>
            <button type="button" className="sr-btn" onClick={() => { setCOpen(false); setCEdit(null) }}>
              Annuler
            </button>
          </div>
        </div>
      )}

      {gOpen && (
        <div className="sr-pop sr-form" data-pop="srgarde" role="dialog" aria-label="Nouvelle étape de garde">
          <h3 className="sr-pop-title">🏠 Nouvelle étape de garde</h3>
          <div className="sr-form-grid">
            <label className="sr-f-lbl">
              Moment
              <select className="sr-input" aria-label="Moment de la journée" value={gf.section} onChange={(e) => setGf({ ...gf, section: e.target.value as SrGardeItem['section'] })}>
                {GARDE_SECTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sr-f-lbl">
              Pour
              <select className="sr-input" aria-label="Compagnon concerné par l’étape" value={gf.animalId} onChange={(e) => setGf({ ...gf, animalId: e.target.value })}>
                <option value="">Tous les compagnons</option>
                {data.animals.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Étape *
              <input className="sr-input" aria-label="Texte de l’étape de garde" autoFocus value={gf.text} onChange={(e) => setGf({ ...gf, text: e.target.value })} placeholder="ex. Donner le vermifuge avec un peu de pâtée" />
            </label>
          </div>
          {err && <p className="sr-err">{err}</p>}
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label="Créer l’étape de garde" onClick={() => void saveGarde()}>
              Créer
            </button>
            <button type="button" className="sr-btn" onClick={() => setGOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
