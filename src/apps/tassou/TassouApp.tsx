import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileUp, File as FileIcon } from 'lucide-react'
import '../../styles/14-tassou.css'
import AppShell from '../../shared/AppShell'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { notify } from '../../shared/notify'
import { uid } from '../../shared/db'
import { apps } from '../registry'
import { dispatchCmd, onCmd, type AppCommands } from '../../shared/cmdbar'
import { loadAppSettings, saveAppSettings, SETTINGS_EVENT } from '../../shared/Settings'
import { zipFiles } from '../../shared/zip'
import { detectFile, formatLabel, type Detection } from './detect'
import { findTarget, matrixFor, QUALITY_LABELS, type Caps, type QualityLevel, type TargetDef } from './matrix'
import { detectCaps } from './caps'
import { BUILTIN_PROFILES, profileAppliesTo, type BuiltinProfile } from './profiles'
import { backupFileName, exportData } from './io'
import { runConversion } from './engine'
import type { Background } from './images'
import { outputName } from './naming'
import Comparator from './Comparator'
import SettingsPanel from './SettingsPanel'
import { db, DEFAULT_SETTINGS, kv, type Profile, type TassouSettings } from './store'

const app = apps.find((a) => a.id === 'tassou')!

export const MAX_FILE_BYTES = 200 * 1024 * 1024
export const MAX_QUEUE_BYTES = 500 * 1024 * 1024

type JobStatus = 'pending' | 'processing' | 'done' | 'error' | 'cancelled'

interface OutFile {
  name: string
  blob: Blob
  url: string
  size: number
}

interface JobResult {
  results: OutFile[]
  outFormat: string
  targetReached: boolean
  trials: number
  info?: string
}

interface QueueItem {
  id: string
  file: File
  name: string
  size: number
  det: Detection
  targetId: string
  quality: QualityLevel
  sizeTargetKo: string
  compress: boolean
  stripMeta: boolean
  background: Background
  bitrate: number
  status: JobStatus
  error?: string
  result?: JobResult
}

