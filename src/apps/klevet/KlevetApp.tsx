import { useCallback, useEffect, useRef, useState } from 'react'
import '../../styles/17-klevet.css'
import AppShell from '../../shared/AppShell'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { apps } from '../registry'
import { dispatchCmd, onCmd, type AppCommands } from '../../shared/cmdbar'
import { decodeAudio, encodeWav } from '../tassou/audio'
import { detectCaps } from '../tassou/caps'
import { acquireEditLock, type EditLock } from '../tres/tabLock'
import { wholeSegment, type Marker, type SaveState } from './model'
import type { EditSegment } from './edit'
import { pcmToBuffer } from './audioBuffer'
import {
  deleteProject,
  getSource,
  listMarkersOf,
  listProjects,
  listSourcesOf,
  replaceMarkers,
  saveMarkers,
  saveProject,
  saveSource,
  sourceAsFile,
  type ProjectRow
} from './store'
import EditorView from './EditorView'
import RecorderView from './RecorderView'
import { buildProjectPackage, importProjectPackage, PackageError } from './package'
import type { SourceRow } from './store'

const app = apps.find((a) => a.id === 'klevet')!

interface OpenState {
  project: ProjectRow
  sources: Map<string, Float32Array[]>
  sourceRows: SourceRow[]
  markers: Marker[]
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

const safeName = (s: string): string => s.replace(/[\\/:*?"<>|]/g, '_').trim() || 'projet'

export default function KlevetApp() {
  const [view, setView] = useState<'home' | 'editor' | 'record'>('home')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [open, setOpen] = useState<OpenState | null>(null)
  const [q, setQ] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [readOnly, setReadOnly] = useState(false)
  const [mp3Ok, setMp3Ok] = useState(false)

  useEffect(() => {
    void detectCaps().then((c) => setMp3Ok(!!c.mp3Encode)).catch(() => setMp3Ok(false))
  }, [])
  const [dragOver, setDragOver] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const lockRef = useRef<EditLock | null>(null)

  useEffect(() => () => lockRef.current?.release(), [])

  const reload = useCallback(async (): Promise<void> => {
    try {
      setProjects(await listProjects())
    } catch {
      notify('Lecture des projets impossible — liste vide en mémoire, rien n’est écrit')
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    return onCmd<{ type: 'search'; q: string }>('klevet', (d) => {
      if (d.type === 'search') setQ(d.q)
    })
  }, [])

  const persist = useCallback(async (p: ProjectRow): Promise<void> => {
    setSaveState('saving')
    try {
      await saveProject(p)
      setSaveState('saved')
    } catch {
      setSaveState('error')
      notify('Échec d’enregistrement — le projet reste utilisable en session')
    }
  }, [])

  const openInEditor = useCallback(async (p: ProjectRow): Promise<void> => {
    try {
      const rows = await listSourcesOf(p.id)
      if (!rows.some((r) => r.id === p.sourceId)) {
        notify('Source audio introuvable pour ce projet')
        return
      }
      const sources = new Map<string, Float32Array[]>()
      for (const r of rows) {
        const { buffer } = await decodeAudio(sourceAsFile(r))
        const chans: Float32Array[] = []
        for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c))
        sources.set(r.id, chans)
      }
      const markers = await listMarkersOf(p.id)
      lockRef.current?.release()
      lockRef.current = null
      const l = await acquireEditLock(`klevet-edit:${p.id}`)
      if (l.granted) lockRef.current = l
      setReadOnly(!l.granted)
      if (!l.granted) notify('Projet déjà ouvert en édition dans un autre onglet — lecture seule ici')
      setOpen({ project: p, sources, sourceRows: rows, markers })
      setView('editor')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Ouverture impossible')
    }
  }, [])

  const onEdit = useCallback(
    (segments: EditSegment[], markers: Marker[]): void => {
      setOpen((o) => {
        if (!o) return o
        const p = { ...o.project, segments, updatedAt: Date.now() }
        setSaveState('saving')
        void (async () => {
          try {
            await saveProject(p)
            await replaceMarkers(p.id, markers)
            setSaveState('saved')
          } catch {
            setSaveState('error')
            notify('Échec d’enregistrement — le montage reste en session')
          }
        })()
        return { ...o, project: p }
      })
    },
    []
  )

  const createProjectFromFile = useCallback(
    async (file: File, markers: Marker[] = []): Promise<void> => {
      let buffer: AudioBuffer
      try {
        ;({ buffer } = await decodeAudio(file))
      } catch (e) {
        notify(e instanceof Error ? e.message : 'Audio illisible — fichier corrompu ou codec indisponible ici')
        return
      }
      const now = Date.now()
      const pid = uid()
      const sid = uid()
      const p: ProjectRow = {
        id: pid,
        name: file.name.replace(/\.[^.]+$/, '') || 'Prise audio',
        sourceId: sid,
        duration: buffer.duration,
        sampleRate: buffer.sampleRate,
        channels: buffer.numberOfChannels,
        segments: [wholeSegment(sid, uid(), buffer.duration)],
        createdAt: now,
        updatedAt: now
      }
      setSaveState('saving')
      try {
        await saveSource(pid, { id: sid, name: file.name, mime: file.type || 'audio/wav', size: file.size, blob: file })
        await saveProject(p)
        if (markers.length) await saveMarkers(pid, markers)
        setSaveState('saved')
      } catch {
        setSaveState('error')
        notify('Échec d’enregistrement du projet — réessaie ou exporte le WAV depuis la session')
        return
      }
      void reload()
      await openInEditor(p)
    },
    [openInEditor, reload]
  )

  const onRecordDone = useCallback(
    async (res: { blob: Blob; name: string; markers: Marker[]; duration: number; sampleRate: number; channels: number }): Promise<void> => {
      const file = new File([res.blob], res.name, { type: 'audio/wav' })
      setView('home')
      await createProjectFromFile(file, res.markers)
    },
    [createProjectFromFile]
  )

  const exportWav = useCallback((): void => {
    if (!open) return
    const rows = Array.from(open.sources.values())
    if (!rows.length) return
    const blob = encodeWav(pcmToBuffer(rows[0], open.project.sampleRate))
    downloadBlob(blob, `${safeName(open.project.name)}.wav`)
    notify('Export WAV téléchargé')
  }, [open])

  const rename = useCallback(
    (name: string): void => {
      setOpen((o) => {
        if (!o) return o
        const p = { ...o.project, name, updatedAt: Date.now() }
        void persist(p)
        return { ...o, project: p }
      })
    },
    [persist]
  )

  const removeProject = useCallback(
    async (p: ProjectRow): Promise<void> => {
      try {
        await deleteProject(p.id)
        notify(`« ${p.name} » supprimé`)
        void reload()
      } catch {
        notify('Suppression impossible')
      }
    },
    [reload]
  )

  const importRefPkg = useRef<HTMLInputElement>(null)

  const importPackage = useCallback(async (file: File): Promise<void> => {
    try {
      const p = await importProjectPackage(file)
      notify(`Projet « ${p.name} » importé en nouveau projet`)
      void reload()
    } catch (e) {
      notify(e instanceof PackageError ? `Paquet refusé : ${e.message}` : 'Import impossible — aucun projet créé')
    }
  }, [reload])

  const onDrop = useCallback(
    (e: React.DragEvent): void => {
      e.preventDefault()
      setDragOver(false)
      const f = e.dataTransfer.files?.[0]
      if (f) void createProjectFromFile(f)
    },
    [createProjectFromFile]
  )

  const qLower = q.trim().toLowerCase()
  const visible = qLower ? projects.filter((p) => p.name.toLowerCase().includes(qLower)) : projects

  const commands: AppCommands = {
    search: [{ id: 'projects', label: 'Dans les projets Klevet', placeholder: 'Nom de projet…', run: (s) => dispatchCmd('klevet', { type: 'search', q: s }) }],
    contentExports: view === 'editor' && open
      ? [
          { id: 'panel', label: `Ouvrir les exports de « ${open.project.name} »`, hint: 'WAV, MP3, extraits marqueurs (ZIP)', run: () => dispatchCmd('klevet', { type: 'open-export' }) },
          { id: 'pkg', label: `Exporter le projet éditable (.klevet.zip)`, hint: 'manifeste versionné + sources', run: () => dispatchCmd('klevet', { type: 'export-package' }) },
          { id: 'wav', label: `Exporter la source « ${open.project.name} » en WAV`, hint: 'fichier d’origine, PCM 16 bits', run: exportWav }
        ]
      : [],
    help: [
      {
        title: 'Klevet',
        items: [
          { keys: 'Espace', label: 'lecture / pause' },
          { keys: 'Glisser sur la forme d’onde', label: 'sélectionner une plage' },
          { keys: 'Clic sur la forme d’onde', label: 'déplacer la tête de lecture' },
          { keys: '＋ / － / Ajuster', label: 'zoom avant, arrière, ajuster à la piste' },
          { keys: 'Boucler la sélection', label: 'répéter la plage sélectionnée' },
          { keys: 'Échap', label: 'fermer l’interface active' }
        ]
      }
    ]
  }

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'home', label: 'Accueil Klevet', icon: '🏠', run: () => setView('home') },
      { id: 'record', label: 'Nouvel enregistrement (micro)', icon: '🎙', keywords: 'créer capturer prise', run: () => setView('record') },
      { id: 'import-audio', label: 'Ouvrir un fichier audio', icon: '📥', keywords: 'importer wav mp3', run: () => importRef.current?.click() },
      { id: 'import-pkg', label: 'Importer un projet (.klevet.zip)', icon: '🗜', keywords: 'restaurer sauvegarde', run: () => importRefPkg.current?.click() },
      ...projects.slice(0, 8).map((p) => ({ id: `proj-${p.id}`, label: `Ouvrir « ${p.name} » dans l’éditeur`, icon: '🎛', run: () => void openInEditor(p) }))
    ]
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const e of commands.contentExports ?? []) cmds.push({ id: `exp-${e.id}`, label: e.label, icon: '⬇', hint: e.hint, run: e.run })
    return cmds
  })()

  const sidebar = (
    <>
      <p className="kl-side-label">Projets récents</p>
      {projects.slice(0, 8).map((p) => (
        <button key={p.id} type="button" className="kl-side-btn" onClick={() => void openInEditor(p)}>
          {p.name}
        </button>
      ))}
      {projects.length === 0 && <p className="kl-side-hint">Aucun projet pour l’instant.</p>}
    </>
  )

  return (
    <AppShell appId="klevet" appName="Klevet" logo={app.logo!} commands={commands} sidebarStart={{ home: { onClick: () => setView('home'), current: view === 'home' }, create: <button type="button" className="app-sidebar-link" onClick={() => setView('record')}>Nouvel enregistrement</button>, import: <button type="button" className="app-sidebar-link" aria-label="Ouvrir un audio" onClick={() => importRef.current?.click()}>Importer un audio</button> }} sidebar={sidebar}>
      <input
        ref={importRef}
        type="file"
        accept="audio/*,.wav,.mp3,.flac,.m4a,.ogg,.opus,.aac"
        className="kl-hidden"
        aria-label="Ouvrir un fichier audio"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void createProjectFromFile(f)
          e.target.value = ''
        }}
      />
      {view === 'home' && (
        <section
          className={`kl-home skouar-drop-zone${dragOver ? ' drag' : ''}`}
          data-drop-target=""
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <h2 className="kl-home-title">Ouvrir, enregistrer, écouter.</h2>
          <div className="kl-home-actions">
            <button type="button" className="kl-cta primary" onClick={() => importRef.current?.click()}>
              📂 Ouvrir un audio
              <span>WAV, MP3, FLAC, M4A, OGG… décodé sur l’appareil — ton fichier reste intact</span>
            </button>
            <button type="button" className="kl-cta" onClick={() => setView('record')}>
              🎤 Enregistrer
              <span>une prise au micro, avec marqueurs, ouverte aussitôt dans l’éditeur</span>
            </button>
          </div>
          <p className="kl-hint">Dépose un fichier audio dans cette zone.</p>
          <div>
            <button type="button" className="kl-mini" onClick={() => importRefPkg.current?.click()}>
              📥 Importer un projet (.klevet.zip)
            </button>
            <input
              ref={importRefPkg}
              type="file"
              accept=".zip,application/zip"
              className="kl-hidden"
              aria-label="Importer un projet Klevet"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importPackage(f)
                e.target.value = ''
              }}
            />
          </div>
          <h3 className="kl-home-sub">Projets récents</h3>
          {!visible.length && <p className="kl-empty">{projects.length ? 'Aucun projet ne correspond à la recherche.' : 'Aucun projet pour l’instant — ouvre un audio ou enregistre une prise.'}</p>}
          <ul className="kl-list">
            {visible.map((p) => (
              <li key={p.id} className="kl-row">
                <button type="button" className="kl-row-main" onClick={() => void openInEditor(p)}>
                  <strong>{p.name}</strong>
                  <span>
                    {p.channels} ch · {p.sampleRate} Hz · {p.duration.toFixed(1)} s · {new Date(p.updatedAt).toLocaleString('fr-FR')}
                  </span>
                </button>
                <button type="button" className="kl-row-del" aria-label={`Supprimer ${p.name}`} onClick={() => void removeProject(p)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view === 'record' && <RecorderView onDone={(r) => void onRecordDone(r)} onCancel={() => setView('home')} />}
      {view === 'editor' && open && (
        <EditorView
          project={open.project}
          sources={open.sources}
          sourceRows={open.sourceRows}
          markers={open.markers}
          readOnly={readOnly}
          saveState={saveState}
          mp3Ok={mp3Ok}
          onRename={rename}
          onEdit={onEdit}
          onClose={() => {
            setView('home')
            setOpen(null)
            void reload()
          }}
        />
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Klevet" />}
    </AppShell>
  )
}
