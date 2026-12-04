import { useCallback, useEffect, useRef, useState } from 'react'
import '../../styles/12-suricate.css'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { notify } from '../../shared/notify'
import { useDismiss } from '../../shared/useDismiss'
import { snapshotBeforeImport } from '../../shared/backup'
import { apps } from '../registry'
import type { AppCommands, CmdHelpSection } from '../../shared/cmdbar'
import { dayKey, dueReminders, relDate, searchAll, upcoming } from './logic'
import { exportAll, importAll, kv, listAll, parseSuricateExport, put, seedIfEmpty, uid, type SrAnimal, type SrJournal } from './store'
import { loadData, type SrData } from './data'
import AujourdhuiView from './views/AujourdhuiView'
import AnimauxView from './views/AnimauxView'
import SuiviView from './views/SuiviView'
import SanteView from './views/SanteView'
import AlimentationView from './views/AlimentationView'
import SoigneursView from './views/SoigneursView'
import AnimalForm from './parts/AnimalForm'
import ConsultView from './parts/ConsultView'
import { askNotifPermission } from './fx'
import { tickReminders } from './reminders'
import type { SrReminder } from './store'

const meta = apps.find((a) => a.id === 'suricate')!

type View = 'aujourdhui' | 'animaux' | 'suivi' | 'sante' | 'alimentation' | 'soigneurs'

const VIEWS: { id: View; label: string; icon: string; stub: string }[] = [
  { id: 'aujourdhui', label: 'Aujourd’hui', icon: '⭐', stub: 'Le tableau de bord : bandeaux d’alerte, cartes des compagnons, à faire aujourd’hui, échéancier et derniers événements.' },
  { id: 'animaux', label: 'Animaux', icon: '🐾', stub: 'Les fiches de tes compagnons : identité, poids de référence, portrait de santé (courbe, checklist, traitements, prochaine échéance).' },
  { id: 'suivi', label: 'Suivi', icon: '⚖️', stub: 'Pesée express, courbes de poids et indicateurs, checklist récurrente du jour, journal rapide (N).' },
  { id: 'sante', label: 'Santé', icon: '🩺', stub: 'Historique médical par année, vaccins & rappels récurrents, traitements en cours, signaux « quand appeler le soigneur ».' },
  { id: 'alimentation', label: 'Alimentation', icon: '🥣', stub: 'Journal des aliments essayés et précautions / interdits, bien visibles.' },
  { id: 'soigneurs', label: 'Soigneurs & garde', icon: '📋', stub: 'Carnet des soignants (urgences en tête) et mode garde avec export PDF autonome.' }
]

const downloadBlob = (blob: Blob, filename: string): void => {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    notify('Téléchargement indisponible dans cet environnement')
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const readAsText = (f: File): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result ?? ''))
    r.onerror = () => rej(r.error)
    r.readAsText(f, 'UTF-8')
  })