const fmtSize = (n: number): string => {
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`
  return `${(n / (1024 * 1024)).toFixed(2)} Mo`
}

export default function TassouApp() {
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [settings, setSettings] = useState<TassouSettings | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [caps, setCaps] = useState<Caps | null>(null)
  const [q, setQ] = useState('')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    const appS = loadAppSettings('tassou') as Partial<TassouSettings>
    kv.loadKV<Partial<TassouSettings>>('settings')
      .then((s) => {
        if (alive) setSettings({ ...DEFAULT_SETTINGS, ...appS, ...(s ?? {}) })
      })
      .catch(() => {
        if (alive) {
          setSettings({ ...DEFAULT_SETTINGS, ...appS })
          notify('Lecture des réglages impossible — valeurs par défaut en mémoire, rien n’est écrit')
        }
      })
    db.table<Profile, string>('profiles')
      .toArray()
      .then((p) => alive && setProfiles(p))
      .catch(() => alive && notify('Lecture des profils impossible — liste vide en mémoire'))
    detectCaps().then((c) => alive && setCaps(c))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const on = () => setSettings((prev) => ({ ...(prev ?? DEFAULT_SETTINGS), ...(loadAppSettings('tassou') as Partial<TassouSettings>) }))
    window.addEventListener(SETTINGS_EVENT, on)
    return () => window.removeEventListener(SETTINGS_EVENT, on)
  }, [])

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent): void => {
      if (queue.some((it) => it.status === 'pending' || it.status === 'processing' || it.result)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [queue])

  useEffect(() => {
    return onCmd<{ type: 'search'; q: string }>('tassou', (d) => {
      if (d.type === 'search') {
        setQ(d.q)
      }
    })
  }, [])

  const onSettings = (patch: Partial<TassouSettings>): void => {
    setSettings((prev) => {
      const next = { ...(prev ?? DEFAULT_SETTINGS), ...patch }
      void kv.saveKV('settings', next).catch(() => {})
      const { lastTarget, ...rest } = patch
      if (lastTarget !== undefined) void kv.saveKV('settings', next).catch(() => {})
      if (Object.keys(rest).length > 0) saveAppSettings('tassou', rest, true)
      return next
    })
  }

  const addFiles = useCallback(async (files: FileList | File[]): Promise<void> => {
    const list = Array.from(files)
    if (!list.length) return
    const total = queue.reduce((a, q2) => a + q2.size, 0)
    for (const f of list) {
      if (f.size > MAX_FILE_BYTES) {
        notify(`« ${f.name} » dépasse le plafond de 200 Mo par fichier — ignoré`)
        continue
      }
      if (total + f.size > MAX_QUEUE_BYTES) {
        notify(`File pleine : plafond de 500 Mo cumulés atteint — « ${f.name} » non ajouté`)
        break
      }
      const det = await detectFile(f)
      if (det.status === 'refused' || det.status === 'corrupt' || det.status === 'unknown') {
        setQueue((prev) => [
          ...prev,
          { id: uid(), file: f, name: f.name, size: f.size, det, targetId: '', quality: 'balanced', sizeTargetKo: '', compress: false, stripMeta: true, background: 'white', bitrate: 128, status: 'error', error: det.detail }
        ])
        continue
      }
      const m = matrixFor(det, caps ?? undefined)
      const previous = settings?.lastTarget[det.format ?? '']
      const target = (previous && findTarget(m.source, previous) ? previous : undefined) ?? m.targets[0]?.id ?? m.source?.recompress?.id ?? ''
      setQueue((prev) => [
        ...prev,
        { id: uid(), file: f, name: f.name, size: f.size, det, targetId: target, quality: 'balanced', sizeTargetKo: '', compress: false, stripMeta: settings?.stripMeta ?? true, background: 'white', bitrate: 128, status: 'pending' }
      ])
    }
  }, [queue, caps, settings])

  const patchItem = (id: string, patch: Partial<QueueItem>): void => {
    setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)))
  }

  const removeItem = (id: string): void =>
    setQueue((prev) => {
      const it = prev.find((x) => x.id === id)
      if (it?.result) for (const f of it.result.results) URL.revokeObjectURL(f.url)
      return prev.filter((x) => x.id !== id)
    })
  const clearQueue = (): void => {
    if (batchRunning || queue.some((it) => it.status === 'processing')) return
    setProfileDraft({})
    setQ('')
    setQueue((prev) => {
      for (const it of prev) if (it.result) for (const f of it.result.results) URL.revokeObjectURL(f.url)
      return []
    })
  }

  const [comparator, setComparator] = useState<{ beforeUrl: string; item: QueueItem } | null>(null)
  const [batchRunning, setBatchRunning] = useState(false)
  const cancelRef = useRef(false)
  const activeJobs = useRef(new Map<string, { cancelled: boolean }>())
  const [profileDraft, setProfileDraft] = useState<Record<string, string>>({})

  const runItem = async (it: QueueItem): Promise<boolean | undefined> => {
    const m = matrixFor(it.det, caps ?? undefined)
    const target = findTarget(m.source, it.targetId)
    if (!target) {
      patchItem(it.id, { status: 'error', error: 'Cible indisponible pour ce fichier' })
      return false
    }
    const job = { cancelled: false }
    activeJobs.current.set(it.id, job)
    patchItem(it.id, { status: 'processing', error: undefined })
    try {
      const sizeTargetBytes = it.sizeTargetKo.trim() ? Math.max(1, Number(it.sizeTargetKo)) * 1024 : undefined
      const r = await runConversion(it.file, it.det, target, { quality: it.compress || target.quality ? it.quality : 'balanced', sizeTargetBytes, background: it.background, bitrate: it.bitrate }, caps ?? { webpEncode: true, avifDecode: true, mp3Encode: true, oggEncode: false, heicDecode: true, compressionStream: true })
      if (job.cancelled) return
      const ext = r.outFormat === 'jpeg' ? 'jpg' : r.outFormat
      const results: OutFile[] = r.files.map((f) => {
        const name = f.name || outputName(it.name, ext, { prefix: settings?.namingPrefix, suffix: settings?.namingSuffix, numbering: settings?.numbering && r.files.length === 1 })
        return { name: r.files.length > 1 ? f.name : name, blob: f.blob, url: URL.createObjectURL(f.blob), size: f.blob.size }
      })
      const result: JobResult = { results, outFormat: r.outFormat, targetReached: r.targetReached, trials: r.trials, info: r.info }
      patchItem(it.id, { status: 'done', result })
      notify(`« ${it.name} » converti en ${r.outFormat.toUpperCase()}${r.files.length > 1 ? ` (${r.files.length} fichiers)` : ''}`)
      return true
    } catch (e) {
      if (job.cancelled) return
      const msg = e instanceof Error ? e.message : 'Conversion impossible'
      patchItem(it.id, { status: 'error', error: msg })
      return false
    } finally {
      if (activeJobs.current.get(it.id) === job) activeJobs.current.delete(it.id)
    }
  }

  const download = (it: QueueItem): void => {
    if (!it.result || !it.result.results.length) return
    const f = it.result.results[0]
    const a = document.createElement('a')
    a.href = f.url
    a.download = f.name
    a.click()
    notify(`Téléchargé : ${f.name}`)
  }

  const downloadZip = async (it: QueueItem): Promise<void> => {
    if (!it.result || it.result.results.length < 2) return
    const { blobToU8 } = await import('../../shared/zip')
    const entries = await Promise.all(it.result.results.map(async (f) => ({ name: f.name, data: await blobToU8(f.blob) })))
    const blob = await zipFiles(entries)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = outputName(it.name, 'zip', {})
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    notify('ZIP des résultats téléchargé')
  }

  const downloadBatch = async (): Promise<void> => {
    const { blobToU8 } = await import('../../shared/zip')
    const results = queue.filter((it) => it.status === 'done').flatMap((it, i) =>
      (it.result?.results ?? []).map((file, j) => ({ file, name: `${i + 1}-${j + 1}-${file.name}` }))
    )
    if (!results.length) return
    const entries = await Promise.all(results.map(async ({ file, name }) => ({ name, data: await blobToU8(file.blob) })))
    const blob = await zipFiles(entries)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'tassou-resultats.zip'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }

  const openComparator = (it: QueueItem): void => {
    if (!it.result?.results.length) return
    setComparator({ beforeUrl: URL.createObjectURL(it.file), item: it })
  }

  const runAll = async (): Promise<void> => {
    if (batchRunning || queue.some((it) => it.status === 'processing')) return
    setBatchRunning(true)
    cancelRef.current = false
    const pending = queue.filter((it) => it.status === 'pending' && it.targetId)
    let ok = 0
    let ko = 0
    for (const it of pending) {
      if (cancelRef.current) break
      const success = await runItem(it)
      if (success === true) ok++
      if (success === false) ko++
    }
    setBatchRunning(false)
    notify(`Lot terminé : ${ok} réussi(s)${ko ? `, ${ko} échec(s)` : ''}${cancelRef.current ? ' — annulé' : ''}`)
  }

  const cancelItem = (id: string): void => {
    const job = activeJobs.current.get(id)
    cancelRef.current = true
    if (!job) return
    job.cancelled = true
    patchItem(id, { status: 'cancelled' })
  }

  const moveItem = (id: string, dir: -1 | 1): void => {
    setQueue((prev) => {
      const i = prev.findIndex((x) => x.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      const [x] = next.splice(i, 1)
      next.splice(j, 0, x)
      return next
    })
  }

  const saveCustomProfile = async (it: QueueItem): Promise<void> => {
    const name = profileDraft[it.id]?.trim()
    if (!it.targetId || !name) return
    const p: Profile = {
      id: uid(),
      name,
      sourceKind: it.det.kind === 'unknown' || it.det.kind === 'refused' ? 'any' : it.det.kind,
      targetId: it.targetId,
      options: { quality: it.quality, sizeTargetKo: it.sizeTargetKo ? Number(it.sizeTargetKo) : undefined, stripMeta: it.stripMeta, bitrate: it.bitrate },
      createdAt: Date.now()
    }
    try {
      await db.table<Profile, string>('profiles').put(p)
      setProfiles((prev) => [p, ...prev])
      setProfileDraft((prev) => ({ ...prev, [it.id]: '' }))
      notify(`Profil « ${p.name} » enregistré`)
    } catch {
      notify('Profil non persisté (IDB indisponible)')
    }
  }

  const deleteProfile = async (id: string): Promise<void> => {
    try {
      await db.table<Profile, string>('profiles').delete(id)
      setProfiles((prev) => prev.filter((x) => x.id !== id))
      notify('Profil supprimé')
    } catch {
      notify('Suppression impossible')
    }
  }

  const applyProfile = (it: QueueItem, profile: BuiltinProfile): void => {
    const target = findTarget(matrixFor(it.det, caps ?? undefined).source, profile.targetId)
    if (!target || !profileAppliesTo(profile, it.det) || it.status !== 'pending') return
    const { quality, sizeTargetKo, stripMeta, bitrate } = profile.options
    patchItem(it.id, {
      targetId: target.id,
      quality: (quality as QualityLevel | undefined) ?? it.quality,
      sizeTargetKo: sizeTargetKo != null ? String(sizeTargetKo) : it.sizeTargetKo,
      stripMeta: typeof stripMeta === 'boolean' ? stripMeta : it.stripMeta,
      bitrate: typeof bitrate === 'number' ? bitrate : it.bitrate
    })
    notify(`Profil « ${profile.name} » appliqué`)
  }

  const qLower = q.trim().toLowerCase()
  const queueFiltered = useMemo(
    () => qLower ? queue.filter((it) => it.name.toLowerCase().includes(qLower) || (it.det.label ?? '').toLowerCase().includes(qLower)) : queue,
    [queue, qLower]
  )
  const hasResults = queue.some((it) => it.status === 'done' && it.result?.results.length)

  const commands: AppCommands = {
    search: [
      { id: 'queue', label: 'Dans la file Tassou', placeholder: 'Nom ou format…', run: (s) => dispatchCmd('tassou', { type: 'search', q: s }) }
    ],
    backups: settings
      ? [
          {
            id: 'json',
            label: 'Exporter mes données Tassou (JSON restaurable)',
            hint: backupFileName(),
            run: () => {
              try {
                const blob = new Blob([exportData(profiles, [], settings)], { type: 'application/json' })
                const a = document.createElement('a')
                a.href = URL.createObjectURL(blob)
                a.download = backupFileName()
                a.click()
                setTimeout(() => URL.revokeObjectURL(a.href), 4000)
                notify('Sauvegarde JSON exportée 💾')
              } catch {
                notify('Export impossible')
              }
            }
          }
        ]
      : [],
    help: [
      {
        title: 'Tassou',
        items: [
          { keys: 'glisser-déposer', label: 'ajouter des fichiers à la file' },
          { keys: 'Ctrl+F', label: 'rechercher dans la file' },
          { keys: 'Échap', label: 'fermer l’interface active' },
          { keys: 'Convertir tout', label: 'traiter les fichiers prêts dans l’ordre de la file' }
        ]
      },
      {
        title: 'Formats pris en charge',
        items: [
          { keys: 'Images', label: 'JPEG, PNG, WebP, BMP, GIF (1ʳᵉ image), SVG, HEIC, AVIF' },
          { keys: 'Audio', label: 'MP3, WAV, OGG, M4A, AAC, FLAC' },
          { keys: 'Documents', label: 'TXT, Markdown, HTML, CSV, JSON, PDF (→ images)' },
          { keys: 'Archives', label: 'ZIP, TAR, GZ, TAR.GZ — RAR refusé' }
        ]
      }
    ]
  }

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'import', label: 'Importer des fichiers à convertir/compresser', icon: '📥', keywords: 'ajouter ouvrir', run: () => inputRef.current?.click() },
      { id: 'clear-queue', label: 'Vider la file de conversion', icon: '🧹', keywords: 'supprimer tout', run: clearQueue }
    ]
    if (hasResults) cmds.push({ id: 'export-results', label: 'Exporter les résultats (ZIP)', icon: '⬇', run: downloadBatch })
    for (const action of commands.search ?? []) cmds.push({ id: `search-${action.id}`, label: action.label, icon: '🔍', run: () => action.run('') })
    for (const b of commands.backups ?? []) cmds.push({ id: `bak-${b.id}`, label: b.label, icon: '⬇', hint: b.hint, run: b.run })
    return cmds
  })()

  return (
    <AppShell
      appId="tassou"
      appName="Tassou"
      logo={app.logo!}
      commands={commands}
      sidebarStart={{
        home: { onClick: () => { setQ(''); document.getElementById('tassou-title')?.focus() }, current: true },
        import: <button type="button" className="app-sidebar-link" aria-label="Parcourir…" onClick={() => inputRef.current?.click()}>Importer des fichiers</button>
      }}
      settingsPanel={settings ? <SettingsPanel settings={settings} onSettings={onSettings} onRestore={async () => {
        const [savedProfiles, savedSettings] = await Promise.all([db.table<Profile, string>('profiles').toArray(), kv.loadKV<Partial<TassouSettings>>('settings')])
        setProfiles(savedProfiles)
        const restored = { ...DEFAULT_SETTINGS, ...savedSettings }
        setSettings(restored)
        saveAppSettings('tassou', restored)
      }} /> : undefined}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        className="tassou-hidden-input"
        aria-label="Parcourir des fichiers"
        onChange={(e) => {
          void addFiles(e.target.files ?? [])
          e.target.value = ''
        }}
      />
      <section
        className={`tassou-workspace${dragOver ? ' is-dragging' : ''}`}
        aria-labelledby="tassou-title"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          void addFiles(e.dataTransfer.files)
        }}
      >
        <h1 id="tassou-title" tabIndex={-1}>Convertir des fichiers</h1>
        {queue.length === 0 ? (
          <>
            <div className="tassou-drop skouar-drop-zone" data-drop-target="">
              <div className="tassou-drop-inner">
                <FileUp size={36} strokeWidth={1.5} aria-hidden />
                <p className="tassou-drop-title">Dépose tes fichiers ici</p>
                <button type="button" className="tassou-btn primary" onClick={() => inputRef.current?.click()}>
                  Choisir des fichiers
                </button>
              </div>
            </div>
            <p className="tassou-drop-sub">Images, audio, documents et archives</p>
          </>
        ) : (
          <section className="tassou-queue" aria-label="File de conversion">
            <div className="tassou-queue-head">
              <div className="tassou-queue-actions">
                <button type="button" className="tassou-btn ghost" onClick={() => inputRef.current?.click()}>+ Ajouter des fichiers</button>
                <button type="button" className="tassou-btn primary" disabled={!queue.some((it) => it.status === 'pending' && it.targetId) || batchRunning || queue.some((it) => it.status === 'processing')} onClick={() => void runAll()}>
                  {batchRunning ? 'Conversion en cours…' : 'Convertir tout'}
                </button>
                {batchRunning && <button type="button" className="tassou-btn" onClick={() => cancelItem(queue.find((it) => it.status === 'processing')?.id ?? '')}>Annuler le lot</button>}
              </div>
              <button type="button" className="tassou-btn ghost" disabled={batchRunning || queue.some((it) => it.status === 'processing')} onClick={clearQueue}>Vider la file</button>
            </div>
            {!queueFiltered.length && <p className="tassou-empty">Aucun fichier ne correspond à la recherche.</p>}
            <ul className="tassou-list">
              {queueFiltered.map((it) => {
                const matrix = matrixFor(it.det, caps ?? undefined)
                const target = findTarget(matrix.source, it.targetId)
                const available = [...matrix.targets, ...(matrix.source?.recompress ? [matrix.source.recompress] : [])]
                const compatibleProfiles = [...BUILTIN_PROFILES, ...profiles.map((profile) => ({ ...profile, label: profile.name }))].filter(
                  (profile) => profileAppliesTo(profile, it.det) && available.some((candidate) => candidate.id === profile.targetId)
                )
                const result = it.result
                const processing = it.status === 'processing'
                const pending = it.status === 'pending'
                const status = pending ? (target ? 'Prêt' : 'Indisponible') : processing ? 'En cours' : it.status === 'done' ? 'Terminé' : it.status === 'error' ? 'Échec' : 'Annulé'
                return (
                  <li key={it.id} className={`tassou-item st-${it.status}`}>
                    <div className="tassou-row">
                      <div className="tassou-item-main">
                        <FileIcon size={18} aria-hidden />
                        <span className="tassou-item-name" title={it.name}>{it.name}</span>
                      </div>
                      <div className="tassou-format">
                        <span>{formatLabel(it.det.format ?? '')}</span>
                        {(result || available.length > 0) && <span aria-hidden>→</span>}
                        {result ? <strong>{formatLabel(result.outFormat)}</strong> : available.length > 0 && (
                          <select
                            aria-label={`Format de sortie pour ${it.name}`}
                            value={it.targetId}
                            disabled={!pending || batchRunning}
                            onChange={(e) => {
                              patchItem(it.id, { targetId: e.target.value })
                              if (settings && it.det.format) onSettings({ lastTarget: { ...settings.lastTarget, [it.det.format]: e.target.value } })
                            }}
                          >
                            {available.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
                          </select>
                        )}
                      </div>
                      <p className="tassou-status" data-status={it.status} role="status">{status}</p>
                      <div className="tassou-row-actions">
                        {result && (
                          <>
                            <button type="button" className="tassou-btn" onClick={() => result.results.length === 1 ? download(it) : void downloadZip(it)}>
                              {result.results.length === 1 ? 'Télécharger' : 'Télécharger le ZIP'}
                            </button>
                            {it.det.kind === 'image' && result.results.length === 1 && <button type="button" className="tassou-btn ghost" onClick={() => openComparator(it)}>Comparer</button>}
                          </>
                        )}
                        {(pending || it.status === 'cancelled' || it.status === 'error') && target && <button type="button" className="tassou-btn ghost" disabled={batchRunning || queue.some((job) => job.status === 'processing')} onClick={() => void runItem(it)}>{pending ? 'Convertir' : 'Réessayer'}</button>}
                        {processing ? (
                          <button type="button" className="tassou-btn ghost" onClick={() => cancelItem(it.id)}>Annuler</button>
                        ) : (
                          <button type="button" className="tassou-btn ghost" aria-label={`Retirer ${it.name}`} disabled={batchRunning} onClick={() => removeItem(it.id)}>Retirer</button>
                        )}
                      </div>
                    </div>
                    {it.error && <p className="tassou-item-error">{it.error}</p>}
                    {it.det.status === 'extension-mismatch' && <p className="tassou-warn">{it.det.detail}</p>}
                    {result && (!result.targetReached || result.info) && (
                      <p className="tassou-item-meta">
                        {result.info}
                        {!result.targetReached && ` Taille cible non atteinte · ${fmtSize(result.results.reduce((total, file) => total + file.size, 0))} après ${result.trials} essais.`}
                      </p>
                    )}
                    {pending && (
                      <details className="tassou-details">
                        <summary>Options</summary>
                        <fieldset className="tassou-item-controls" disabled={batchRunning}>
                          {target?.quality && (
                            <>
                              <label className="tassou-field">
                                <span>Compresser en même temps</span>
                                <input type="checkbox" checked={it.compress} onChange={(e) => patchItem(it.id, { compress: e.target.checked })} />
                              </label>
                              <label className="tassou-field">
                                <span>Niveau</span>
                                <select value={it.quality} onChange={(e) => patchItem(it.id, { quality: e.target.value as QualityLevel })}>
                                  {(Object.keys(QUALITY_LABELS) as QualityLevel[]).map((k) => (
                                    <option key={k} value={k}>
                                      {QUALITY_LABELS[k]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </>
                          )}
                          {target?.sizeTarget && (
                            <label className="tassou-field">
                              <span>Taille cible (Ko)</span>
                              <input
                                type="number"
                                min={1}
                                inputMode="numeric"
                                value={it.sizeTargetKo}
                                placeholder="ex. 500"
                                onChange={(e) => patchItem(it.id, { sizeTargetKo: e.target.value })}
                              />
                            </label>
                          )}
                          {target?.stripMeta && (
                            <label className="tassou-field check">
                              <input type="checkbox" checked={it.stripMeta} onChange={(e) => patchItem(it.id, { stripMeta: e.target.checked })} />
                              <span>Retirer EXIF et localisation</span>
                            </label>
                          )}
                          {target?.id === 'jpeg' && (
                            <label className="tassou-field">
                              <span>Fond (transparence)</span>
                              <select value={it.background} onChange={(e) => patchItem(it.id, { background: e.target.value as Background })}>
                                <option value="white">Blanc</option>
                                <option value="black">Noir</option>
                              </select>
                            </label>
                          )}
                          {target?.announcements.length ? (
                            <ul className="tassou-announce">{target.announcements.map((announcement) => <li key={announcement}>{announcement}</li>)}</ul>
                          ) : null}
                          {compatibleProfiles.length > 0 && (
                            <label className="tassou-field">
                              <span>Appliquer un profil</span>
                              <select value="" onChange={(e) => {
                                const profile = compatibleProfiles.find((entry) => entry.id === e.target.value)
                                if (profile) applyProfile(it, profile)
                              }}>
                                <option value="" disabled>Choisir un profil</option>
                                {compatibleProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
                              </select>
                            </label>
                          )}
                          <label className="tassou-field">
                            <span>Nom du profil personnalisé</span>
                            <input value={profileDraft[it.id] ?? ''} onChange={(e) => setProfileDraft((prev) => ({ ...prev, [it.id]: e.target.value }))} />
                          </label>
                          <button type="button" className="tassou-btn ghost" disabled={!it.targetId || !profileDraft[it.id]?.trim()} onClick={() => void saveCustomProfile(it)}>Enregistrer le profil</button>
                          {compatibleProfiles.filter((profile) => profiles.some((saved) => saved.id === profile.id)).map((profile) => (
                            <button key={profile.id} type="button" className="tassou-btn ghost" onClick={() => void deleteProfile(profile.id)}>Supprimer le profil « {profile.name} »</button>
                          ))}
                          <button type="button" className="tassou-btn ghost" aria-label="Monter dans la file" onClick={() => moveItem(it.id, -1)}>↑</button>
                          <button type="button" className="tassou-btn ghost" aria-label="Descendre dans la file" onClick={() => moveItem(it.id, 1)}>↓</button>
                        </fieldset>
                      </details>
                    )}
                  </li>
                )
              })}
            </ul>
            {hasResults && <button type="button" className="tassou-btn ghost tassou-batch-export" onClick={() => void downloadBatch().catch(() => notify('Export ZIP impossible'))}>Exporter les résultats (ZIP)</button>}
          </section>
        )}
      </section>
      {comparator && comparator.item.result && (
        <Comparator
          beforeUrl={comparator.beforeUrl}
          afterUrl={comparator.item.result.results[0].url}
          beforeLabel={`${comparator.item.name} (${fmtSize(comparator.item.size)})`}
          afterLabel={`${comparator.item.result.results[0].name} (${fmtSize(comparator.item.result.results[0].size)})`}
          onClose={() => {
            URL.revokeObjectURL(comparator.beforeUrl)
            setComparator(null)
          }}
        />
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Tassou" />}
    </AppShell>
  )
}
