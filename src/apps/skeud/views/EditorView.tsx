import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { DEFAULT_EDIT, fmtBytes, outDims, type EditState } from '../logic'
import { canvasToBlob, fitScale, loadBitmap, renderEdit } from '../render'
import { addVersion, loadEdit, putImage, saveEdit, type SkImage } from '../store'

interface Props {
  img: SkImage
  onClose: () => void
  onSaved: () => Promise<void>
}

const TABS: { id: string; label: string; icon: string; hint: string }[] = [
  { id: 'ajuster', label: 'Ajuster', icon: '🖼', hint: 'Recadrage, rotation, redressement, gomme magique, pipette, redimension — SK3' },
  { id: 'filtres', label: 'Filtres', icon: '🎨', hint: '10 réglages fins + Auto + 20 presets + pack grain & analog + Mes presets — SK4' },
  { id: 'cadres', label: 'Cadres', icon: '▭', hint: '30 presets procéduraux + réglages fins — SK4' },
  { id: 'calques', label: 'Calques', icon: '🧩', hint: 'Calques typés image/texte/sticker/forme/masque, poignées sur le canevas — SK5' },
  { id: 'exporter', label: 'Exporter', icon: '📤', hint: 'PNG/JPEG/WebP, WebM animé, palette, templates, lot, montage — SK6' }
]

const freshDefault = (): EditState => ({ ...DEFAULT_EDIT, filter: { ...DEFAULT_EDIT.filter }, frame: { ...DEFAULT_EDIT.frame }, layers: [] })