export default function SuricateApp(): JSX.Element {
  const [ready, setReady] = useState(false)
  const [view, setView] = useState<View>('aujourdhui')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [data, setData] = useState<SrData | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [animalForm, setAnimalForm] = useState<{ initial?: SrAnimal } | null>(null)
  const [quickOpen, setQuickOpen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [santeFocus, setSanteFocus] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [remOpen, setRemOpen] = useState(false)
  const [remAt, setRemAt] = useState('')
  const [remMsg, setRemMsg] = useState('')
  const [query, setQuery] = useState('')
  const [consultFor, setConsultFor] = useState<string | null>(null)
  const notifiedRef = useRef<Set<string>>(new Set())
  const impRef = useRef<HTMLInputElement>(null)
  useDismiss('srquick', quickOpen, () => setQuickOpen(false))
  useDismiss('srnote', noteOpen, () => setNoteOpen(false))
  useDismiss('srrem', remOpen, () => setRemOpen(false))

  const reload = useCallback(async (): Promise<void> => {
    await seedIfEmpty()
    const d = await loadData()
    setData(d)
    const cur = await kv.loadKV<string>('ui:animal')
    setCurrentId(cur && d.animals.some((x) => x.id === cur) ? cur : d.animals[0]?.id ?? null)
    setReady(true)
  }, [])

  const newAnimal = (): void => setAnimalForm({})

  const saveAnimal = async (animal: SrAnimal): Promise<void> => {
    await put<SrAnimal>('animals', animal)
    await kv.saveKV('ui:animal', animal.id)
    await reload()
    setCurrentId(animal.id)
    setView('animaux')
    setAnimalForm(null)
    notify(animalForm?.initial ? `${animal.name} mis à jour` : `${animal.name} créé`)
  }

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setNoteOpen(true)
      }
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setRemOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    void tickReminders(notifiedRef.current)
    const id = setInterval(() => void tickReminders(notifiedRef.current), 30000)
    return () => clearInterval(id)
  }, [])

  const animals = data?.animals ?? []
  const current = animals.find((a) => a.id === currentId) ?? animals[0] ?? null

  const createNote = useCallback(async (): Promise<void> => {
    const text = noteText.trim()
    if (!text) return
    if (!current) {
      notify('Crée d’abord un compagnon dans la vue Animaux')
      setView('animaux')
      return
    }
    const j: SrJournal = { id: uid(), animalId: current.id, at: Date.now(), text }
    await put<SrJournal>('journals', j)
    setNoteText('')
    setNoteOpen(false)
    notify(`Note enregistrée pour ${current.name} 📝`)
  }, [noteText, current])

  const createReminder = useCallback(async (): Promise<void> => {
    const msg = remMsg.trim()
    const at = remAt ? new Date(remAt).getTime() : 0
    if (!msg || !at || !Number.isFinite(at)) {
      notify('Choisis un message et une date/heure valides')
      return
    }
    const asked = await kv.loadKV<boolean>('notifAsked')
    if (!asked) {
      await askNotifPermission()
      await kv.saveKV('notifAsked', true)
    }
    const r: SrReminder = { id: uid(), at, message: msg, animalId: currentId ?? undefined }
    await put<SrReminder>('reminders', r)
    setRemMsg('')
    setRemAt('')
    setRemOpen(false)
    await reload()
    notify(`Rappel programmé 🔔 (${new Date(at).toLocaleString('fr-FR')})`)
  }, [remMsg, remAt, currentId, reload])

  const doExport = useCallback(async (): Promise<void> => {
    const exp = await exportAll()
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    downloadBlob(new Blob([JSON.stringify(exp, null, 2)], { type: 'application/json' }), `suricate-sauvegarde-${stamp}.json`)
    notify('Sauvegarde JSON exportée 💾')
  }, [])

  const onImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
      const f = e.target.files?.[0]
      e.target.value = ''
      if (!f) return
      let parsed
      try {
        parsed = parseSuricateExport(await readAsText(f))
      } catch (err) {
        notify(`Import refusé : ${String(err instanceof Error ? err.message : err)} — rien n’a été modifié`)
        return
      }
      const safety = await exportAll()
      const d = new Date()
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
      downloadBlob(new Blob([JSON.stringify(safety, null, 2)], { type: 'application/json' }), `suricate-avant-import-${stamp}.json`)
      await snapshotBeforeImport()
      await importAll(parsed)
      await reload()
      notify('Données importées 📥 — un export de sécurité a été téléchargé avant')
    },
    [reload]
  )

  if (!ready || !data) return <AppSkeleton />

  const now = Date.now()
  const dueToday = dueReminders(data.reminders, now, 24 * 3600000).sort((a, b) => a.at - b.at)
  const nextDue = upcoming(data.schedules, now, 15)
  const activeView = VIEWS.find((v) => v.id === view) ?? VIEWS[0]

  const hits = query.trim().length >= 2 && data ? searchAll(query, data).slice(0, 12) : []
  const escRe = (q: string): string => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const hitView = (type: string): View => (type === 'Événement médical' ? 'sante' : type === 'Alimentation' ? 'alimentation' : 'suivi')

  const sidebar = (
    <div className="sr-side">
      <nav className="sr-nav" aria-label="Vues de l’appli">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`sr-nav-btn${view === v.id ? ' active' : ''}`}
            aria-label={`Vue ${v.label}`}
            aria-current={view === v.id ? 'page' : undefined}
            onClick={() => setView(v.id)}
          >
            <span aria-hidden>{v.icon}</span> {v.label}
          </button>
        ))}
      </nav>
      <section className="sr-side-sec sr-search" aria-label="Recherche globale">
        <h3 className="sr-side-h">Recherche</h3>
        <input className="sr-input" aria-label="Rechercher dans tout l’historique" placeholder="mot, aliment, note…" value={query} onChange={(e) => setQuery(e.target.value)} />
        {hits.length > 0 && (
          <ul className="sr-list sr-search-hits">
            {hits.map((h, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="sr-search-hit"
                  aria-label={`${h.type} : ${h.label} (${h.animal})`}
                  onClick={() => {
                    const a = data?.animals.find((x) => x.name === h.animal)
                    if (a) {
                      setCurrentId(a.id)
                      void kv.saveKV('ui:animal', a.id)
                    }
                    setView(hitView(h.type))
                  }}
                >
                  <span className="sr-hint">{h.type} · {h.animal}{h.at ? ` · ${relDate(h.at, now)}` : ''}</span>
                  <br />
                  {h.excerpt.split(new RegExp('(' + escRe(query.trim()) + ')', 'gi')).map((part, j, arr) => (
                    <span key={j}>{j % 2 === 1 ? <mark>{part}</mark> : part}{j < arr.length - 1 ? '' : ''}</span>
                  ))}
                </button>
              </li>
            ))}
          </ul>
        )}
        {query.trim().length >= 2 && hits.length === 0 && <p className="sr-hint">Aucun résultat.</p>}
      </section>
      <section className="sr-side-sec" aria-label="Mes compagnons">
        <h3 className="sr-side-h">Mes compagnons</h3>
        {animals.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`sr-animal-btn${current?.id === a.id ? ' active' : ''}`}
            aria-label={`Ouvrir la fiche de ${a.name}`}
            aria-current={current?.id === a.id ? 'page' : undefined}
            onClick={() => {
              setCurrentId(a.id)
              void kv.saveKV('ui:animal', a.id)
            }}
          >
            {a.photo ? <img src={a.photo} alt="" className="sr-animal-ph" /> : <span className="sr-animal-ph sr-animal-ph-txt" aria-hidden>🐾</span>}
            <span>{a.name}</span>
          </button>
        ))}
        {animals.length === 0 && <p className="sr-hint">Aucun compagnon — crée-en un dans la vue Animaux (moins d’une minute).</p>}
      </section>
      <section className="sr-side-sec" aria-label="Rappels imminents">
        <h3 className="sr-side-h">Rappels</h3>
        {dueToday.length === 0 && nextDue.length === 0 && <p className="sr-hint">Aucun rappel imminent.</p>}
        {dueToday.slice(0, 4).map((r) => (
          <p key={r.id} className="sr-reminder">
            🔔 {r.message} <span className="sr-hint">({relDate(r.at, now)})</span>
          </p>
        ))}
        {nextDue.slice(0, 3).map((s) => (
          <p key={s.id} className="sr-reminder">
            📅 {s.label} <span className="sr-hint">(dans {s.inDays} j)</span>
          </p>
        ))}
      </section>
      <section className="sr-side-sec sr-side-actions">
        <button type="button" className="sr-btn sr-btn-alert" aria-label="Signaux d’alerte « quand appeler le soigneur »" onClick={() => { setSanteFocus(true); setView('sante') }}>
          🚨 Quand appeler ?
        </button>
        <button type="button" className="sr-btn" aria-label="Exporter les données (JSON)" onClick={() => void doExport()}>
          💾 Exporter (JSON)
        </button>
        <button type="button" className="sr-btn" aria-label="Importer un fichier JSON" onClick={() => impRef.current?.click()}>
          📥 Importer (JSON)
        </button>
        <input ref={impRef} type="file" accept="application/json,.json" aria-label="Fichier de sauvegarde JSON à importer" className="sr-file-hidden" onChange={(e) => void onImportFile(e)} />
      </section>
    </div>
  )

  const helpSections: CmdHelpSection[] = [
    {
      title: 'Suricate',
      items: [
        { keys: 'N', label: 'nouvelle note de journal rapide' },
        { keys: 'R', label: 'nouveau rappel programmé' },
        { keys: 'Recherche', label: 'champ en haut de la sidebar (tout l’historique)' },
        { keys: '+', label: 'bouton flottant : peser, noter, checklist, rappel' },
        { keys: 'Échap', label: 'ferme les popovers' }
      ]
    }
  ]

  // Commandes réelles de la barre commune (lot 6) : recherche globale, sauvegarde JSON
  const commands: AppCommands = {
    search: [
      { id: 'all', label: 'Dans tout l’historique (notes, mesures, aliments, événements…)', placeholder: 'mot, aliment, note…', run: (q) => setQuery(q) }
    ],
    backups: [{ id: 'json', label: 'Exporter les données (JSON restaurable)', hint: 'suricate-sauvegarde-*.json', run: () => void doExport() }],
    help: helpSections
  }

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      ...VIEWS.map((v) => ({ id: `view-${v.id}`, label: `Aller à la vue ${v.label}`, icon: v.icon, hint: 'vue', run: () => setView(v.id) })),
      { id: 'new-animal', label: 'Nouveau compagnon', icon: '🐾', keywords: 'créer ajouter animal fiche', run: () => newAnimal() },
      { id: 'alertes', label: 'Signaux d’alerte « quand appeler le soigneur »', icon: '🚨', run: () => { setSanteFocus(true); setView('sante') } },
      { id: 'export', label: 'Exporter les données (JSON)', icon: '⬇', run: () => void doExport() },
      { id: 'import', label: 'Importer une sauvegarde (JSON)', icon: '📥', run: () => impRef.current?.click() }
    ]
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    return cmds
  })()

  return (
    <AppShell appId="suricate" appName={meta.name} logo={meta.logo ?? ''} sidebarStart={{
        home: { onClick: () => setView('aujourdhui'), current: view === 'aujourdhui' },
        create: <button type="button" className="app-sidebar-link" onClick={newAnimal}>Nouveau compagnon</button>
      }} sidebar={sidebar} sidebarClass="sr-sidebar" mainClass="sr-main" commands={commands}>
      {view === 'aujourdhui' ? (
        <AujourdhuiView
          data={data}
          reload={reload}
          onOpenAnimal={(id) => {
            setCurrentId(id)
            void kv.saveKV('ui:animal', id)
            setView('animaux')
          }}
          onGoView={(v) => setView(v)}
          onNewAnimal={newAnimal}
          onGoSignals={() => { setSanteFocus(true); setView('sante') }}
        />
      ) : view === 'animaux' ? (
        <AnimauxView
          data={data}
          currentId={currentId}
          reload={reload}
          onSelect={(id) => {
            setCurrentId(id)
            if (id) void kv.saveKV('ui:animal', id)
          }}
          onNewAnimal={newAnimal}
          onEditAnimal={(initial) => setAnimalForm({ initial })}
          onGoSuivi={() => setView('suivi')}
          onNote={() => setNoteOpen(true)}
          onConsult={() => {
            if (currentId) setConsultFor(currentId)
          }}
        />
      ) : view === 'sante' ? (
        <SanteView
          data={data}
          currentId={currentId}
          reload={reload}
          onSelect={(id) => {
            setCurrentId(id)
            void kv.saveKV('ui:animal', id)
          }}
          focusSignals={santeFocus}
          onFocusDone={() => setSanteFocus(false)}
          onConsult={(id) => setConsultFor(id)}
        />
      ) : view === 'alimentation' ? (
        <AlimentationView
          data={data}
          currentId={currentId}
          reload={reload}
          onSelect={(id) => {
            setCurrentId(id)
            void kv.saveKV('ui:animal', id)
          }}
        />
      ) : view === 'soigneurs' ? (
        <SoigneursView data={data} reload={reload} />
      ) : view === 'suivi' ? (
        <SuiviView
          data={data}
          currentId={currentId}
          reload={reload}
          onSelect={(id) => {
            setCurrentId(id)
            void kv.saveKV('ui:animal', id)
          }}
          onNewAnimal={newAnimal}
          onGoView={(v) => setView(v)}
        />
      ) : (
        <div className="sr-view">
          <header className="sr-view-head">
            <h1 className="sr-view-title">
              <span aria-hidden>{activeView.icon}</span> {activeView.label}
            </h1>
            <p className="sr-view-sub">{activeView.stub}</p>
          </header>
          <div className="sr-empty">
            <p className="sr-empty-big" aria-hidden>
              {animals.length === 0 ? '🐾' : activeView.icon}
            </p>
            <p>{animals.length === 0 ? 'Bienvenue ! Crée ton premier compagnon pour commencer.' : 'Cette vue se remplit à la prochaine sous-partie.'}</p>
          </div>
        </div>
      )}
      <button type="button" className="sr-fab" aria-label="Action rapide (+)" aria-expanded={quickOpen} onClick={() => setQuickOpen((o) => !o)}>
        +
      </button>
      {quickOpen && (
        <div className="sr-pop sr-quick" data-pop="srquick" role="dialog" aria-label="Actions rapides">
          <h3 className="sr-pop-title">Action rapide</h3>
          <button type="button" className="sr-btn" aria-label="Peser un compagnon" onClick={() => { setQuickOpen(false); setView('suivi') }}>
            ⚖️ Peser
          </button>
          <button type="button" className="sr-btn" aria-label="Noter (journal rapide)" onClick={() => { setQuickOpen(false); setNoteOpen(true) }}>
            📝 Noter (N)
          </button>
          <button type="button" className="sr-btn" aria-label="Cocher la checklist du jour" onClick={() => { setQuickOpen(false); setView('suivi') }}>
            ✅ Checklist
          </button>
          <button type="button" className="sr-btn" aria-label="Nouveau rappel" onClick={() => { setQuickOpen(false); setRemOpen(true) }}>
            🔔 Rappel
          </button>
        </div>
      )}
      {noteOpen && (
        <div className="sr-pop sr-note" data-pop="srnote" role="dialog" aria-label="Note rapide de journal">
          <h3 className="sr-pop-title">📝 Note rapide{current ? ` — ${current.name}` : ''}</h3>
          <input
            className="sr-input"
            aria-label="Texte de la note"
            autoFocus
            placeholder="Ce qui s’est passé aujourd’hui…"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void createNote()
            }}
          />
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label="Enregistrer la note" onClick={() => void createNote()}>
              Enregistrer
            </button>
            <button type="button" className="sr-btn" onClick={() => setNoteOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {consultFor && data && <ConsultView data={data} animalId={consultFor} onClose={() => setConsultFor(null)} />}
      {remOpen && (
        <div className="sr-pop sr-form" data-pop="srrem" role="dialog" aria-label="Nouveau rappel programmé">
          <h3 className="sr-pop-title">Rappel</h3>
          <p className="sr-hint">Notification locale à l’heure dite si l’appli est ouverte (jamais de rappel de médicament, §16.7).</p>
          <div className="sr-form-grid">
            <label className="sr-f-lbl">
              Date et heure
              <input className="sr-input" aria-label="Date et heure du rappel" type="datetime-local" value={remAt} onChange={(e) => setRemAt(e.target.value)} />
            </label>
            <label className="sr-f-lbl">
              Compagnon
              <select className="sr-input" aria-label="Compagnon concerné par le rappel" value={currentId ?? ''} onChange={(e) => { setCurrentId(e.target.value || null); void kv.saveKV('ui:animal', e.target.value) }}>
                {animals.length === 0 && <option value="">Aucun compagnon</option>}
                {animals.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="sr-f-lbl sr-f-wide">
              Message
              <input className="sr-input" aria-label="Message du rappel" autoFocus value={remMsg} onChange={(e) => setRemMsg(e.target.value)} placeholder="ex. Peser Moustique, appeler le véto…" />
            </label>
          </div>
          <div className="sr-pop-actions">
            <button type="button" className="sr-btn primary" aria-label="Créer le rappel" onClick={() => void createReminder()}>
              Créer le rappel
            </button>
            <button type="button" className="sr-btn" onClick={() => setRemOpen(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {animalForm && <AnimalForm initial={animalForm.initial} onSave={saveAnimal} onCancel={() => setAnimalForm(null)} />}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Suricate" />}
    </AppShell>
  )
}

export { dayKey }
