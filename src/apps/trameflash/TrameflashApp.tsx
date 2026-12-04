import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Play, Pause, Scissors, Trash2, Plus, Download, Film, Music, Type, Image as ImageIcon, Mic } from 'lucide-react'
import AppShell from '../../shared/AppShell'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { notify } from '../../shared/notify'
import { apps } from '../registry'
import {
  FORMAT_SIZE, addAudio, addClip, addSubtitle, addTitle, clipAt, createVariant, defaultFx,
  exportSrt, fxToCssFilter, maxTransitionOut, moveClip, musicGainAt, newProject, parseSrt,
  removeClip, replaceClipMedia, splitClip, totalDuration,
  SPEEDS, sourcePos,
  type ClipFx, type FilterName, type MediaMeta, type Project, type TitleStyle
} from './model'
import { delProject, getProject, listMedia, listProjects, listTitleStyles, mediaUsage, putMedia, putProject, delMedia, saveTitleStyles, type MediaRow, uid } from './store'
import { exportCaps, renderProject, type RenderProgress } from './render'
import { estimatePackageBytes, exportProjectPackage, importProjectPackage } from './package'
import RecorderPanel from './RecorderPanel'
import { consumeHandoff, dataUrlToBlob, listHandoffs, type HandoffItem } from '../../shared/handoff'
import SilencePanel from './SilencePanel'
import '../../styles/18-trameflash.css'

const app = apps.find((a) => a.id === 'trameflash')!
const ACCEPT = 'video/*,audio/*,image/*'

const cropStyle = (crop?: { x: number; y: number; w: number; h: number } | null): React.CSSProperties => {
  if (!crop || crop.w >= 0.999 && crop.h >= 0.999) return {}
  return {
    objectFit: 'cover',
    transformOrigin: '0 0',
    transform: `translate(${(-crop.x * 100) / crop.w}%, ${(-crop.y * 100) / crop.h}%) scale(${1 / crop.w}, ${1 / crop.h})`
  }
}

