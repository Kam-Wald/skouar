import { useCallback, useEffect, useRef, useState } from 'react'
import '../../styles/13-skeud.css'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { notify } from '../../shared/notify'
import { sendBlobToTrameflash } from '../../shared/handoff'
import { openPhotoViewer, type ViewerItem } from '../../shared/PhotoViewer'
import { CommandPalette, useCmdK, type PaletteCommand } from '../../shared/CommandPalette'
import { useDismiss } from '../../shared/useDismiss'
import { snapshotBeforeImport } from '../../shared/backup'
import { apps } from '../registry'
import type { AppCommands, CmdHelpSection } from '../../shared/cmdbar'
import { DEFAULT_EDIT, EXPORT_FORMATS, FILTER_PRESETS, MONTAGE_LAYOUTS, batchName, batchZipName, fmtBytes, montageFileName, normalizeEdit, type EditState } from './logic'
import {
  MAX_IMPORT_BYTES,
  addVersion,
  blobToU8,
  clearAll,
  delImage,
  exportAll,
  extOf,
  getImage,
  importAll,
  listImages,
  listVersions,
  loadEdit,
  probeDims,
  putImage,
  restoreVersion,
  saveEdit,
  undoRestore,
  uid,
  versionsT,
  type SkImage,
  type SkVersion
} from './store'
import { unzipFiles, zipFiles, type ZipEntry } from '../../shared/zip'
import { canvasToBlob, loadBitmap, renderEdit, renderMontage } from './render'
import { parseSkExport } from './store'
import EditorView from './views/EditorView'

const meta = apps.find((a) => a.id === 'skeud')!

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

const urlOf = (b: Blob): string => (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(b) : '')

const stamp = (): string => {
  const d = new Date()
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
}

type SortKey = 'createdAt' | 'name' | 'size'

interface Undo {
  label: string
  restore: () => Promise<void>
}

