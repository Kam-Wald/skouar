import { Crop, Download, Frame, Layers, PanelRightClose, PanelRightOpen, SlidersHorizontal, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { DEFAULT_EXPPREF, DEFAULT_EDIT, autoFilter, clampFine, exportName, fmtBytes, lineAngleDeg, normalizeEdit, outDims, patchLayer, webmName, webmSupported, type EditState, type ExpPref, type UserPreset } from '../logic'
import { canvasToBlob, downloadBlob, exportAnimated, loadBitmap, primeImage, renderEdit } from '../render'
import { addVersion, extOf, kv, listImages, loadEdit, putImage, saveEdit, type SkImage } from '../store'
import { eraseColor, pickColor } from '../magic'
import CanvasStage, { type StageAction, type StageMode } from './CanvasStage'
import AjusterPanel from './AjusterPanel'
import FiltresPanel from './FiltresPanel'
import CadresPanel from './CadresPanel'
import CalquesPanel from './CalquesPanel'
import ExporterPanel from './ExporterPanel'

interface Props {
  img: SkImage
  onClose: () => void
  onSaved: () => Promise<void>
}

const TABS = [
  { id: 'ajuster', label: 'Ajuster', icon: Crop },
  { id: 'filtres', label: 'Filtres', icon: SlidersHorizontal },
  { id: 'cadres', label: 'Cadres', icon: Frame },
  { id: 'calques', label: 'Calques', icon: Layers },
  { id: 'exporter', label: 'Exporter', icon: Download },
] as const

type EditorTab = typeof TABS[number]['id']

const freshDefault = (): EditState => ({ ...DEFAULT_EDIT, filter: { ...DEFAULT_EDIT.filter }, frame: { ...DEFAULT_EDIT.frame }, layers: [] })

export default function EditorView({ img, onClose, onSaved }: Props): JSX.Element {
  const [st, setSt] = useState<EditState>(freshDefault())
  const [src, setSrc] = useState<Blob>(img.blob)
  const [past, setPast] = useState<EditState[]>([])
  const [future, setFuture] = useState<EditState[]>([])
  const [tab, setTab] = useState<EditorTab>('ajuster')
  const [ribbonOpen, setRibbonOpen] = useState(() => typeof matchMedia !== 'function' || !matchMedia('(max-width: 640px)').matches)
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [zoomPct, setZoomPct] = useState(100)
  const [savedAt, setSavedAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [revertUndo, setRevertUndo] = useState<EditState | null>(null)
  const [mode, setMode] = useState<StageMode>('none')
  const [compare, setCompare] = useState(false)
  const [comparePos, setComparePos] = useState(50)
  const [tol, setTol] = useState(24)
  const [colors, setColors] = useState<string[]>([])
  const [presets, setPresets] = useState<UserPreset[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [images, setImages] = useState<SkImage[]>([])
  const [cacheTick, setCacheTick] = useState(0)
  const [exp, setExpState] = useState<ExpPref>(DEFAULT_EXPPREF)
  const revertTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useDismiss('skimginfo', infoOpen, () => setInfoOpen(false))

  useEffect(() => {
    let dead = false
    void loadEdit(img.id).then((e) => {
      if (!dead) setSt(normalizeEdit(e as unknown as Record<string, unknown>))
    })
    void (async () => {
      const imgs = await listImages()
      if (dead) return
      setImages(imgs)
      for (const im of imgs) await primeImage(im.id, im.blob).catch(() => undefined)
      if (!dead) setCacheTick((t) => t + 1)
    })()
    setPast([])
    setFuture([])
    setSel(null)
    setSrc(img.blob)
    void kv.loadKV<string[]>('skcolors').then((c) => {
      if (!dead && c) setColors(c)
    })
    void kv.loadKV<UserPreset[]>('skpresets').then((p) => {
      if (!dead && p) setPresets(p)
    })
    void kv.loadKV<ExpPref>('skexp').then((e) => {
      if (!dead && e) setExpState({ ...DEFAULT_EXPPREF, ...e })
    })
    return () => {
      dead = true
    }
  }, [img.id, img.blob])

  useEffect(() => {
    const id = setTimeout(() => void saveEdit(img.id, st), 400)
    return () => clearTimeout(id)
  }, [img.id, st])

  const apply = useCallback(
    (next: EditState) => {
      setPast((p) => [...p, st])
      setFuture([])
      setSt(next)
    },
    [st]
  )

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
      const bmp = await loadBitmap(src)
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
  }, [busy, img, src, st, onSaved])

  const revertToOriginal = useCallback((): void => {
    setPast((p) => [...p, st])
    setFuture([])
    if (revertTimer.current) clearTimeout(revertTimer.current)
    setRevertUndo(st)
    revertTimer.current = setTimeout(() => setRevertUndo(null), 8000)
    setSt(freshDefault())
    setSrc(img.blob)
    notify(`${img.name} remise à zéro — l’original est intact 🔒`)
  }, [img, st])

  const undoRevert = useCallback((): void => {
    if (!revertUndo) return
    setSt(revertUndo)
    setPast([])
    setFuture([])
    setRevertUndo(null)
    if (revertTimer.current) clearTimeout(revertTimer.current)
    notify('Remise à zéro annulée ↩')
  }, [revertUndo])

  const setExp = useCallback((e: ExpPref): void => {
    setExpState(e)
    void kv.saveKV('skexp', e)
  }, [])

  const doExport = useCallback(async (): Promise<void> => {
    try {
      const bmp = await loadBitmap(src)
      const off = renderEdit(bmp, st, 0)
      const blob = await canvasToBlob(off, exp.type, exp.quality)
      await downloadBlob(blob, exportName(img.name, extOf(exp.type)))
      notify(`${img.name} exportée en ${extOf(exp.type).toUpperCase()} (${fmtBytes(blob.size)}) ⬇`)
    } catch {
      notify('Export indisponible')
    }
  }, [src, st, exp, img.name])

  const doWebm = useCallback(async (): Promise<void> => {
    if (!webmSupported()) {
      notify('WebM animé indisponible sur ce navigateur')
      return
    }
    try {
      const bmp = await loadBitmap(src)
      const blob = await exportAnimated(bmp, st, 3)
      await downloadBlob(blob, webmName(img.name))
      notify(`${img.name} exportée en WebM animé (3 s) 🎞`)
    } catch {
      notify('Export WebM échoué')
    }
  }, [src, st, img.name])

  const onPickColor = useCallback((hex: string): void => {
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(hex).catch(() => undefined)
    setColors((c) => {
      const next = [hex, ...c.filter((x) => x !== hex)].slice(0, 8)
      void kv.saveKV('skcolors', next)
      return next
    })
    notify(`Couleur copiée : ${hex} 🎨`)
  }, [])

  const onSavePresets = useCallback((next: UserPreset[]): void => {
    setPresets(next)
    void kv.saveKV('skpresets', next)
  }, [])

  const onAuto = useCallback(async (): Promise<void> => {
    try {
      const bmp = await loadBitmap(src)
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const cx = c.getContext('2d')
      if (!cx) throw new Error('no ctx')
      cx.drawImage(bmp, 0, 0)
      const f = autoFilter(cx.getImageData(0, 0, c.width, c.height).data)
      apply({ ...st, filter: f })
      notify(`Amélioration automatique : luminosité ${f.brightness}, contraste ${f.contrast} ✨`)
    } catch {
      notify('Auto indisponible sur cette image')
    }
  }, [src, st, apply])

  const onAction = (a: StageAction): void => {
    if (a.type === 'layerSelect') {
      setSel(a.id)
    } else if (a.type === 'layerPatch') {
      apply({ ...st, layers: patchLayer(st.layers, a.id, a.patch) })
    } else if (a.type === 'crop') {
      apply({ ...st, crop: a.rect })
    } else if (a.type === 'line') {
      const ang = Math.round(clampFine(-lineAngleDeg(a.x1, a.y1, a.x2, a.y2)) * 10) / 10
      apply({ ...st, fineRot: ang })
      notify(`Redressé de ${ang}° 📏`)
    } else if (a.type === 'magic') {
      void eraseColor(src, a.x, a.y, tol).then(({ blob, erased, total }) => {
        setSrc(blob)
        notify(erased > 0 ? `Fond effacé : ${erased}/${total} pixels → PNG transparent 🪄` : 'Aucune teinte proche trouvée — augmente la tolérance')
      })
    } else if (a.type === 'pipette') {
      void pickColor(src, a.x, a.y).then((hex) => {
        if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(hex).catch(() => undefined)
        setColors((c) => {
          const next = [hex, ...c.filter((x) => x !== hex)].slice(0, 8)
          void kv.saveKV('skcolors', next)
          return next
        })
        notify(`Couleur copiée : ${hex} 💉`)
      })
    }
  }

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
  const changeTab = (id: EditorTab): void => {
    setTab(id)
    setRibbonOpen(true)
    setMode((m) => (id === 'calques' ? 'layer' : m === 'layer' ? 'none' : m))
  }

  return (
    <div className="sk-editor">
      <header className="sk-ed-head">
        <h1 className="sk-ed-title">{img.name}</h1>
        <button type="button" className="sk-btn" aria-label={`Fermer l’éditeur de ${img.name}`} onClick={onClose}>
          <X size={15} aria-hidden /> Fermer
        </button>
      </header>

      <div className={`sk-edit-workspace${ribbonOpen ? '' : ' tools-collapsed'}`}>
        <section className="sk-edit-preview" aria-label="Aperçu de l’image">
          <CanvasStage
            img={img}
            src={src}
            orig={img.orig}
            st={st}
            zoom={zoom}
            mode={mode}
            compare={compare}
            comparePos={comparePos}
            sel={sel}
            tick={cacheTick}
            onAction={onAction}
            onZoom={(z) => {
              setZoom(z)
              if (z !== 'fit') setZoomPct(Math.round(z * 100))
            }}
          />
          {compare && (
            <input
              type="range"
              min={0}
              max={100}
              value={comparePos}
              aria-label="Position du comparatif avant/après"
              className="sk-compare-slider"
              onChange={(e) => setComparePos(Number(e.target.value))}
            />
          )}
        </section>
        <section className="sk-ribbon" aria-label="Réglages de l’image">
          <div className="sk-ribbon-tabs" role="tablist" aria-label="Onglets du ruban">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                className={`sk-ribbon-btn${tab === t.id ? ' active' : ''}`}
                aria-label={`Onglet ${t.label}`}
                aria-selected={tab === t.id}
                onClick={() => changeTab(t.id)}
              >
                <t.icon size={16} aria-hidden /> {t.label}
              </button>
            ))}
            <button type="button" className="sk-btn mini" aria-label={ribbonOpen ? 'Replier le ruban' : 'Déplier le ruban'} aria-expanded={ribbonOpen} onClick={() => setRibbonOpen((o) => !o)}>
              {ribbonOpen ? <PanelRightClose size={16} aria-hidden /> : <PanelRightOpen size={16} aria-hidden />}
            </button>
          </div>
          {ribbonOpen && (
            <div className="sk-ribbon-panel" role="tabpanel" aria-label={`Panneau ${activeTab.label}`}>
              {tab === 'ajuster' ? (
                <AjusterPanel
                  img={img}
                  st={st}
                  apply={apply}
                  mode={mode}
                  setMode={setMode}
                  compare={compare}
                  setCompare={setCompare}
                  tol={tol}
                  setTol={setTol}
                  colors={colors}
                  onCopyColor={(hex) => {
                    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(hex).catch(() => undefined)
                    notify(`Couleur copiée : ${hex} 🎨`)
                  }}
                />
              ) : tab === 'filtres' ? (
                <FiltresPanel img={img} st={st} apply={apply} onAuto={() => void onAuto()} presets={presets} onSavePresets={onSavePresets} />
              ) : tab === 'cadres' ? (
                <CadresPanel img={img} src={src} st={st} apply={apply} />
              ) : tab === 'calques' ? (
                <CalquesPanel img={img} st={st} apply={apply} sel={sel} setSel={setSel} images={images} colors={colors} />
              ) : tab === 'exporter' ? (
                <ExporterPanel img={img} src={src} st={st} apply={apply} exp={exp} setExp={setExp} onExport={() => void doExport()} onWebm={() => void doWebm()} onPickColor={onPickColor} />
              ) : null}
            </div>
          )}
        </section>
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
          <button type="button" className="sk-btn mini" aria-label="Zoom 100 %" onClick={() => { setZoom(1); setZoomPct(100) }}>
            100 %
          </button>
          <button type="button" className="sk-btn mini" aria-label="Zoom 200 %" onClick={() => { setZoom(2); setZoomPct(200) }}>
            200 %
          </button>
          <input
            type="range"
            min={25}
            max={400}
            value={zoom === 'fit' ? zoomPct : Math.round(zoom * 100)}
            aria-label="Niveau de zoom"
            onChange={(e) => { const v = Number(e.target.value) / 100; setZoom(v); setZoomPct(Math.round(v * 100)) }}
          />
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
          <button type="button" className="sk-btn mini" data-pop="skimginfo" aria-label="Informations sur l’image" aria-expanded={infoOpen} onClick={() => setInfoOpen((o) => !o)}>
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