const fmtTime = (s: number): string => {
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

async function probeMedia(file: File): Promise<Omit<MediaMeta, 'id'> & { blob: Blob }> {
  const mime = file.type || 'application/octet-stream'
  const kind: MediaMeta['kind'] = mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('image/') ? 'image' : 'image'
  let duration: number | null = null
  let width: number | null = null
  let height: number | null = null
  const url = URL.createObjectURL(file)
  try {
    if (kind === 'video' || kind === 'audio') {
      const el = document.createElement(kind === 'video' ? 'video' : 'audio') as HTMLVideoElement
      el.preload = 'metadata'
      const meta = await new Promise<dong>((resolve) => {
        el.onloadedmetadata = () => resolve({ d: el.duration, w: (el as HTMLVideoElement).videoWidth || null, h: (el as HTMLVideoElement).videoHeight || null })
        el.onerror = () => resolve({ d: NaN, w: null, h: null })
        el.src = url
        setTimeout(() => resolve({ d: NaN, w: null, h: null }), 4000)
      })
      duration = Number.isFinite(meta.d) && meta.d > 0 ? meta.d : null
      width = meta.w
      height = meta.h
    } else {
      const img = new Image()
      await new Promise<void>((resolve) => {
        img.onload = () => { width = img.naturalWidth; height = img.naturalHeight; resolve() }
        img.onerror = () => resolve()
        img.src = url
        setTimeout(resolve, 4000)
      })
    }
  } finally {
    URL.revokeObjectURL(url)
  }
  return { name: file.name, kind, mime, size: file.size, duration, width, height, blob: file }
}
type dong = { d: number; w: number | null; h: number | null }

export default function TrameflashApp(): JSX.Element {
  const [view, setView] = useState<'home' | 'editor'>('home')
  const [projects, setProjects] = useState<Project[]>([])
  const [project, setProject] = useState<Project | null>(null)
  const [media, setMedia] = useState<MediaRow[]>([])
  const [selMedia, setSelMedia] = useState<string | null>(null)
  const [selClip, setSelClip] = useState<string | null>(null)
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [zoom, setZoom] = useState(40) // px par seconde
  const [exporting, setExporting] = useState<RenderProgress | null>(null)
  const [homeQuery, setHomeQuery] = useState('')
  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))
  const [inbox, setInbox] = useState<HandoffItem[]>(() => listHandoffs('trameflash'))
  const [titleStyles, setTitleStyles] = useState<TitleStyle[]>([])
  useEffect(() => { void listTitleStyles().then(setTitleStyles) }, [])
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [selSub, setSelSub] = useState<string | null>(null)
  const [burnSubs, setBurnSubs] = useState(true)
  const [silenceFor, setSilenceFor] = useState<string | null>(null)
  const [silenceUndo, setSilenceUndo] = useState<Project | null>(null)
  const srtRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const fileRef2 = useRef<HTMLInputElement>(null)
  const mediaUrls = useRef(new Map<string, string>())

  const reload = useCallback(async () => {
    setProjects(await listProjects())
  }, [])
  useEffect(() => { void reload() }, [reload])

  const openProject = useCallback(async (id: string) => {
    const p = await getProject(id)
    if (!p) { notify('Projet introuvable'); return }
    setProject(p)
    setMedia(await listMedia(p.parentId ?? id))
    setPlayhead(0)
    setSelClip(null)
    setView('editor')
  }, [])

  const save = useCallback(async (p: Project) => {
    setProject(p)
    await putProject(p)
    void reload()
  }, [reload])

  const receiveHandoff = async (item: HandoffItem): Promise<void> => {
    if (!item.dataUrl) { notify('Fichier téléchargé séparément — importe-le via « Importer » dans un projet'); return }
    const blob = dataUrlToBlob(item.dataUrl)
    // projet de réception dédié
    let target = projects.find((p) => p.name === 'Reçus de Skouar' && !p.parentId)
    if (!target) {
      target = newProject('Reçus de Skouar')
      await putProject(target)
      void reload()
    }
    const probed = await probeMedia(new File([blob], item.name, { type: item.mime }))
    await putMedia({ ...probed, id: uid(), projectId: target.id })
    consumeHandoff('trameflash', item.id)
    setInbox(listHandoffs('trameflash'))
    notify(`« ${item.name} » ajouté au projet « Reçus de Skouar »`)
    await openProject(target.id)
  }

  const create = async (): Promise<void> => {
    const name = window.prompt('Nom du projet ?', `Projet ${new Date().toLocaleDateString('fr-FR')}`)
    if (!name) return
    const p = newProject(name.trim())
    await putProject(p)
    void reload()
    await openProject(p.id)
  }

  const importFiles = async (files: FileList | File[]): Promise<void> => {
    if (!project) return
    for (const file of files) {
      try {
        const probed = await probeMedia(file)
        const row: MediaRow = { ...probed, id: uid(), projectId: project.id }
        await putMedia(row)
      } catch {
        notify(`« ${file.name} » illisible ou non pris en charge`)
      }
    }
    setMedia(await listMedia(project.id))
    notify('Média(s) importé(s)')
  }

  const removeMedia = async (m: MediaRow): Promise<void> => {
    if (!project) return
    const uses = mediaUsage(project, m.id)
    if (uses.length && !window.confirm(`« ${m.name} » est utilisé par : ${uses.join(', ')}. Retirer quand même ?`)) return
    await delMedia(m.id)
    setMedia(await listMedia(project.id))
    setSelMedia(null)
  }

  const urlOf = (id: string): string => {
    const row = media.find((m) => m.id === id)
    if (!row) return ''
    let u = mediaUrls.current.get(id)
    if (!u) { u = URL.createObjectURL(row.blob); mediaUrls.current.set(id, u) }
    return u
  }

  const selectedMedia = media.find((m) => m.id === selMedia) ?? null
  const selectedClip = project?.clips.find((c) => c.id === selClip) ?? null
  const total = project ? totalDuration(project) : 0
  const current = project ? clipAt(project, playhead) : null

  const doExport = async (): Promise<void> => {
    if (!project || exporting) return
    const caps = exportCaps()
    if (!caps.mime) { notify('Aucun encodeur vidéo disponible sur ce navigateur'); return }
    const sources = new Map(media.map((m) => [m.id, { meta: m, url: urlOf(m.id) }]))
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setExporting({ t: 0, total, phase: 'préparation' })
    try {
      const renderP = burnSubs || project.subtitles.length === 0 ? project : { ...project, subtitles: [] }
      const blob = await renderProject(renderP, sources, {
        mime: caps.mime,
        signal: ctrl.signal,
        onProgress: (p) => setExporting(p)
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${project.name.replace(/[^\w-]+/g, '_')}.${caps.mp4 ? 'mp4' : 'webm'}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      notify(`Export terminé (${caps.label}, ${(blob.size / 1048576).toFixed(1)} Mo)`)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify(`Export échoué : ${(e as Error).message}`)
    } finally {
      setExporting(null)
      abortRef.current = null
    }
  }

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'home', label: 'Accueil Trameflash', icon: '🏠', run: () => { setView('home'); setProject(null) } },
      { id: 'new', label: 'Nouveau projet', icon: '➕', keywords: 'créer', run: () => void create() },
      { id: 'import', label: 'Importer un projet (.trameflash.zip)', icon: '📥', keywords: 'ouvrir restaurer sauvegarde', run: () => fileRef.current?.click() },
      { id: 'search', label: 'Rechercher un projet', icon: '🔍', keywords: 'trouver filtrer', run: () => { setView('home'); setHomeQuery('') } },
      ...(view === 'editor' && project ? [{ id: 'export', label: `Exporter la vidéo « ${project.name} »`, icon: '⬇', keywords: 'rendre télécharger mp4 webm', run: () => void doExport() }] : []),
      ...projects.filter((p) => !p.parentId).slice(0, 8).map((p) => ({ id: `proj-${p.id}`, label: `Ouvrir le projet « ${p.name} »`, icon: '🎬', run: () => void openProject(p.id) }))
    ]
    return cmds
  })()

  // --- Aperçu ---
  const previewRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!playing || !project) return
    const iv = setInterval(() => setPlayhead((t) => Math.min(total, t + 0.1)), 100)
    return () => clearInterval(iv)
  }, [playing, project, total])
  useEffect(() => { if (playhead >= total && total > 0) setPlaying(false) }, [playhead, total])

  const sidebar = (
    <nav aria-label="Trameflash">
      <input hidden ref={fileRef} type="file" accept=".zip,application/zip" onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try {
          const { project: p, media: rows } = await importProjectPackage(f)
          await putProject(p)
          for (const r of rows) await putMedia(r)
          void reload()
          notify(`Sauvegarde « ${p.name} » ouverte (${rows.length} média(s))`)
          await openProject(p.id)
        } catch (err) { notify(`Sauvegarde illisible : ${(err as Error).message}`) }
      }} />
      {project && <button type="button" className="db-btn" onClick={() => project && void save({ ...project, updatedAt: Date.now() }).then(() => notify('Projet enregistré'))}>Enregistrer</button>}
    </nav>
  )

  return (
    <AppShell appId="trameflash" appName="Trameflash" logo={app.logo!} sidebarStart={{ home: { onClick: () => { setView('home'); setProject(null) }, current: view === 'home' }, create: <button type="button" className="app-sidebar-link" onClick={() => void create()}>Nouveau projet</button>, import: <button type="button" className="app-sidebar-link" aria-label="Ouvrir une sauvegarde (.zip)…" onClick={() => fileRef.current?.click()}>Importer un projet (.zip)</button> }} sidebar={sidebar}>
      {view === 'home' && (
        <section className="tf-home">
          <h1>Trameflash</h1>
          <p className="tf-muted">Monte tes vidéos, ajoute du son, pose un titre — le rendu reste sur cet appareil.</p>
          <div className="tf-home-actions">
            <button type="button" className="db-btn primary" onClick={() => void create()}><Plus size={15} aria-hidden /> Nouveau projet</button>
          </div>
          {inbox.length > 0 && (
            <>
              <h2>Boîte de réception 🎬</h2>
              <ul className="tf-inbox">
                {inbox.map((item) => (
                  <li key={item.id}>
                    <span>{item.name} <small className="tf-muted">— de {item.fromApp}</small></span>
                    {item.dataUrl
                      ? <button type="button" className="db-btn" onClick={() => void receiveHandoff(item)}>Ajouter à un projet</button>
                      : <small className="tf-muted">{item.note ?? 'fichier lourd'}</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <h2>Projets récents</h2>
          <input className="tf-search" type="search" aria-label="Rechercher un projet" placeholder="Rechercher un projet…"
            value={homeQuery} onChange={(e) => setHomeQuery(e.target.value)} />
          {projects.length === 0 && <p className="tf-muted">Aucun projet pour l’instant.</p>}
          <div className="tf-project-list">
            {projects.filter((p) => !p.parentId).filter((p) => !homeQuery.trim() || p.name.toLowerCase().includes(homeQuery.trim().toLowerCase())).map((p) => (
              <button key={p.id} type="button" className="tf-project-card" onClick={() => void openProject(p.id)}>
                <Film size={20} aria-hidden />
                <span className="tf-project-name">{p.name}</span>
                <small>{FORMAT_SIZE[p.format].label} · {p.clips.length} clip(s) · mod. {new Date(p.updatedAt).toLocaleString('fr-FR')}</small>
                {projects.filter((v) => v.parentId === p.id).map((v) => (
                  <button key={v.id} type="button" className="tf-project-card variant" onClick={() => void openProject(v.id)}>
                    <Film size={16} aria-hidden />
                    <span className="tf-project-name">{v.name}</span>
                    <small>{FORMAT_SIZE[v.format].label} · {v.clips.length} clip(s) · variante</small>
                  </button>
                ))}
                <span className="tf-project-del" role="button" tabIndex={0} aria-label={`Supprimer ${p.name}`}
                  onClick={(e) => { e.stopPropagation(); if (window.confirm(`Supprimer « ${p.name} » ?`)) void delProject(p.id).then(reload) }}>✕</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {view === 'editor' && project && silenceFor && (
        <SilencePanel project={project} item={project.audio.find((a) => a.id === silenceFor)!}
          media={media.find((m) => m.id === project.audio.find((a) => a.id === silenceFor)?.mediaId)}
          urlOf={urlOf}
          onApply={async (np) => { setSilenceUndo(project); await save(np); setTimeout(() => setSilenceUndo(null), 30000) }}
          onClose={() => setSilenceFor(null)} />
      )}
      {view === 'editor' && project && voiceOpen && (
        <RecorderPanel project={project} projectId={project.id} playhead={playhead}
          onDone={async (p, row) => { await putMedia(row); await save(p); setMedia(await listMedia(p.id)) }}
          onClose={() => setVoiceOpen(false)} />
      )}
      {view === 'editor' && project && (
        <section className="tf-editor">
          <header className="tf-editor-head">
            <input className="tf-project-name" aria-label="Nom du projet" value={project.name}
              onChange={(e) => void save({ ...project, name: e.target.value })} />
            <select aria-label="Format de sortie" value={project.format} onChange={(e) => void save({ ...project, format: e.target.value as Project['format'] })}>
              {Object.entries(FORMAT_SIZE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <span className="tf-muted">{fmtTime(total)}</span>
            <button type="button" className="db-btn" onClick={() => setVoiceOpen(true)} title="Enregistrer une voix off depuis la tête de lecture"><Mic size={15} aria-hidden /> Voix off</button>
            <button type="button" className="db-btn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Lecture'}>
              {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
            </button>
            {!project.parentId && <button type="button" className="db-btn" title="Créer une version courte verticale (9:16) à partir de ce montage — mêmes médias, timeline indépendante"
              onClick={async () => {
                const v = createVariant(project, `${project.name} — court`, '9:16')
                await putProject(v)
                void reload()
                await openProject(v.id)
                notify('Version courte 9:16 créée')
              }}>⇱ Version 9:16</button>}
            {project.parentId && <button type="button" className="db-btn" onClick={() => void openProject(project.parentId!)}>Voir le montage d’origine</button>}
            <button type="button" className="db-btn" title={`Sauvegarder le projet avec ses médias (${(estimatePackageBytes(media, project) / 1048576).toFixed(1)} Mo estimés)`}
              onClick={async () => {
                try {
                  const blob = await exportProjectPackage(project, media)
                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `${project.name.replace(/[^\w-]+/g, '_')}.trameflash.zip`
                  a.click()
                  setTimeout(() => URL.revokeObjectURL(url), 60_000)
                  notify(`Sauvegarde exportée (${(blob.size / 1048576).toFixed(1)} Mo)`)
                } catch (err) { notify(`Sauvegarde échouée : ${(err as Error).message}`) }
              }}><Download size={15} aria-hidden /> Sauvegarder (.zip)</button>
            {exporting ? (
              <button type="button" className="db-btn" onClick={() => abortRef.current?.abort()}>
                Annuler ({Math.round((exporting.t / exporting.total) * 100)} %)
              </button>
            ) : (
              <>
                {project.subtitles.length > 0 && <label className="tf-burn"><input type="checkbox" checked={burnSubs} onChange={(e) => setBurnSubs(e.target.checked)} /> Incruster les sous-titres</label>}
                <button type="button" className="db-btn primary" onClick={() => void doExport()}><Download size={15} aria-hidden /> Exporter ({exportCaps().label})</button>
              </>
            )}
          </header>
          <div className="tf-editor-body">
            <aside className="tf-library" aria-label="Bibliothèque de médias">
              <div className="tf-library-head">
                <strong>Médias</strong>
                <button type="button" className="db-btn" onClick={() => fileRef2.current?.click()}><Plus size={13} aria-hidden /> Importer</button>
                <input hidden ref={fileRef2} type="file" accept={ACCEPT} multiple onChange={(e) => { if (e.target.files) void importFiles(e.target.files); e.target.value = '' }} />
              </div>
              <ul className="tf-media-list">
                {media.map((m) => (
                  <li key={m.id}>
                    <button type="button" className={`tf-media-item${selMedia === m.id ? ' active' : ''}`} onClick={() => setSelMedia(m.id)}>
                      {m.kind === 'video' && <Film size={15} aria-hidden />}
                      {m.kind === 'audio' && <Music size={15} aria-hidden />}
                      {m.kind === 'image' && <ImageIcon size={15} aria-hidden />}
                      <span className="tf-media-name">{m.name}</span>
                      <small>{m.kind}{m.duration ? ` · ${fmtTime(m.duration)}` : ''}{m.width ? ` · ${m.width}×${m.height}` : ''}</small>
                    </button>
                    <button type="button" className="tf-mini danger" aria-label={`Retirer ${m.name}`} onClick={() => void removeMedia(m)}>✕</button>
                  </li>
                ))}
                {media.length === 0 && <li className="tf-muted">Dépose des vidéos, images ou sons ici.</li>}
              </ul>
              {selectedMedia && (
                <div className="tf-media-actions">
                  {selectedMedia.kind !== 'audio' && <button type="button" className="db-btn" onClick={() => { void save(addClip(project, selectedMedia)); setSelClip(project.clips[project.clips.length - 1]?.id ?? null) }}>+ Ajouter à la timeline</button>}
                  {selectedMedia.kind === 'audio' && <button type="button" className="db-btn" onClick={() => void save(addAudio(project, selectedMedia))}>+ Ajouter comme piste audio</button>}
                </div>
              )}
            </aside>
            <div className="tf-center">
              <div className="tf-preview" ref={previewRef} style={{ aspectRatio: `${FORMAT_SIZE[project.format].width} / ${FORMAT_SIZE[project.format].height}` }}>
                {current && (() => {
                  const m = media.find((x) => x.id === current.mediaId)
                  if (!m) return null
                  if (m.kind === 'video') return <video key={current.id} src={urlOf(m.id)} muted={false} playsInline style={{ filter: fxToCssFilter(current.fx), ...cropStyle(current.crop) }}
                    ref={(v) => { if (v) { const target = sourcePos(current, current.local); v.playbackRate = current.speed ?? 1; if (Math.abs(v.currentTime - target) > 0.3 && playing) v.currentTime = target; if (playing && v.paused) void v.play().catch(() => {}); if (!playing && !v.paused) v.pause() } }}
                    onEnded={() => setPlayhead(current.start + current.dur)} />
                  if (m.kind === 'image') return <img key={current.id} src={urlOf(m.id)} alt="" style={{ filter: fxToCssFilter(current.fx), ...cropStyle(current.crop) }} />
                  return null
                })()}
                {project.subtitles.filter((t) => playhead >= t.start && playhead < t.start + t.dur).map((t) => (
                  <div key={t.id} className="tf-preview-sub">{t.text}</div>
                ))}
                {project.titles.filter((t) => playhead >= t.start && playhead < t.start + t.dur).map((t) => (
                  <div key={t.id} className="tf-preview-title" style={{
                    left: `${t.x * 100}%`, top: `${t.y * 100}%`, transform: 'translate(-50%,-50%)',
                    fontSize: `${(t.size / 1080) * FORMAT_SIZE[project.format].height}px`, color: t.color, background: t.bg ?? 'transparent'
                  }}>{t.text}</div>
                ))}
                {!current && <p className="tf-muted tf-preview-empty">Aperçu — {fmtTime(playhead)} / {fmtTime(total)}</p>}
                {project.audio.filter((a) => playhead >= a.start && playhead < a.start + a.dur).map((a) => {
                  const m = media.find((x) => x.id === a.mediaId)
                  return m ? <audio key={a.id} src={urlOf(m.id)} ref={(el) => { if (el) { if (playing && el.paused) { el.currentTime = a.in + (playhead - a.start); void el.play().catch(() => {}) } if (!playing && !el.paused) el.pause(); el.volume = musicGainAt(project, a, playhead) } }} /> : null
                })}
              </div>
              <div className="tf-timeline" aria-label="Timeline">
                <div className="tf-timeline-tools">
                  <button type="button" className="db-btn" disabled={!selClip} onClick={() => { if (project && selClip) { const r = splitClip(project, selClip, playhead); void save(r.project) } }} title="Couper au curseur"><Scissors size={13} aria-hidden /> Couper</button>
                  <button type="button" className="db-btn" disabled={!selClip} onClick={() => project && selClip && void save(removeClip(project, selClip, false))} title="Supprimer en laissant le vide"><Trash2 size={13} aria-hidden /> Supprimer</button>
                  <button type="button" className="db-btn" disabled={!selClip} onClick={() => project && selClip && void save(removeClip(project, selClip, true))} title="Supprimer et rapprocher les clips">Raccourcir</button>
                  <button type="button" className="db-btn" onClick={() => project && void save(addTitle(project))}><Type size={13} aria-hidden /> Titre</button>
                  <button type="button" className="db-btn" onClick={() => project && void save(addSubtitle(project, playhead))}><span aria-hidden>💬</span> Sous-titre</button>
                  <button type="button" className="db-btn" onClick={() => srtRef.current?.click()} title="Importer un .srt">Import .srt</button>
                  <input hidden ref={srtRef} type="file" accept=".srt,text/plain" onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (!f || !project) return
                    try {
                      const subs = parseSrt(await f.text())
                      void save({ ...project, subtitles: [...project.subtitles, ...subs] })
                      notify(`${subs.length} sous-titre(s) importé(s)`)
                    } catch { notify('Fichier .srt illisible') }
                  }} />
                  <button type="button" className="db-btn" disabled={!project?.subtitles.length} onClick={() => {
                    if (!project) return
                    const blob = new Blob([exportSrt(project)], { type: 'text/plain' })
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = `${project.name.replace(/[^\w-]+/g, '_')}.srt`
                    a.click()
                    setTimeout(() => URL.revokeObjectURL(url), 60_000)
                  }}>Export .srt</button>
                  {silenceUndo && <button type="button" className="db-btn" onClick={() => { void save(silenceUndo); setSilenceUndo(null) }}>Annuler la coupe de silences</button>}
                  <label className="tf-zoom">Zoom <input type="range" min={10} max={120} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom de la timeline" /></label>
                  <span className="tf-muted">{fmtTime(playhead)}</span>
                </div>
                <div className="tf-tracks" onClick={(e) => { if (e.target === e.currentTarget) setSelClip(null) }}>
                  <div className="tf-track tf-track-video" style={{ width: Math.max(600, total * zoom + 200) }}>
                    <div className="tf-ruler" style={{ width: '100%' }}>{Array.from({ length: Math.ceil(total) + 1 }, (_, i) => <span key={i} style={{ left: i * zoom }}>{fmtTime(i)}</span>)}</div>
                    {project.clips.map((c) => {
                      const m = media.find((x) => x.id === c.mediaId)
                      return (
                        <button key={c.id} type="button" className={`tf-clip${selClip === c.id ? ' selected' : ''}`}
                          style={{ left: c.start * zoom, width: c.dur * zoom }}
                          onClick={(e) => { e.stopPropagation(); setSelClip(c.id); setPlayhead(c.start) }}
                          draggable
                          onDragEnd={(e) => { const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); void save(moveClip(project, c.id, (e.clientX - rect.left) / zoom)) }}
                          title={`${m?.name ?? 'média'} — ${fmtTime(c.dur)}`}>
                          {m?.kind === 'image' ? <ImageIcon size={12} aria-hidden /> : <Film size={12} aria-hidden />} {m?.name ?? '?'}
                        </button>
                      )
                    })}
                    <div className="tf-playhead" style={{ left: playhead * zoom }} onPointerDown={(e) => {
                      const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect()
                      setPlayhead(Math.max(0, Math.min(total, (e.clientX - rect.left) / zoom)))
                    }} />
                  </div>
                  <div className="tf-track tf-track-audio" style={{ width: Math.max(600, total * zoom + 200) }}>
                    <span className="tf-track-label">Audio</span>
                    {project.audio.map((a) => {
                      const m = media.find((x) => x.id === a.mediaId)
                      return <span key={a.id} className="tf-clip audio" style={{ left: a.start * zoom, width: a.dur * zoom }} title={`${m?.name} — vol ${(a.volume * 100) | 0}%`}>{m?.name}</span>
                    })}
                  </div>
                  <div className="tf-track tf-track-titles" style={{ width: Math.max(600, total * zoom + 200) }}>
                    <span className="tf-track-label">Titres</span>
                    {project.titles.map((t) => (
                      <span key={t.id} className="tf-clip title" style={{ left: t.start * zoom, width: Math.max(30, t.dur * zoom) }} title={t.text}>{t.text}</span>
                    ))}
                  </div>
                  <div className="tf-track tf-track-subs" style={{ width: Math.max(600, total * zoom + 200) }}>
                    <span className="tf-track-label">Sous-titres</span>
                    {project.subtitles.map((t) => (
                      <button key={t.id} type="button" className={`tf-clip sub${selSub === t.id ? ' selected' : ''}`} style={{ left: t.start * zoom, width: Math.max(30, t.dur * zoom) }}
                        onClick={(e) => { e.stopPropagation(); setSelSub(t.id); setPlayhead(t.start) }} title={t.text}>{t.text}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <aside className="tf-inspector" aria-label="Inspecteur">
              {selectedClip && project && (() => {
                const m = media.find((x) => x.id === selectedClip.mediaId)
                const repl = media.filter((x) => x.kind === m?.kind && x.id !== m?.id)
                return (
                  <div className="tf-inspect">
                    <h3>Clip</h3>
                    <p className="tf-muted">{m?.name}</p>
                    <label>Début source (s)<input type="number" min={0} step={0.1} value={selectedClip.in} onChange={(e) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, in: Number(e.target.value) } : c) })} /></label>
                    <label>Durée (s)<input type="number" min={0.1} step={0.1} value={selectedClip.dur} onChange={(e) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, dur: Number(e.target.value) } : c) })} /></label>
                    <label>Vitesse
                      <select value={selectedClip.speed ?? 1} onChange={(e) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, speed: Number(e.target.value) } : c) })}>
                        {SPEEDS.map((sp) => <option key={sp} value={sp}>{sp === 0.5 ? 'Ralenti ×0,5' : sp === 2 ? 'Accéléré ×2' : 'Normal ×1'}</option>)}
                      </select>
                    </label>
                    {m?.kind === 'video' && <button type="button" className="db-btn" onClick={async () => {
                      // arrêt sur image : capture la frame à la tête de lecture
                      const v = document.querySelector<HTMLVideoElement>('.tf-preview video')
                      if (!v || !v.videoWidth) { notify('Aperçu vidéo non prêt'); return }
                      const cv = document.createElement('canvas')
                      cv.width = v.videoWidth
                      cv.height = v.videoHeight
                      cv.getContext('2d')!.drawImage(v, 0, 0)
                      const blob = await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), 'image/png'))
                      const name = `${m.name.replace(/\.[^.]+$/, '')}-image-${Math.round(playhead)}s.png`
                      const row: MediaRow = { id: uid(), projectId: project.id, name, kind: 'image', mime: 'image/png', size: blob.size, duration: null, width: cv.width, height: cv.height, blob }
                      await putMedia(row)
                      let np = { ...project, clips: [...project.clips, { id: uid(), mediaId: row.id, start: totalDuration(project), in: 0, dur: 3 }] }
                      await save(np)
                      setMedia(await listMedia(project.id))
                      notify('Image fixe ajoutée après la timeline')
                    }}>⏸ Arrêt sur image ici</button>}
                    <details open>
                      <summary>Réglages d’image</summary>
                      {(() => {
                        const fx: ClipFx = selectedClip.fx ?? defaultFx()
                        const setFx = (patch: Partial<ClipFx>) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, fx: { ...fx, ...patch } } : c) })
                        return <div className="tf-fx">
                          <label>Luminosité<input type="range" min={0.4} max={1.8} step={0.05} value={fx.brightness} onChange={(e) => setFx({ brightness: Number(e.target.value) })} aria-label="Luminosité" /></label>
                          <label>Contraste<input type="range" min={0.4} max={1.8} step={0.05} value={fx.contrast} onChange={(e) => setFx({ contrast: Number(e.target.value) })} aria-label="Contraste" /></label>
                          <label>Saturation<input type="range" min={0} max={2} step={0.05} value={fx.saturation} onChange={(e) => setFx({ saturation: Number(e.target.value) })} aria-label="Saturation" /></label>
                          <label>Température<input type="range" min={-1} max={1} step={0.05} value={fx.temperature} onChange={(e) => setFx({ temperature: Number(e.target.value) })} aria-label="Température de couleur" /></label>
                          <label>Filtre
                            <select value={fx.filter} onChange={(e) => setFx({ filter: e.target.value as FilterName })}>
                              <option value="aucun">Aucun</option><option value="nb">Noir &amp; blanc</option><option value="sepia">Sépia</option>
                              <option value="vintage">Vintage</option><option value="froid">Froid</option><option value="chaud">Chaud</option>
                            </select>
                          </label>
                          {fx.filter !== 'aucun' && <label>Intensité<input type="range" min={0} max={1} step={0.05} value={fx.filterIntensity} onChange={(e) => setFx({ filterIntensity: Number(e.target.value) })} aria-label="Intensité du filtre" /></label>}
                          <div className="tf-fx-actions">
                            <button type="button" className="db-btn" onClick={() => setFx(defaultFx())}>Remise à zéro</button>
                            <button type="button" className="db-btn" onClick={() => void save({ ...project, clips: project.clips.map((c) => ({ ...c, fx: { ...fx } })) })}>Appliquer à tous les clips</button>
                          </div>
                        </div>
                      })()}
                    </details>
                    <details>
                      <summary>Zoom sur une zone / flou local</summary>
                      {(() => {
                        const crop = selectedClip.crop ?? { x: 0, y: 0, w: 1, h: 1 }
                        const setCrop = (patch: Partial<typeof crop>) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, crop: { ...crop, ...patch } } : c) })
                        const blur = selectedClip.blurRegion
                        return <div className="tf-fx">
                          <label>X<input type="range" min={0} max={0.9} step={0.01} value={crop.x} onChange={(e) => setCrop({ x: Number(e.target.value) })} aria-label="Zone X" /></label>
                          <label>Y<input type="range" min={0} max={0.9} step={0.01} value={crop.y} onChange={(e) => setCrop({ y: Number(e.target.value) })} aria-label="Zone Y" /></label>
                          <label>Largeur<input type="range" min={0.1} max={1} step={0.01} value={crop.w} onChange={(e) => setCrop({ w: Number(e.target.value) })} aria-label="Largeur de la zone" /></label>
                          <label>Hauteur<input type="range" min={0.1} max={1} step={0.01} value={crop.h} onChange={(e) => setCrop({ h: Number(e.target.value) })} aria-label="Hauteur de la zone" /></label>
                          <div className="tf-fx-actions">
                            <button type="button" className="db-btn" onClick={() => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, crop: null, blurRegion: null } : c) })}>Tout le cadre</button>
                            <button type="button" className="db-btn" onClick={() => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, blurRegion: blur ? null : { ...crop, px: 12 } } : c) })}>{blur ? 'Retirer le flou' : 'Flou sur la zone'}</button>
                          </div>
                          {blur && <label>Taille du flou<input type="range" min={4} max={40} step={2} value={blur.px} onChange={(e) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, blurRegion: { ...blur, px: Number(e.target.value) } } : c) })} aria-label="Taille du flou" /></label>}
                        </div>
                      })()}
                    </details>
                    <details open>
                      <summary>Transition en sortie</summary>
                      {(() => {
                        const srcDur = m?.duration ?? null
                        const maxD = maxTransitionOut(project, selectedClip, srcDur)
                        const tr = selectedClip.transitionOut ?? { type: 'cut' as const, dur: 0 }
                        const setTr = (type: typeof tr.type, dur: number) => void save({ ...project, clips: project.clips.map((c) => c.id === selectedClip.id ? { ...c, transitionOut: { type, dur: Math.min(dur, maxD) } } : c) })
                        return <div className="tf-fx">
                          <label>Type
                            <select value={tr.type} onChange={(e) => setTr(e.target.value as typeof tr.type, tr.dur)}>
                              <option value="cut">Coupe franche</option>
                              <option value="crossfade">Fondu enchaîné</option>
                              <option value="fadeblack">Fondu au noir</option>
                            </select>
                          </label>
                          {tr.type !== 'cut' && <label>Durée (s, max {maxD.toFixed(1)})<input type="number" min={0.1} max={maxD} step={0.1} value={tr.dur} onChange={(e) => setTr(tr.type, Number(e.target.value))} /></label>}
                        </div>
                      })()}
                    </details>
                    {repl.length > 0 && <label>Remplacer par
                      <select value="" onChange={(e) => { const nm = media.find((x) => x.id === e.target.value); if (nm) { const r = replaceClipMedia(project, selectedClip.id, nm); if (!r) notify('Source trop courte pour garder la durée'); else void save(r) } }}>
                        <option value="">Choisir…</option>
                        {repl.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                    </label>}
                  </div>
                )
              })()}
              {project.titles.length > 0 && (
                <div className="tf-inspect">
                  <h3>Titres</h3>
                  {project.titles.map((t) => (
                    <div key={t.id} className="tf-title-edit">
                      <input aria-label="Texte du titre" value={t.text} onChange={(e) => void save({ ...project, titles: project.titles.map((x) => x.id === t.id ? { ...x, text: e.target.value } : x) })} />
                      <label>Durée (s)<input type="number" min={0.5} step={0.5} value={t.dur} onChange={(e) => void save({ ...project, titles: project.titles.map((x) => x.id === t.id ? { ...x, dur: Number(e.target.value) } : x) })} /></label>
                      <label>Taille<input type="range" min={24} max={160} value={t.size} onChange={(e) => void save({ ...project, titles: project.titles.map((x) => x.id === t.id ? { ...x, size: Number(e.target.value) } : x) })} aria-label="Taille du titre" /></label>
                      <label>Couleur<input type="color" value={t.color} onChange={(e) => void save({ ...project, titles: project.titles.map((x) => x.id === t.id ? { ...x, color: e.target.value } : x) })} /></label>
                      <label>Style
                        <select value="" onChange={async (e) => {
                          const st = titleStyles.find((s2) => s2.id === e.target.value)
                          if (st) void save({ ...project, titles: project.titles.map((x) => x.id === t.id ? { ...x, size: st.size, color: st.color, bg: st.bg, x: st.x, y: st.y } : x) })
                        }}>
                          <option value="">Appliquer un style…</option>
                          {titleStyles.map((s2) => <option key={s2.id} value={s2.id}>{s2.name}</option>)}
                        </select>
                      </label>
                      <button type="button" className="db-btn" onClick={async () => {
                        const name = window.prompt('Nom du style ?', 'Style perso')
                        if (!name) return
                        const list = [...titleStyles, { id: uid(), name, size: t.size, color: t.color, bg: t.bg, x: t.x, y: t.y }]
                        await saveTitleStyles(list)
                        setTitleStyles(list)
                        notify(`Style « ${name} » enregistré`)
                      }}>Enregistrer comme style</button>
                      <button type="button" className="db-btn" onClick={() => void save({ ...project, titles: project.titles.filter((x) => x.id !== t.id) })}>Supprimer ce titre</button>
                    </div>
                  ))}
                </div>
              )}
              {project.subtitles.length > 0 && selSub && (() => {
                const sub = project.subtitles.find((x) => x.id === selSub)
                if (!sub) return null
                const setSub = (patch: Partial<typeof sub>) => void save({ ...project, subtitles: project.subtitles.map((x) => x.id === sub.id ? { ...x, ...patch } : x) })
                return (
                  <div className="tf-inspect">
                    <h3>Sous-titre</h3>
                    <textarea rows={2} aria-label="Texte du sous-titre" value={sub.text} onChange={(e) => setSub({ text: e.target.value })} />
                    <label>Début (s)<input type="number" min={0} step={0.1} value={sub.start} onChange={(e) => setSub({ start: Number(e.target.value) })} /></label>
                    <label>Durée (s)<input type="number" min={0.3} step={0.1} value={sub.dur} onChange={(e) => setSub({ dur: Number(e.target.value) })} /></label>
                    <button type="button" className="db-btn" onClick={() => void save({ ...project, subtitles: project.subtitles.filter((x) => x.id !== sub.id) })}>Supprimer ce sous-titre</button>
                  </div>
                )
              })()}
              {project.audio.length > 0 && (
                <div className="tf-inspect">
                  <h3>Pistes audio</h3>
                  {project.audio.map((a) => (
                    <div key={a.id} className="tf-title-edit">
                      <strong>{media.find((x) => x.id === a.mediaId)?.name}</strong>
                      <label>Rôle
                        <select value={a.role ?? 'music'} onChange={(e) => void save({ ...project, audio: project.audio.map((x) => x.id === a.id ? { ...x, role: e.target.value as 'music' | 'voice' } : x) })}>
                          <option value="music">Musique (baisse sous la voix)</option>
                          <option value="voice">Voix (déclenche le ducking)</option>
                        </select>
                      </label>
                      <label>Volume<input type="range" min={0} max={1} step={0.05} value={a.volume} onChange={(e) => void save({ ...project, audio: project.audio.map((x) => x.id === a.id ? { ...x, volume: Number(e.target.value) } : x) })} aria-label="Volume" /></label>
                      <label>Fondu in (s)<input type="number" min={0} step={0.1} value={a.fadeIn} onChange={(e) => void save({ ...project, audio: project.audio.map((x) => x.id === a.id ? { ...x, fadeIn: Number(e.target.value) } : x) })} /></label>
                      <label>Fondu out (s)<input type="number" min={0} step={0.1} value={a.fadeOut} onChange={(e) => void save({ ...project, audio: project.audio.map((x) => x.id === a.id ? { ...x, fadeOut: Number(e.target.value) } : x) })} /></label>
                      <button type="button" className="db-btn" onClick={() => setSilenceFor(a.id)}>✂ Repérer les silences</button>
                      <button type="button" className="db-btn" onClick={() => void save({ ...project, audio: project.audio.filter((x) => x.id !== a.id) })}>Retirer la piste</button>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </div>
        </section>
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Trameflash" />}
    </AppShell>
  )
}
