import { useEffect, useState } from 'react'
import '../../styles/06-racine.css'
import AppShell from '../../shared/AppShell'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { notify } from '../../shared/notify'
import { loadAppSettings, saveAppSettings, SETTINGS_EVENT } from '../../shared/Settings'
import { apps } from '../registry'
import CourbesView from './CourbesView'
import CycleView from './CycleView'
import HomeView from './HomeView'
import JournalView from './JournalView'
import Onboarding from './Onboarding'
import PreventifView from './PreventifView'
import ProfilView from './ProfilView'
import RapportsView from './RapportsView'
import RdvView from './RdvView'
import SettingsPanel from './SettingsPanel'
import TraitementsView from './TraitementsView'
import UrgenceCard from './UrgenceCard'
import { DEFAULT_RACINE_SETTINGS, emptyProfile, getProfile, listAttachments, listEvents, listRefs, TRACKERS, type EventType, type HealthEvent, type Profile, type RacineSettings, type RefEntity } from './store'
import { listQuestions } from './agenda'
import { backupFileName, exportData } from './io'
import { dispatchCmd, type AppCommands } from '../../shared/cmdbar'

const app = apps.find((a) => a.id === 'racine')!

type View = 'home' | 'journal' | 'courbes' | 'cycle' | 'rdv' | 'traitements' | 'profil' | 'preventif' | 'rapports'

const LABELS: [View, string][] = [
  ['home', 'Accueil'],
  ['journal', 'Journal'],
  ['courbes', 'Courbes'],
  ['cycle', 'Cycle'],
  ['rdv', 'RDV & ordonnances'],
  ['traitements', 'Traitements'],
  ['profil', 'Profil santé'],
  ['preventif', 'Préventif'],
  ['rapports', 'Rapports']
]

function loadSettings(): RacineSettings {
  const raw = loadAppSettings('racine') as Partial<RacineSettings>
  return {
    onboarded: raw.onboarded === true,
    trackers: { ...DEFAULT_RACINE_SETTINGS.trackers, ...(raw.trackers ?? {}) }
  }
}