export default function EditorView({ img, onClose, onSaved }: Props): JSX.Element {
  const [st, setSt] = useState<EditState>(freshDefault())
  const [past, setPast] = useState<EditState[]>([])
  const [future, setFuture] = useState<EditState[]>([])
  const [tab, setTab] = useState('ajuster')
  const [ribbonOpen, setRibbonOpen] = useState(true)
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [zoomPct, setZoomPct] = useState(100)
  const [savedAt, setSavedAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [revertUndo, setRevertUndo] = useState<EditState | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const cvRef = useRef<HTMLCanvasElement>(null)
  const revertTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('skimginfo', infoOpen, () => setInfoOpen(false))

  useEffect(() => {
    let dead = false
    void loadEdit(img.id).then((e) => {
      if (!dead) setSt(e)
    })
    setPast([])
    setFuture([])
    return () => {
      dead = true
    }
  }, [img.id])

  useEffect(() => {
    const id = setTimeout(() => void saveEdit(img.id, st), 400)
    return () => clearTimeout(id)
  }, [img.id, st])

  useEffect(() => {
    let dead = false
    void loadBitmap(img.blob)
      .then((bmp) => {
        if (dead) return
        const off = renderEdit(bmp, st, 1600)
        const d = outDims(img.w, img.h, st)
        const wrap = wrapRef.current
        const maxW = wrap && wrap.clientWidth > 0 ? wrap.clientWidth - 32 : 900
        const maxH = wrap && wrap.clientHeight > 0 ? wrap.clientHeight - 32 : 600
        const z = zoom === 'fit' ? fitScale(d.w, d.h, maxW, maxH) : zoom
        const cv = cvRef.current
        if (!cv) return
        cv.width = Math.max(1, Math.round(d.w * z))
        cv.height = Math.max(1, Math.round(d.h * z))
        const ctx = cv.getContext('2d')
        if (ctx) ctx.drawImage(off, 0, 0, cv.width, cv.height)
        setZoomPct(Math.round(z * 100))
      })
      .catch(() => undefined)
    return () => {
      dead = true
    }
  }, [img, st, zoom])

  const apply = useCallback((next: EditState) => {
    setPast((p) => [...p, st])
    setFuture([])
    setSt(next)
  }, [st])

  const undo = useCallback((): void => {
    setPast((p) => {
      if (!p.length) return p
      const prev = p[p.length - 1]
      setFuture((f) => [...f, st])
      setSt(prev)
      return p.slice(0, -1)
    })
  }, [st])

  const redo = useCallback((): void => {
    setFuture((f) => {
      if (!f.length) return f
      const next = f[f.length - 1]
      setPast((p) => [...p, st])
      setSt(next)
      return f.slice(0, -1)
    })
  }, [st])

  const save = useCallback(async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const bmp = await loadBitmap(img.blob)
      const off = renderEdit(bmp, st, 0)
      const type = img.type === 'image/jpeg' ? 'image/jpeg' : img.type === 'image/webp' ? 'image/webp' : 'image/png'
      const blob = await canvasToBlob(off, type, 0.92)
      await putImage({ ...img, blob, size: blob.size, updatedAt: Date.now(), edited: true })
      await saveEdit(img.id, st)
      await addVersion(img.id, st, `Sauvegarde du ${new Date().toLocaleString('fr-FR')}`)
      setSavedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))
      notify(`${img.name} enregistrée 💾`)
      await onSaved()
    } catch {
      notify('Échec de l’enregistrement')
    }
    setBusy(false)
  }, [busy, img, st, onSaved])

  const revertToOriginal = useCallback((): void => {
    setPast((p) => [...p, st])
    setFuture([])
    if (revertTimer.current) clearTimeout(revertTimer.current)
    setRevertUndo(st)
    revertTimer.current = setTimeout(() => setRevertUndo(null), 8000)
    setSt(freshDefault())
    notify(`${img.name} remise à zéro — l’original est intact 🔒`)
  }, [img.name, st])

  const undoRevert = useCallback((): void => {
    if (!revertUndo) return
    setSt(revertUndo)
    setPast([])
    setFuture([])
    setRevertUndo(null)
    if (revertTimer.current) clearTimeout(revertTimer.current)
    notify('Remise à zéro annulée ↩')
  }, [revertUndo])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      const inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault()
        redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save()
      } else if (!inField && (e.key === '+' || e.key === '=')) {
        setZoom((z) => (z === 'fit' ? 1 : Math.min(4, z * 1.25)))
      } else if (!inField && e.key === '-') {
        setZoom((z) => (z === 'fit' ? 0.5 : Math.max(0.25, z / 1.25)))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const dims = outDims(img.w, img.h, st)
  const activeTab = TABS.find((t) => t.id === tab) ?? TABS[0]

  return (
    <div className="sk-editor">
      <header className="sk-ed-head">
        <h1 className="sk-ed-title">🛠 {img.name}</h1>
        <button type="button" className="sk-btn" aria-label={`Fermer l’éditeur de ${img.name}`} onClick={onClose}>
          ✕ Fermer
        </button>
      </header>

      <div className="sk-ribbon">
        <div className="sk-ribbon-tabs" role="tablist" aria-label="Onglets du ruban">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              className={`sk-ribbon-btn${tab === t.id ? ' active' : ''}`}
              aria-label={`Onglet ${t.label}`}
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              <span aria-hidden>{t.icon}</span> {t.label}
            </button>
          ))}
          <button type="button" className="sk-btn mini" aria-label={ribbonOpen ? 'Replier le ruban' : 'Déplier le ruban'} aria-expanded={ribbonOpen} onClick={() => setRibbonOpen((o) => !o)}>
            {ribbonOpen ? '▴ replier' : '▾ déplier'}
          </button>
        </div>
        {ribbonOpen && (
          <div className="sk-ribbon-panel" role="tabpanel" aria-label={`Panneau ${activeTab.label}`}>
            <p className="sk-hint">
              <b>{activeTab.label}</b> — {activeTab.hint}
            </p>
          </div>
        )}
      </div>

      <div
        className="sk-canvas-wrap"
        ref={wrapRef}
        onWheel={(e) => {
          if (e.ctrlKey) {
            e.preventDefault()
            setZoom((z) => (z === 'fit' ? 1 : Math.min(4, Math.max(0.25, z * (e.deltaY < 0 ? 1.1 : 0.9)))))
          }
        }}
      >
        <canvas ref={cvRef} className="sk-canvas" aria-label={`Aperçu édité de ${img.name}`} />
      </div>

      {revertUndo && (
        <div className="sk-banner" role="status">
          Image remise à zéro (original intact)
          <button type="button" className="sk-btn" aria-label="Annuler la remise à zéro" onClick={undoRevert}>
            Annuler
          </button>
        </div>
      )}

      <footer className="sk-status">
        <span className="sk-ed-dims">{dims.w}×{dims.h} px</span>
        <span className="sk-zoom">
          <button type="button" className="sk-btn mini" aria-label="Zoom ajuster (Fit)" onClick={() => setZoom('fit')}>
            Fit
          </button>
          <button type="button" className="sk-btn mini" aria-label="Zoom 100 %" onClick={() => setZoom(1)}>
            100 %
          </button>
          <button type="button" className="sk-btn mini" aria-label="Zoom 200 %" onClick={() => setZoom(2)}>
            200 %
          </button>
          <input type="range" min={25} max={400} value={zoom === 'fit' ? zoomPct : Math.round(zoom * 100)} aria-label="Niveau de zoom" onChange={(e) => setZoom(Number(e.target.value) / 100)} />
          <span>{zoomPct} %</span>
        </span>
        <span className="sk-hint">{savedAt ? `sauvegardé à ${savedAt}` : 'modifications non enregistrées'}</span>
        <span className="sk-status-actions">
          <button type="button" className="sk-btn mini" aria-label="Annuler (Ctrl+Z)" disabled={!past.length} onClick={undo}>
            ↶
          </button>
          <button type="button" className="sk-btn mini" aria-label="Rétablir (Ctrl+Y)" disabled={!future.length} onClick={redo}>
            ↷
          </button>
          <button type="button" className="sk-btn mini" aria-label={`Revenir à l’original de ${img.name}`} onClick={revertToOriginal}>
            🔒 Original
          </button>
          <button type="button" className="sk-btn mini primary" aria-label="Enregistrer (Ctrl+S)" disabled={busy} onClick={() => void save()}>
            💾 Enregistrer (Ctrl+S)
          </button>
          <button type="button" className="sk-btn mini" aria-label="Informations sur l’image" aria-expanded={infoOpen} onClick={() => setInfoOpen((o) => !o)}>
            ⓘ
          </button>
        </span>
      </footer>

      {infoOpen && (
        <div className="sk-pop" data-pop="skimginfo" role="dialog" aria-label={`Informations sur ${img.name}`}>
          <h3 className="sk-pop-title">ⓘ {img.name}</h3>
          <ul className="sk-list">
            <li>Dimensions : {img.w}×{img.h} px (édité : {dims.w}×{dims.h} px)</li>
            <li>Format : {img.type}</li>
            <li>Poids : {fmtBytes(img.size)}</li>
            <li>Importée le : {new Date(img.createdAt).toLocaleString('fr-FR')}</li>
            <li>Dernière modification : {new Date(img.updatedAt).toLocaleString('fr-FR')}</li>
            <li>Original conservé 🔒 (jamais modifié)</li>
          </ul>
        </div>
      )}
    </div>
  )
}