export default function SkeudApp(): JSX.Element {
  const [ready, setReady] = useState(false)
  const [imgs, setImgs] = useState<SkImage[]>([])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('createdAt')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [cur, setCur] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [replaceFor, setReplaceFor] = useState<string | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [histOpen, setHistOpen] = useState(false)
  const [editor, setEditor] = useState<string | null>(null)
  const [tabs, setTabs] = useState<string[]>([])
  const [pickOpen, setPickOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [hist, setHist] = useState<SkVersion[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const [montageOpen, setMontageOpen] = useState(false)
  const [batchType, setBatchType] = useState('image/jpeg')
  const [batchQuality, setBatchQuality] = useState(0.85)
  const [batchPreset, setBatchPreset] = useState('Naturel')
  const [montageLayout, setMontageLayout] = useState('g4')
  const [montageGap, setMontageGap] = useState(12)
  const [montageBg, setMontageBg] = useState('#ffffff')
  const impRef = useRef<HTMLInputElement>(null)
  const zipRef = useRef<HTMLInputElement>(null)
  const repRef = useRef<HTMLInputElement>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('skbatch', batchOpen, () => setBatchOpen(false))
  useDismiss('skmontage', montageOpen, () => setMontageOpen(false))
  useDismiss('skhist', histOpen, () => setHistOpen(false))
  useDismiss('skpick', pickOpen, () => setPickOpen(false))

  const reload = useCallback(async (): Promise<void> => {
    const list = await listImages()
    setImgs(list)
    setCur((c) => (c && list.some((i) => i.id === c) ? c : (list[0]?.id ?? null)))
    setReady(true)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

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

  const armUndo = useCallback((label: string, restore: () => Promise<void>): void => {
    if (undoTimer.current) clearTimeout(undoTimer.current)
    setUndo({ label, restore })
    undoTimer.current = setTimeout(() => setUndo(null), 8000)
  }, [])

  const doUndo = useCallback(async (): Promise<void> => {
    if (!undo) return
    await undo.restore()
    setUndo(null)
    if (undoTimer.current) clearTimeout(undoTimer.current)
    await reload()
    notify('Suppression annulée ↩')
  }, [undo, reload])

  const addFiles = useCallback(
    async (files: File[]): Promise<void> => {
      let firstNew: string | null = null
      for (const f of files) {
        if (!f.type.startsWith('image/')) {
          notify(`${f.name} ignoré : ce n’est pas une image`)
          continue
        }
        if (f.size > MAX_IMPORT_BYTES) {
          notify(`${f.name} ignoré : plus de 30 Mo`)
          continue
        }
        const { w, h } = await probeDims(f)
        const img: SkImage = { id: uid(), name: f.name, type: f.type, size: f.size, w, h, blob: f, orig: f, createdAt: Date.now(), updatedAt: Date.now() }
        await putImage(img)
        await saveEdit(img.id, DEFAULT_EDIT)
        if (!firstNew) firstNew = img.id
        notify(`${f.name} importée 🖼 (${w}×${h})`)
      }
      await reload()
      if (firstNew) setCur(firstNew)
    },
    [reload]
  )

  useEffect(() => {
    const onDrop = (e: DragEvent): void => {
      e.preventDefault()
      setDragOver(false)
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length) void addFiles(files)
    }
    const onOver = (e: DragEvent): void => {
      e.preventDefault()
      setDragOver(true)
    }
    const onLeave = (e: DragEvent): void => {
      if (!e.relatedTarget) setDragOver(false)
    }
    const onPaste = (e: ClipboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const files: File[] = []
      for (const it of Array.from(e.clipboardData?.items ?? [])) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const f = it.getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length) {
        e.preventDefault()
        void addFiles(files)
      }
    }
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('paste', onPaste)
    }
  }, [addFiles])

  const onImportFiles = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length) void addFiles(files)
  }

  const commitRename = async (): Promise<void> => {
    if (!renaming) return
    const img = imgs.find((i) => i.id === renaming.id)
    if (img && renaming.value.trim()) await putImage({ ...img, name: renaming.value.trim() })
    setRenaming(null)
    await reload()
  }

  const replaceImage = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f || !replaceFor) return
    const img = imgs.find((i) => i.id === replaceFor)
    setReplaceFor(null)
    if (!img) return
    if (!f.type.startsWith('image/')) {
      notify('Ce n’est pas une image')
      return
    }
    const { w, h } = await probeDims(f)
    await putImage({ ...img, blob: f, size: f.size, w, h, type: f.type, updatedAt: Date.now(), edited: true })
    await reload()
    notify(`Image remplacée — l’original est conservé 🔒`)
  }

  const duplicate = async (img: SkImage): Promise<void> => {
    const copy: SkImage = { ...img, id: uid(), name: `${img.name.replace(/\.[^.]+$/, '')} (copie).${img.name.split('.').pop() ?? 'png'}`, createdAt: Date.now(), updatedAt: Date.now() }
    await putImage(copy)
    const edit = await loadEdit(img.id)
    await saveEdit(copy.id, edit)
    await reload()
    notify(`Copie créée : ${copy.name} ⧉`)
  }

  const removeOne = async (img: SkImage): Promise<void> => {
    const edit = await loadEdit(img.id)
    const vers = await listVersions(img.id)
    await delImage(img.id)
    await versionsT.where('imageId').equals(img.id).delete()
    armUndo(img.name, async () => {
      await putImage(img)
      await saveEdit(img.id, edit)
      for (const v of vers) await versionsT.put(v)
    })
    if (cur === img.id) setCur(null)
    await reload()
    notify(`${img.name} supprimée 🗑`)
  }

  const doBatch = async (): Promise<void> => {
    const list = imgs.filter((i) => sel.has(i.id))
    if (list.length < 2) {
      notify('Sélectionne au moins 2 images pour un lot')
      return
    }
    try {
      const preset = FILTER_PRESETS.find((p) => p.label === batchPreset)
      const entries: { name: string; data: Uint8Array }[] = []
      for (let i = 0; i < list.length; i++) {
        const im = list[i]
        const bmp = await loadBitmap(im.blob)
        const st: EditState = normalizeEdit({ filter: preset ? preset.filter : undefined, layers: [] })
        const off = renderEdit(bmp, st, 1600)
        const blob = await canvasToBlob(off, batchType, batchQuality)
        entries.push({ name: batchName(im.name, extOf(batchType), i, list.length), data: await blobToU8(blob) })
      }
      const zip = await zipFiles(entries)
      downloadBlob(zip, batchZipName(list.length))
      notify(`Lot de ${list.length} images exporté : ${batchZipName(list.length)} 📦`)
      setBatchOpen(false)
    } catch {
      notify('Lot échoué')
    }
  }

  const doMontage = async (): Promise<void> => {
    const list = imgs.filter((i) => sel.has(i.id)).slice(0, 6)
    if (list.length < 2) {
      notify('Sélectionne au moins 2 images pour un montage')
      return
    }
    try {
      const bmps: ImageBitmap[] = []
      for (const im of list) bmps.push(await loadBitmap(im.blob))
      const lay = MONTAGE_LAYOUTS.find((l) => l.id === montageLayout) ?? MONTAGE_LAYOUTS[2]
      const off = renderMontage(bmps, lay.cols, lay.rows, montageGap, montageBg)
      const blob = await canvasToBlob(off, 'image/png', 0.92)
      await putImage({ id: uid(), name: montageFileName(imgs.length + 1), type: 'image/png', size: blob.size, w: off.width, h: off.height, blob, orig: blob, createdAt: Date.now(), updatedAt: Date.now() })
      notify(`Montage créé (${off.width}×${off.height}) et ajouté à la bibliothèque 🧩`)
      setMontageOpen(false)
      setSel(new Set())
      await reload()
    } catch {
      notify('Montage échoué')
    }
  }

  const removeSelected = async (): Promise<void> => {
    const rows = imgs.filter((i) => sel.has(i.id))
    const snap = await Promise.all(rows.map(async (img) => ({ img, edit: await loadEdit(img.id), vers: await listVersions(img.id) })))
    for (const r of rows) {
      await delImage(r.id)
      await versionsT.where('imageId').equals(r.id).delete()
    }
    armUndo(`${rows.length} image(s)`, async () => {
      for (const s of snap) {
        await putImage(s.img)
        await saveEdit(s.img.id, s.edit)
        for (const v of s.vers) await versionsT.put(v)
      }
    })
    setSel(new Set())
    await reload()
    notify(`${rows.length} image(s) supprimée(s) 🗑`)
  }

  const doExportZip = async (): Promise<void> => {
    const blob = await exportAll()
    downloadBlob(blob, `skeud-bibliotheque-${stamp()}.zip`)
    notify('Bibliothèque exportée en ZIP 📦')
  }

  const onImportZip = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    let parsed
    try {
      const entries: ZipEntry[] = await unzipFiles(f)
      parsed = parseSkExport(entries)
    } catch (err) {
      notify(`Import refusé : ${String(err instanceof Error ? err.message : err)} — rien n’a été modifié`)
      return
    }
    const safety = await exportAll()
    downloadBlob(safety, `skeud-avant-import-${stamp()}.zip`)
    await snapshotBeforeImport()
    await importAll(parsed)
    await reload()
    notify('Bibliothèque importée 📥 — un export de sécurité a été téléchargé avant')
  }

  const openHistory = async (): Promise<void> => {
    if (!cur) return
    setHist(await listVersions(cur))
    setHistOpen(true)
  }

  const saveVersionNow = async (): Promise<void> => {
    if (!cur) return
    const st = await loadEdit(cur)
    await addVersion(cur, st, `Version du ${new Date().toLocaleString('fr-FR')}`)
    setHist(await listVersions(cur))
    notify('Version enregistrée 🕘')
  }

  const restore = async (v: SkVersion): Promise<void> => {
    if (!cur) return
    await restoreVersion(cur, v)
    armUndo(`la version du ${new Date(v.at).toLocaleString('fr-FR')}`, async () => {
      await undoRestore(cur)
    })
    await reload()
    notify(`Version « ${v.label} » restaurée ↩`)
  }

  const openEditor = useCallback((id: string): void => {
    setTabs((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setEditor(id)
  }, [])

  const closeTab = useCallback(
    (id: string): void => {
      setTabs((prev) => {
        const n = prev.filter((t) => t !== id)
        setEditor((e) => (e === id ? (n[n.length - 1] ?? null) : e))
        return n
      })
    },
    []
  )

  const viewLarge = (img: SkImage): void => {
    const items: ViewerItem[] = visible.map((v) => ({ id: v.id, blob: v.blob, w: v.w, h: v.h, caption: `${v.name} — ${v.w}×${v.h} · ${fmtBytes(v.size)}` }))
    const idx = items.findIndex((i) => i.id === img.id)
    void openPhotoViewer(items, idx < 0 ? 0 : idx, { returnFocus: document.activeElement as HTMLElement | null })
  }

  const visible = imgs
    .filter((i) => !query.trim() || i.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'size' ? b.size - a.size : b.createdAt - a.createdAt))
  const recents = imgs.filter((i) => i.edited).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
  const current = imgs.find((i) => i.id === cur) ?? null

  const sidebar = (
    <div className="sk-side">
      <input ref={impRef} type="file" multiple accept="image/*" aria-label="Fichiers images à importer" className="sk-file-hidden" onChange={onImportFiles} />
      <input ref={zipRef} type="file" accept=".zip,application/zip" aria-label="Fichier ZIP de bibliothèque à importer" className="sk-file-hidden" onChange={(e) => void onImportZip(e)} />
      <input ref={repRef} type="file" accept="image/*" aria-label="Nouvelle image pour remplacer" className="sk-file-hidden" onChange={(e) => void replaceImage(e)} />
      <input className="sk-input" aria-label="Rechercher par nom" placeholder="Rechercher par nom…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select className="sk-input" aria-label="Trier les images" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
        <option value="createdAt">Récentes d’abord</option>
        <option value="name">Nom A → Z</option>
        <option value="size">Taille décroissante</option>
      </select>
      {recents.length > 0 && (
        <section className="sk-side-sec" aria-label="Récents">
          <h3 className="sk-side-h">Récents</h3>
          <div className="sk-recents">
            {recents.map((r) => (
              <button key={r.id} type="button" className={`sk-recent${cur === r.id ? ' active' : ''}`} aria-label={`Ouvrir ${r.name}`} onClick={() => setCur(r.id)}>
                {urlOf(r.blob) ? <img src={urlOf(r.blob)} alt="" /> : <span aria-hidden>🖼</span>}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="sk-side-sec" aria-label="Bibliothèque">
        <h3 className="sk-side-h">Ta bibliothèque ({imgs.length})</h3>
        {sel.size > 0 && (
          <div className="sk-batch-bar">
            <span>{sel.size} sélectionnée(s)</span>
            <button type="button" className="sk-btn mini" aria-label="Supprimer la sélection" onClick={() => void removeSelected()}>
              🗑 Supprimer
            </button>
            <button type="button" className={`sk-btn mini${batchOpen ? ' active' : ''}`} aria-label="Traitement par lot" aria-expanded={batchOpen} onClick={() => setBatchOpen((o) => !o)}>
              📦 Lot
            </button>
            <button type="button" className={`sk-btn mini${montageOpen ? ' active' : ''}`} aria-label="Montage en planche" aria-expanded={montageOpen} onClick={() => setMontageOpen((o) => !o)}>
              🧩 Montage
            </button>
          </div>
        )}
        {batchOpen && (
          <div className="sk-pop" data-pop="skbatch" role="dialog" aria-label="Traitement par lot">
            <h3 className="sk-pop-title">Lot — {sel.size} image(s)</h3>
            <label className="sk-field">
              Preset de filtres du lot
              <select className="sk-input" aria-label="Preset de filtres du lot" value={batchPreset} onChange={(e) => setBatchPreset(e.target.value)}>
                {FILTER_PRESETS.map((p) => (
                  <option key={p.label} value={p.label}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sk-field">
              Format du lot
              <select className="sk-input" aria-label="Format du lot" value={batchType} onChange={(e) => setBatchType(e.target.value)}>
                {EXPORT_FORMATS.map((f) => (
                  <option key={f.type} value={f.type}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sk-field">
              Qualité du lot : {Math.round(batchQuality * 100)} %
              <input type="range" min={0.5} max={1} step={0.01} value={batchQuality} aria-label="Qualité du lot" onChange={(e) => setBatchQuality(Number(e.target.value))} />
            </label>
            <button type="button" className="sk-btn primary" aria-label="Exporter le lot (ZIP)" onClick={() => void doBatch()}>
              ⬇ Exporter le lot (ZIP)
            </button>
          </div>
        )}
        {montageOpen && (
          <div className="sk-pop" data-pop="skmontage" role="dialog" aria-label="Montage en planche">
            <h3 className="sk-pop-title">Montage — {Math.min(sel.size, 6)} image(s)</h3>
            <label className="sk-field">
              Disposition du montage
              <select className="sk-input" aria-label="Disposition du montage" value={montageLayout} onChange={(e) => setMontageLayout(e.target.value)}>
                {MONTAGE_LAYOUTS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="sk-field">
              Espacement du montage : {montageGap} px
              <input type="range" min={0} max={40} value={montageGap} aria-label="Espacement du montage" onChange={(e) => setMontageGap(Number(e.target.value))} />
            </label>
            <label className="sk-field">
              Fond du montage
              <input type="color" className="sk-input sk-color" aria-label="Fond du montage" value={montageBg} onChange={(e) => setMontageBg(e.target.value)} />
            </label>
            <button type="button" className="sk-btn primary" aria-label="Créer le montage (PNG)" onClick={() => void doMontage()}>
              🧩 Créer le montage (PNG)
            </button>
          </div>
        )}
        {visible.length === 0 && <p className="sk-hint">{imgs.length === 0 ? 'Aucune image pour l’instant.' : 'Aucun résultat pour cette recherche.'}</p>}
        <ul className="sk-grid">
          {visible.map((img) => (
            <li key={img.id} className={`sk-thumb${cur === img.id ? ' active' : ''}`}>
              <label className="sk-batch-check">
                <input
                  type="checkbox"
                  aria-label={`Sélectionner ${img.name}`}
                  checked={sel.has(img.id)}
                  onChange={(e) => {
                    setSel((s) => {
                      const n = new Set(s)
                      if (e.target.checked) n.add(img.id)
                      else n.delete(img.id)
                      return n
                    })
                  }}
                />
              </label>
              <button type="button" className="sk-thumb-img" aria-label={`Ouvrir ${img.name}`} onClick={() => setCur(img.id)}>
                {urlOf(img.blob) ? <img src={urlOf(img.blob)} alt="" /> : <span aria-hidden>🖼</span>}
              </button>
              <button type="button" className="sk-thumb-zoom" aria-label={`Envoyer ${img.name} vers Trameflash`} title="Envoyer vers Trameflash 🎬"
                onClick={async () => {
                  const r = await sendBlobToTrameflash(img.blob, img.name, 'skeud')
                  notify(r.stored ? 'Envoyé dans la boîte de réception de Trameflash 🎬' : `${img.name} téléchargé — importe-le dans Trameflash`)
                }}>
                🎬
              </button>
              <button type="button" className="sk-thumb-zoom" aria-label={`Voir en grand ${img.name}`} title="Voir en grand" onClick={() => viewLarge(img)}>
                🔍
              </button>
              <div className="sk-lib-meta">
                {renaming?.id === img.id ? (
                  <input
                    className="sk-input"
                    aria-label={`Renommer ${img.name}`}
                    autoFocus
                    value={renaming.value}
                    onChange={(e) => setRenaming({ id: img.id, value: e.target.value })}
                    onBlur={() => void commitRename()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitRename()
                    }}
                  />
                ) : (
                  <button type="button" className="sk-lib-name" aria-label={`Renommer ${img.name}`} onClick={() => setRenaming({ id: img.id, value: img.name })}>
                    {img.name}
                  </button>
                )}
                <span className="sk-lib-sub">
                  {img.w}×{img.h} · {fmtBytes(img.size)}
                  {img.edited && <span className="sk-badge">éditée</span>}
                </span>
              </div>
              <div className="sk-thumb-actions">
                <button type="button" className="sk-btn mini" aria-label={`Remplacer l’image ${img.name} (original conservé)`} onClick={() => { setReplaceFor(img.id); repRef.current?.click() }}>
                  📥
                </button>
                <button type="button" className="sk-btn mini" aria-label={`Dupliquer ${img.name}`} onClick={() => void duplicate(img)}>
                  ⧉
                </button>
                <button type="button" className="sk-btn mini danger" aria-label={`Supprimer ${img.name}`} onClick={() => void removeOne(img)}>
                  🗑
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <section className="sk-side-sec sk-side-actions">
        <button type="button" className="sk-btn" aria-label="Exporter la bibliothèque (ZIP)" onClick={() => void doExportZip()}>
          📦 Exporter la bibliothèque (ZIP)
        </button>
        <button type="button" className="sk-btn" aria-label="Importer une bibliothèque (ZIP)" onClick={() => zipRef.current?.click()}>
          📥 Importer un ZIP
        </button>
      </section>
    </div>
  )

  const helpSections: CmdHelpSection[] = [
    {
      title: 'Bibliothèque & éditeur',
      items: [
        { keys: 'Ctrl+V', label: 'coller une image du presse-papiers' },
        { keys: 'Glisser-déposer', label: 'importe où dans la fenêtre' },
        { keys: 'Ctrl+Z / Ctrl+Y', label: 'annuler / rétablir dans l’éditeur' },
        { keys: 'Ctrl+S', label: 'enregistrer l’image éditée (original conservé)' },
        { keys: '+ / −', label: 'zoom dans l’éditeur' },
        { keys: 'Échap', label: 'ferme les popovers' }
      ]
    }
  ]

  // Commandes réelles de la barre commune (lot 6) : recherche bibliothèque, export lot, sauvegarde ZIP
  const commands: AppCommands = {
    search: [
      { id: 'lib', label: 'Dans la bibliothèque (par nom)', placeholder: 'Nom d’image…', run: (q) => setQuery(q) }
    ],
    backups: [{ id: 'zip', label: 'Exporter la bibliothèque (ZIP restaurable)', hint: 'skeud-bibliothèque-*.zip', run: () => void doExportZip() }],
    help: helpSections
  }

  const [palOpen, setPalOpen] = useState(false)
  useCmdK(true, () => setPalOpen((o) => !o))

  const paletteCommands: PaletteCommand[] = (() => {
    const cmds: PaletteCommand[] = [
      { id: 'import', label: 'Importer des images', icon: '📥', keywords: 'ajouter ouvrir fichiers', run: () => impRef.current?.click() },
      { id: 'import-zip', label: 'Importer une bibliothèque (ZIP)', icon: '🗜', keywords: 'restaurer sauvegarde', run: () => zipRef.current?.click() },
      { id: 'export-zip', label: 'Exporter la bibliothèque (ZIP)', icon: '⬇', run: () => void doExportZip() },
      { id: 'batch', label: 'Traitement par lot', icon: '🧰', keywords: 'filtres masse plusieurs images', run: () => setBatchOpen(true) },
      { id: 'montage', label: 'Montage en planche', icon: '🖼', keywords: 'assembler contact sheet', run: () => setMontageOpen(true) }
    ]
    if (editor) cmds.unshift({ id: 'gallery', label: 'Retour à la galerie', icon: '🏠', run: () => setEditor(null) })
    else if (cur) cmds.unshift({ id: 'edit', label: 'Ouvrir l’image courante dans l’éditeur', icon: '✂️', run: () => openEditor(cur) })
    for (const s of commands.search ?? []) cmds.push({ id: `search-${s.id}`, label: s.label, icon: '🔍', run: () => s.run('') })
    for (const b of commands.backups ?? []) cmds.push({ id: `bak-${b.id}`, label: b.label, icon: '⬇', hint: b.hint, run: b.run })
    return cmds
  })()

  if (!ready) return <AppSkeleton />

  return (
    <AppShell appId="skeud" appName={meta.name} logo={meta.logo ?? ''} sidebarStart={{ home: { onClick: () => setEditor(null), current: editor === null }, import: <button type="button" className="app-sidebar-link" onClick={() => impRef.current?.click()}>Importer des images</button> }} sidebar={sidebar} sidebarClass="sk-sidebar" mainClass="sk-main" commands={commands}>
      {toast && <div className="sk-toast" role="status">{toast}</div>}
      {dragOver && <div className="sk-drop-hint">Dépose tes images ici 🖼</div>}
      {undo && (
        <div className="sk-banner" role="status">
          {undo.label} supprimé(e)
          <button type="button" className="sk-btn" aria-label="Annuler la suppression" onClick={() => void doUndo()}>
            Annuler
          </button>
        </div>
      )}
      {editor && imgs.find((i) => i.id === editor) ? (
        <div className="sk-view sk-editor-view">
          <div className="sk-filetabs" role="tablist" aria-label="Images ouvertes dans l’éditeur">
            {tabs.map((id) => {
              const im = imgs.find((i) => i.id === id)
              if (!im) return null
              return (
                <span key={id} className={`sk-filetab${editor === id ? ' active' : ''}`}>
                  <button type="button" role="tab" aria-selected={editor === id} aria-label={`Onglet fichier ${im.name}`} onClick={() => setEditor(id)}>
                    {im.name}
                  </button>
                  <button type="button" className="sk-btn mini" aria-label={`Fermer l’onglet ${im.name}`} onClick={() => closeTab(id)}>
                    ✕
                  </button>
                </span>
              )
            })}
            <button type="button" className="sk-btn mini" data-pop="skpick" aria-label="Ouvrir une autre image dans un onglet" aria-expanded={pickOpen} onClick={() => setPickOpen((o) => !o)}>
              +
            </button>
          </div>
          {pickOpen && (
            <div className="sk-pop" data-pop="skpick" role="dialog" aria-label="Ouvrir une autre image">
              <h3 className="sk-pop-title">Ouvrir une autre image</h3>
              {imgs.filter((i) => !tabs.includes(i.id)).length === 0 && <p className="sk-hint">Toutes les images sont déjà ouvertes.</p>}
              <ul className="sk-list">
                {imgs
                  .filter((i) => !tabs.includes(i.id))
                  .map((im) => (
                    <li key={im.id} className="sk-hist-row">
                      <span>{im.name}</span>
                      <button type="button" className="sk-btn mini" aria-label={`Ouvrir ${im.name} dans un onglet`} onClick={() => { openEditor(im.id); setPickOpen(false) }}>
                        Ouvrir
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <EditorView img={imgs.find((i) => i.id === editor)!} onClose={() => setEditor(null)} onSaved={reload} />
        </div>
      ) : current ? (
        <div className="sk-view">
          <header className="sk-view-head">
            <h1 className="sk-view-title">🖼 {current.name}</h1>
            <p className="sk-view-sub">
              {current.w}×{current.h} · {fmtBytes(current.size)} · {current.type} · importée le {new Date(current.createdAt).toLocaleDateString('fr-FR')}
              {current.edited ? ` · modifiée le ${new Date(current.updatedAt).toLocaleDateString('fr-FR')} · original conservé 🔒` : ''}
            </p>
            <div className="sk-actions">
              <button type="button" className="sk-btn primary" aria-label={`Ouvrir ${current.name} dans l’éditeur`} onClick={() => openEditor(current.id)}>
                🛠 Ouvrir dans l’éditeur
              </button>
              <button type="button" className="sk-btn" aria-label="Historique des versions" aria-expanded={histOpen} onClick={() => void openHistory()}>
                🕘 Historique
              </button>
            </div>
          </header>
          <div className="sk-preview">
            {urlOf(current.blob) && <img src={urlOf(current.blob)} alt={current.name} />}
          </div>
          {histOpen && (
            <div className="sk-pop" data-pop="skhist" role="dialog" aria-label="Historique des versions">
              <h3 className="sk-pop-title">🕘 Historique de {current.name}</h3>
              <button type="button" className="sk-btn primary" aria-label="Enregistrer une version maintenant" onClick={() => void saveVersionNow()}>
                + Enregistrer une version maintenant
              </button>
              {hist.length === 0 && <p className="sk-hint">Aucune version enregistrée (elles le sont à chaque sauvegarde dans l’éditeur).</p>}
              <ul className="sk-list">
                {hist.map((v) => (
                  <li key={v.id} className="sk-hist-row">
                    <span>{v.label}</span>
                    <button type="button" className="sk-btn mini" aria-label={`Restaurer la version ${v.label}`} onClick={() => void restore(v)}>
                      Restaurer
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="sk-view">
          <div className="sk-empty">
            <p className="sk-empty-icon" aria-hidden>🖼</p>
            <h1 className="sk-view-title">Ta bibliothèque</h1>
            <p>Glisse ta première photo n’importe où dans la fenêtre, colle une capture (Ctrl+V), ou clique sur « Importer des images ».</p>
            <p className="sk-hint">100 % local — tes photos ne quittent jamais la machine. L’original de chaque image est toujours conservé.</p>
            <button type="button" className="sk-btn primary" aria-label="Importer des images" onClick={() => impRef.current?.click()}>
              Déposer ou choisir des images
            </button>
          </div>
        </div>
      )}
      {palOpen && <CommandPalette commands={paletteCommands} onClose={() => setPalOpen(false)} title="Commandes Skeud" />}
    </AppShell>
  )
}

export { clearAll, getImage }
