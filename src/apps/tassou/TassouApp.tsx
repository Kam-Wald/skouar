import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { BUILTIN_PROFILES, USE_CASES, profileAppliesTo, type BuiltinProfile } from './profiles'
import { backupFileName, exportData } from './io'
import { runConversion } from './engine'
import type { Background } from './images'
import { outputName } from './naming'
import Comparator from './Comparator'
import SettingsPanel from './SettingsPanel'
import { db, DEFAULT_SETTINGS, HISTORY_LIMIT, kv, type Profile, type RecentJob, type TassouSettings } from './store'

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

const samplePngFile = async (): Promise<File> => {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 64, 64)
  g.addColorStop(0, '#0d9488')
  g.addColorStop(1, '#99f6e4')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 28px sans-serif'
  ctx.fillText('T', 22, 42)
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), 'image/png'))
  return new File([blob], 'exemple-tassou.png', { type: 'image/png' })
}

const sampleCsvFile = (): File =>
  new File(['id;nom;prix\n00123;Café;3,50\n00124;"Thé\nvert";4,20\n'], 'exemple-tassou.csv', { type: 'text/csv' })

const sampleZipFile = async (): Promise<File> => {
  const blob = await zipFiles([
    { name: 'dossier/note.txt', data: 'Bonjour Tassou\n' },
    { name: 'dossier/sous/autre.txt', data: 'Deuxi�me fichier\n' }
  ])
  return new File([blob], 'exemple-tassou.zip', { type: 'application/zip' })
}

const sampleWavFile = (): File => {
  const rate = 8000
  const n = 1600
  const data = new Uint8Array(44 + n * 2)
  const w = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) data[o + i] = s.charCodeAt(i)
  }
  w(0, 'RIFF')
  new DataView(data.buffer).setUint32(4, 36 + n * 2, true)
  w(8, 'WAVE')
  w(12, 'fmt ')
  new DataView(data.buffer).setUint32(16, 16, true)
  new DataView(data.buffer).setUint16(20, 1, true)
  new DataView(data.buffer).setUint16(22, 1, true)
  new DataView(data.buffer).setUint32(24, rate, true)
  new DataView(data.buffer).setUint32(28, rate * 2, true)
  new DataView(data.buffer).setUint16(32, 2, true)
  new DataView(data.buffer).setUint16(34, 16, true)
  w(36, 'data')
  new DataView(data.buffer).setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    new DataView(data.buffer).setInt16(44 + i * 2, Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 12000), true)
  }
  return new File([data], 'exemple-tassou.wav', { type: 'audio/wav' })
}

const EXAMPLES: { label: string; kind: string; make: () => Promise<File> | File }[] = [
  { label: 'Image PNG exemple', kind: 'image', make: samplePngFile },
  { label: 'CSV exemple', kind: 'document', make: sampleCsvFile },
  { label: 'ZIP exemple', kind: 'archive', make: sampleZipFile },
  { label: 'Audio WAV exemple', kind: 'audio', make: sampleWavFile }
]