export default function RacineApp() {
  const [view, setView] = useState<View>('home')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [toast, setToast] = useState('')
  const [events, setEvents] = useState<HealthEvent[]>([])
  const [refs, setRefs] = useState<RefEntity[]>([])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [urgence, setUrgence] = useState(false)
  const [settings, setSettings] = useState<RacineSettings>(loadSettings)

  const reload = async (): Promise<void> => {
    const [ev, rf, p] = await Promise.all([listEvents(), listRefs(), getProfile()])
    setEvents(ev)
    setRefs(rf)
    setProfile(p)
  }

  useEffect(() => {
    let alive = true
    void Promise.all([listEvents(), listRefs(), getProfile()])
      .then(([ev, rf, p]) => {
        if (alive) {
          setEvents(ev)
          setRefs(rf)
          setProfile(p)
        }
      })
      .catch(() => {
        if (alive) notify('Lecture impossible — état vide en mémoire, rien n’est écrit')
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const on = () => setSettings(loadSettings())
    window.addEventListener(SETTINGS_EVENT, on)
    return () => window.removeEventListener(SETTINGS_EVENT, on)
  }, [])

  useEffect(() => {
    const on = (e: Event) => setToast((e as CustomEvent<string>).detail ?? '')
    window.addEventListener('skouar:toast', on)
    return () => window.removeEventListener('skouar:toast', on)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(t)
  }, [toast])

  const persist = (s: RacineSettings): void => {
    setSettings(s)
    saveAppSettings('racine', { onboarded: s.onboarded, trackers: s.trackers }, true)
  }

  const onSettings = (patch: Partial<RacineSettings>): void => {
    persist({
      onboarded: patch.onboarded ?? settings.onboarded,
      trackers: { ...settings.trackers, ...(patch.trackers ?? {}) }
    })
  }

  if (!settings.onboarded) {
    return (
      <AppShell appId="racine" appName={app.name} logo={app.logo!}>
        <Onboarding onDone={(trackers) => persist({ onboarded: true, trackers })} />
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </AppShell>
    )
  }

  const activeTrackers = TRACKERS.filter((t) => settings.trackers[t] !== false)

  const sidebar = (
    <>
      <p className="ra-side-label">Racine</p>
      {LABELS.map(([v, label]) => (
        <button key={v} type="button" className={`ra-side-btn${view === v ? ' active' : ''}`} onClick={() => setView(v)}>
          {label}
        </button>
      ))}
    </>
  )

  // Commandes réelles de la barre commune (lot 6) : recherche journal (via bus racine) + sauvegardes JSON
  const doBackup = async (withAttachments: boolean): Promise<void> => {
    try {
      const attachments = withAttachments ? await listAttachments() : []
      const questions = await listQuestions()
      const json = await exportData(events, refs, profile ?? emptyProfile(), attachments, questions, withAttachments)
      const blob = new Blob([json], { type: 'application/json' })
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = backupFileName()
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      }
      notify(withAttachments ? 'Sauvegarde JSON exportée (avec pièces jointes) 💾' : 'Sauvegarde JSON exportée (sans pièces jointes) 💾')
    } catch {
      notify('Export impossible')
    }
  }
  const commands: AppCommands = {
    search: [
      {
        id: 'journal',
        label: 'Dans le journal (rechercher dans les notes)',
        placeholder: 'Rechercher dans les notes…',
        run: (q) => {
          setView('journal')
          dispatchCmd('racine', { type: 'search', q })
        }
      }
    ],
    backups: [
      { id: 'json-full', label: 'Exporter mes données Racine (JSON, avec pièces jointes)', hint: backupFileName(), run: () => void doBackup(true) },
      { id: 'json-light', label: 'Exporter sans les pièces jointes (JSON léger)', hint: backupFileName(), run: () => void doBackup(false) }
    ],
    help: [
      {
        title: 'Racine',
        items: [
          { keys: 'Ctrl+F', label: 'rechercher dans le journal (notes)' },
          { keys: 'Échap', label: 'ferme les popovers' }
        ]
      }
    ]
  }

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = LABELS.map(([v, label]) => ({ id: `view-${v}`, label: `Aller à la vue ${label}`, icon: '🧭', hint: 'vue', run: () => setView(v) }))
    cmds.push({ id: 'new-note', label: 'Nouvelle note au journal', icon: '✍️', keywords: 'créer ajouter entrée', run: () => setView('journal') })
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const b of commands.backups ?? []) cmds.push({ id: `bak-${b.id}`, label: b.label, icon: '⬇', hint: b.hint, run: b.run })
    return cmds
  })()

  return (
    <AppShell
      appId="racine"
      appName="Racine"
      logo={app.logo!}
      sidebarStart={{
        home: { onClick: () => setView('home'), current: view === 'home' }
      }}
      sidebar={sidebar}
      commands={commands}
      settingsPanel={
        <SettingsPanel events={events} refs={refs} profile={profile ?? emptyProfile()} settings={settings} onSettings={onSettings} onReload={reload} />
      }
    >
      {view === 'home' ? (
        <HomeView activeTrackers={activeTrackers} events={events} refs={refs} onUrgence={() => setUrgence(true)} onChanged={reload} />
      ) : view === 'traitements' ? (
        <TraitementsView events={events} refs={refs} onChanged={reload} />
      ) : view === 'cycle' ? (
        <CycleView events={events} onChanged={reload} />
      ) : view === 'rdv' ? (
        <RdvView events={events} onChanged={reload} />
      ) : view === 'preventif' ? (
        <PreventifView refs={refs} onChanged={reload} />
      ) : view === 'profil' ? (
        <ProfilView profile={profile ?? emptyProfile()} events={events} onChanged={reload} />
      ) : view === 'journal' ? (
        <JournalView events={events} onChanged={reload} />
      ) : view === 'courbes' ? (
        <CourbesView events={events} refs={refs} onChanged={reload} />
      ) : view === 'rapports' ? (
        <RapportsView events={events} refs={refs} profile={profile ?? emptyProfile()} />
      ) : (
        <section className="ra-view">
          <h2>{LABELS.find(([v]) => v === view)?.[1] ?? 'Racine'}</h2>
          <p className="ra-muted">Cette vue arrive dans une prochaine sous-partie.</p>
        </section>
      )}
      {urgence && profile && <UrgenceCard profile={profile} onClose={() => setUrgence(false)} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Racine" />}
    </AppShell>
  )
}