export default function TassouApp() {
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [settings, setSettings] = useState<TassouSettings | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [history, setHistory] = useState<RecentJob[]>([])
  const [caps, setCaps] = useState<Caps | null>(null)
  const [q, setQ] = useState('')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [searchScope, setSearchScope] = useState<'queue' | 'history'>('queue')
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
    db.table<RecentJob, string>('recentJobs')
      .reverse()
      .sortBy('createdAt')
      .then((h) => alive && setHistory(h.slice(-50).reverse()))
      .catch(() => alive && setHistory([]))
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
    return onCmd<{ type: 'search'; scope: 'queue' | 'history'; q: string }>('tassou', (d) => {
      if (d.type === 'search') {
        setSearchScope(d.scope)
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
      const target = m.targets[0]?.id ?? settings?.lastTarget[det.format ?? ''] ?? ''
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
    setQueue((prev) => {
      for (const it of prev) if (it.result) for (const f of it.result.results) URL.revokeObjectURL(f.url)
      return []
    })
  }

  const [comparator, setComparator] = useState<{ beforeUrl: string; item: QueueItem } | null>(null)
  const [batchRunning, setBatchRunning] = useState(false)
  const cancelRef = useRef(false)
  const abortedRef = useRef<Set<string>>(new Set())
  const [profileDraft, setProfileDraft] = useState('')

  const pushHistory = async (h: Omit<RecentJob, 'id' | 'createdAt'>): Promise<void> => {
    const entry: RecentJob = { ...h, id: uid(), createdAt: Date.now() }
    try {
      await db.table<RecentJob, string>('recentJobs').put(entry)
      const all = await db.table<RecentJob, string>('recentJobs').orderBy('createdAt').toArray()
      if (all.length > HISTORY_LIMIT) {
        const excess = all.slice(0, all.length - HISTORY_LIMIT)
        await db.table<RecentJob, string>('recentJobs').bulkDelete(excess.map((e) => e.id))
      }
      setHistory((prev) => [entry, ...prev].slice(0, HISTORY_LIMIT))
    } catch {
      notify('Historique non persisté (IDB indisponible) — conservé en mémoire')
      setHistory((prev) => [entry, ...prev].slice(0, HISTORY_LIMIT))
    }
  }

  const runItem = async (it: QueueItem): Promise<void> => {
    const m = matrixFor(it.det, caps ?? undefined)
    const target = findTarget(m.source, it.targetId)
    if (!target) {
      patchItem(it.id, { status: 'error', error: 'Cible indisponible pour ce fichier' })
      return
    }
    patchItem(it.id, { status: 'processing', error: undefined })
    try {
      const sizeTargetBytes = it.sizeTargetKo.trim() ? Math.max(1, Number(it.sizeTargetKo)) * 1024 : undefined
      const r = await runConversion(it.file, it.det, target, { quality: it.compress || target.quality ? it.quality : 'balanced', sizeTargetBytes, background: it.background, bitrate: it.bitrate }, caps ?? { webpEncode: true, avifDecode: true, mp3Encode: true, oggEncode: false, heicDecode: true, compressionStream: true })
      const ext = r.outFormat === 'jpeg' ? 'jpg' : r.outFormat
      const results: OutFile[] = r.files.map((f, i) => {
        const name = f.name || outputName(it.name, ext, { prefix: settings?.namingPrefix, suffix: settings?.namingSuffix, numbering: settings?.numbering && r.files.length === 1 })
        return { name: r.files.length > 1 ? f.name : name, blob: f.blob, url: URL.createObjectURL(f.blob), size: f.blob.size }
      })
      const total = results.reduce((a, x) => a + x.size, 0)
      if (abortedRef.current.has(it.id)) return
      const result: JobResult = { results, outFormat: r.outFormat, targetReached: r.targetReached, trials: r.trials, info: r.info }
      patchItem(it.id, { status: 'done', result })
      await pushHistory({ name: it.name, fromFormat: it.det.format ?? '', toFormat: r.outFormat, fromSize: it.size, toSize: total, status: 'done' })
      notify(`« ${it.name} » converti en ${r.outFormat.toUpperCase()}${r.files.length > 1 ? ` (${r.files.length} fichiers)` : ''}`)
    } catch (e) {
      if (abortedRef.current.has(it.id)) return
      const msg = e instanceof Error ? e.message : 'Conversion impossible'
      patchItem(it.id, { status: 'error', error: msg })
      await pushHistory({ name: it.name, fromFormat: it.det.format ?? '', toFormat: target.id, fromSize: it.size, toSize: 0, status: 'error', note: msg })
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
    if (batchRunning) return
    setBatchRunning(true)
    cancelRef.current = false
    const pending = queue.filter((it) => it.status === 'pending')
    let ok = 0
    let ko = 0
    for (const it of pending) {
      if (cancelRef.current) break
      await runItem(it)
      const cur = queue.find((x) => x.id === it.id)
      if (cur?.status === 'done') ok++
      else if (cur?.status === 'error') ko++
    }
    setBatchRunning(false)
    notify(`Lot terminé : ${ok} réussi(s)${ko ? `, ${ko} échec(s)` : ''}${cancelRef.current ? ' — annulé' : ''}`)
  }

  const cancelItem = (id: string): void => {
    abortedRef.current.add(id)
    cancelRef.current = true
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

  const saveCustomProfile = async (): Promise<void> => {
    const it = queue.find((x) => x.status === 'pending') ?? queue[0]
    if (!it || !profileDraft.trim()) return
    const p: Profile = {
      id: uid(),
      name: profileDraft.trim(),
      sourceKind: it.det.kind === 'unknown' || it.det.kind === 'refused' ? 'any' : it.det.kind,
      targetId: it.targetId,
      options: { quality: it.quality, sizeTargetKo: it.sizeTargetKo ? Number(it.sizeTargetKo) : undefined, stripMeta: it.stripMeta, bitrate: it.bitrate },
      createdAt: Date.now()
    }
    try {
      await db.table<Profile, string>('profiles').put(p)
      setProfiles((prev) => [p, ...prev])
      setProfileDraft('')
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

  const applyProfile = (p: BuiltinProfile): void => {
    setQueue((prev) =>
      prev.map((it) => {
        if (it.status !== 'pending' || !profileAppliesTo(p, it.det)) return it
        const m = matrixFor(it.det, caps ?? undefined)
        const target = findTarget(m.source, p.targetId)
        if (!target) return it
        return { ...it, targetId: target.id, quality: (p.options.quality as QualityLevel) ?? it.quality, sizeTargetKo: p.options.sizeTargetKo != null ? String(p.options.sizeTargetKo) : it.sizeTargetKo, stripMeta: typeof p.options.stripMeta === 'boolean' ? p.options.stripMeta : it.stripMeta, bitrate: typeof p.options.bitrate === 'number' ? p.options.bitrate : it.bitrate }
      })
    )
    notify(`Profil « ${p.name} » appliqué aux fichiers compatibles`)
  }

  const qLower = q.trim().toLowerCase()
  const queueFiltered = useMemo(
    () => (qLower && searchScope === 'queue' ? queue.filter((it) => it.name.toLowerCase().includes(qLower) || (it.det.label ?? '').toLowerCase().includes(qLower)) : queue),
    [queue, qLower, searchScope]
  )
  const historyFiltered = useMemo(
    () => (qLower && searchScope === 'history' ? history.filter((h) => h.name.toLowerCase().includes(qLower) || h.toFormat.toLowerCase().includes(qLower)) : history),
    [history, qLower, searchScope]
  )

  const clearHistory = async (): Promise<void> => {
    try {
      await db.table<RecentJob, string>('recentJobs').clear()
      setHistory([])
      notify('Historique effacé')
    } catch {
      notify('Effacement impossible (IDB indisponible)')
    }
  }

  const commands: AppCommands = {
    search: [
      { id: 'queue', label: 'Dans la file Tassou', placeholder: 'Nom ou format…', run: (s) => dispatchCmd('tassou', { type: 'search', scope: 'queue', q: s }) },
      { id: 'history', label: "Dans l'historique Tassou", placeholder: 'Nom ou format…', run: (s) => dispatchCmd('tassou', { type: 'search', scope: 'history', q: s }) }
    ],
    contentExports: queue.some((it) => it.status === 'done' && it.result?.results.length)
      ? [{ id: 'results', label: 'Exporter les résultats disponibles (ZIP)', run: downloadBatch }]
      : [],
    backups: settings
      ? [
          {
            id: 'json',
            label: 'Exporter mes données Tassou (JSON restaurable)',
            hint: backupFileName(),
            run: () => {
              try {
                const blob = new Blob([exportData(profiles, history, settings)], { type: 'application/json' })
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
          { keys: 'Ctrl+F', label: 'rechercher dans la file ou l’historique' },
          { keys: 'Échap', label: 'fermer l’interface active' },
          { keys: 'Entrée', label: 'lancer la conversion depuis le formulaire prêt' }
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
      { id: 'clear-queue', label: 'Vider la file de conversion', icon: '🧹', keywords: 'supprimer tout', run: () => clearQueue() },
      { id: 'clear-history', label: 'Vider l’historique des conversions', icon: '🗑', keywords: 'supprimer effacer', run: () => void clearHistory() }
    ]
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const e of commands.contentExports ?? []) cmds.push({ id: `exp-${e.id}`, label: e.label, icon: '⬇', run: e.run })
    for (const b of commands.backups ?? []) cmds.push({ id: `bak-${b.id}`, label: b.label, icon: '⬇', hint: b.hint, run: b.run })
    return cmds
  })()

  const sidebar = (
    <>
      <p className="tassou-side-label">File</p>
      <p className="tassou-side-hint">{queue.length} fichier(s) — {fmtSize(queue.reduce((a, it) => a + it.size, 0))}</p>
      <button type="button" className="tassou-side-btn" disabled={!queue.length} onClick={clearQueue}>
        Vider la file
      </button>
      <p className="tassou-side-label">Historique</p>
      <p className="tassou-side-hint">{history.length} conversion(s) mémorisée(s) (50 max)</p>
    </>
  )

  return (
    <AppShell
      appId="tassou"
      appName="Tassou"
      logo={app.logo!}
      commands={commands}
      sidebarStart={{
        import: <button type="button" className="app-sidebar-link" aria-label="Parcourir…" onClick={() => inputRef.current?.click()}>Importer des fichiers</button>
      }}
      sidebar={sidebar}
      settingsPanel={settings ? <SettingsPanel settings={settings} onSettings={onSettings} onClearHistory={() => void clearHistory()} /> : undefined}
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
        className={`tassou-drop skouar-drop-zone${dragOver ? ' over' : ''}`}
        data-drop-target=""
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          void addFiles(e.dataTransfer.files)
        }}
      >
        <div className="tassou-drop-inner">
          <p className="tassou-drop-title">Dépose tes fichiers ici</p>
          <p className="tassou-drop-sub">ou</p>
          <button type="button" className="tassou-btn primary" onClick={() => inputRef.current?.click()}>
            Parcourir
          </button>
          {!queue.length && (
            <div className="tassou-cats" aria-label="Catégories et exemples">
              {['Image', 'Audio', 'Document', 'Archive'].map((c) => (
                <div key={c} className="tassou-cat">
                  <span className="tassou-cat-name">{c}</span>
                </div>
              ))}
              <div className="tassou-examples">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    className="tassou-example"
                    onClick={() => void Promise.resolve(ex.make()).then((f) => void addFiles([f]))}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="tassou-profiles" aria-label="Profils">
        {profiles.map((p) => (
          <span key={p.id} className="tassou-profile-chip custom">
            <button type="button" title={`Appliquer « ${p.name} »`} onClick={() => applyProfile({ id: p.id, name: p.name, label: p.name, sourceKind: p.sourceKind, targetId: p.targetId, options: p.options })}>
              {p.name}
            </button>
            <button type="button" className="tassou-profile-del" aria-label={`Supprimer le profil ${p.name}`} onClick={() => void deleteProfile(p.id)}>
              ×
            </button>
          </span>
        ))}
        {BUILTIN_PROFILES.map((p) => (
          <button key={p.id} type="button" className="tassou-profile-chip" title={p.label} onClick={() => applyProfile(p)}>
            {p.name}
          </button>
        ))}
        <span className="tassou-profile-save">
          <input
            type="text"
            value={profileDraft}
            placeholder="Nom du profil perso…"
            aria-label="Nom du profil personnalisé"
            onChange={(e) => setProfileDraft(e.target.value)}
          />
          <button type="button" className="tassou-btn ghost" disabled={!profileDraft.trim() || !queue.length} onClick={() => void saveCustomProfile()}>
            Enregistrer comme profil
          </button>
        </span>
      </section>
      {queue.some((x) => x.status === 'pending') && (
        <section className="tassou-usecases" aria-label="Pour quoi faire ?">
          <p className="tassou-side-label">Pour quoi faire ?</p>
          <div className="tassou-usecase-row">
            {USE_CASES.map((u) => {
              const p = BUILTIN_PROFILES.find((b) => b.id === u.profileId)
              return (
                <button
                  key={u.id}
                  type="button"
                  className="tassou-usecase"
                  title={u.explanation}
                  disabled={!p}
                  onClick={() => p && applyProfile(p)}
                >
                  <strong>{u.name}</strong>
                  <span>{u.label}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <section className="tassou-queue" aria-label="File de conversion">
        <div className="tassou-queue-head">
          <h2>File</h2>
          <span className="tassou-queue-actions">
            <button type="button" className="tassou-btn primary" disabled={!queue.some((x) => x.status === 'pending') || batchRunning} onClick={() => void runAll()}>
              {batchRunning ? 'Conversion en cours…' : 'Convertir tout'}
            </button>
            {batchRunning && (
              <button type="button" className="tassou-btn" onClick={() => cancelItem(queue.find((x) => x.status === 'processing')?.id ?? '')}>
                Annuler
              </button>
            )}
            <button type="button" className="tassou-btn ghost" disabled={!queue.length} onClick={clearQueue}>
              Vider la file
            </button>
          </span>
        </div>
        {!queueFiltered.length && <p className="tassou-empty">{queue.length ? 'Aucun fichier ne correspond à la recherche.' : 'Aucun fichier déposé pour l’instant.'}</p>}
        <ul className="tassou-list">
          {queueFiltered.map((it) => {
            const m = matrixFor(it.det, caps ?? undefined)
            const target = findTarget(m.source, it.targetId)
            return (
              <li key={it.id} className={`tassou-item st-${it.status}`}>
                <div className="tassou-item-main">
                  <span className="tassou-item-name" title={it.name}>
                    {it.name}
                  </span>
                  <span className="tassou-item-meta">
                    {it.det.label} · {fmtSize(it.size)}
                    {it.det.status === 'extension-mismatch' && <em className="tassou-warn"> — {it.det.detail}</em>}
                  </span>
                </div>
                {it.status === 'error' ? (
                  <p className="tassou-item-error">{it.error}</p>
                ) : it.status === 'done' && it.result ? (
                  <div className="tassou-item-controls">
                    <span className="tassou-item-meta">
                      → {it.result.outFormat.toUpperCase()} · {it.result.results.length > 1 ? `${it.result.results.length} fichiers · ` : ''}
                      {fmtSize(it.result.results.reduce((a, f) => a + f.size, 0))}
                      {it.result.info && <> · {it.result.info}</>}
                      {it.result.results.reduce((a, f) => a + f.size, 0) < it.size ? (
                        <strong className="tassou-gain"> −{Math.round((1 - it.result.results.reduce((a, f) => a + f.size, 0) / it.size) * 100)}%</strong>
                      ) : (
                        <em className="tassou-warn"> la sortie grossit</em>
                      )}
                    </span>
                    {!it.result.targetReached && (
                      <p className="tassou-item-error">Taille cible non atteinte — poids obtenu : {fmtSize(it.result.results.reduce((a, f) => a + f.size, 0))} ({it.result.trials} essais)</p>
                    )}
                    {it.result.results.length === 1 ? (
                      <button type="button" className="tassou-btn primary" onClick={() => download(it)}>
                        Télécharger
                      </button>
                    ) : (
                      <button type="button" className="tassou-btn primary" onClick={() => void downloadZip(it)}>
                        Télécharger le ZIP
                      </button>
                    )}
                    {it.det.kind === 'image' && it.result.results.length === 1 && (
                      <button type="button" className="tassou-btn" onClick={() => openComparator(it)}>
                        Comparer
                      </button>
                    )}
                    <button type="button" className="tassou-btn ghost" onClick={() => removeItem(it.id)}>
                      Retirer
                    </button>
                  </div>
                ) : (
                  <div
                    className="tassou-item-controls"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && it.status === 'pending' && it.targetId) {
                        e.preventDefault()
                        void runItem(it)
                      }
                    }}
                  >
                    <label className="tassou-field">
                      <span>Cible</span>
                      <select
                        value={it.targetId}
                        disabled={!m.targets.length}
                        onChange={(e) => {
                          patchItem(it.id, { targetId: e.target.value })
                          if (settings && it.det.format) onSettings({ lastTarget: { ...settings.lastTarget, [it.det.format]: e.target.value } })
                        }}
                      >
                        {!m.targets.length && <option value="">Indisponible sur cet appareil</option>}
                        {m.targets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                        {m.source?.recompress && <option value={m.source.recompress.id}>{m.source.recompress.label}</option>}
                      </select>
                    </label>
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
                    {it.status === 'processing' ? (
                      <button type="button" className="tassou-btn" onClick={() => cancelItem(it.id)}>
                        Annuler
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="tassou-btn primary"
                        disabled={!it.targetId}
                        onClick={() => void runItem(it)}
                      >
                        Convertir (Entrée)
                      </button>
                    )}
                    {it.status === 'pending' && (
                      <>
                        <button type="button" className="tassou-btn ghost" aria-label="Monter dans la file" onClick={() => moveItem(it.id, -1)}>
                          ↑
                        </button>
                        <button type="button" className="tassou-btn ghost" aria-label="Descendre dans la file" onClick={() => moveItem(it.id, 1)}>
                          ↓
                        </button>
                      </>
                    )}
                    <button type="button" className="tassou-btn ghost" onClick={() => removeItem(it.id)}>
                      Retirer
                    </button>
                  </div>
                )}
                {target && target.announcements.length > 0 && (
                  <ul className="tassou-announce">
                    {target.announcements.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                )}
                <p className="tassou-status" data-status={it.status}>
                  {it.status === 'pending' ? 'En attente' : it.status === 'processing' ? 'En traitement' : it.status === 'done' ? 'Terminé' : it.status === 'error' ? 'Échec' : 'Annulé'}
                </p>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="tassou-history" aria-label="Historique des conversions">
        <div className="tassou-queue-head">
          <h2>Historique</h2>
          <button type="button" className="tassou-btn ghost" disabled={!history.length} onClick={() => void clearHistory()}>
            Effacer l’historique
          </button>
        </div>
        <p className="tassou-side-hint">Les noms de fichiers font partie des données locales et des sauvegardes. Le retéléchargement d’un résultat n’est possible que dans la session en cours.</p>
        {!historyFiltered.length && <p className="tassou-empty">{history.length ? 'Aucune entrée ne correspond à la recherche.' : 'Aucune conversion mémorisée pour l’instant — les 50 dernières apparaîtront ici.'}</p>}
        <ul className="tassou-list">
          {historyFiltered.map((h) => (
            <li key={h.id} className="tassou-item st-done">
              <div className="tassou-item-main">
                <span className="tassou-item-name" title={h.name}>
                  {h.name}
                </span>
                <span className="tassou-item-meta">
                  {formatLabel(h.fromFormat)} → {formatLabel(h.toFormat)} · {fmtSize(h.fromSize)} → {fmtSize(h.toSize)} · {new Date(h.createdAt).toLocaleString('fr-FR')}
                </span>
              </div>
            </li>
          ))}
        </ul>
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
