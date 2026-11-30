import { useState } from 'react'
import { useDismiss } from '../../../shared/useDismiss'
import {
  BLEND_MODES,
  FONTS,
  SHAPE_KINDS,
  STICKERS,
  duplicateLayer,
  layerBounds,
  moveLayer,
  newImageLayer,
  newMaskLayer,
  newShapeLayer,
  newStickerLayer,
  newTextLayer,
  outDims,
  patchLayer,
  type EditState,
  type Layer
} from '../logic'
import { uid, type SkImage } from '../store'

interface Props {
  img: SkImage
  st: EditState
  apply: (next: EditState) => void
  sel: string | null
  setSel: (id: string | null) => void
  images: SkImage[]
  colors: string[]
}

const measure = (t: string, px: number): number => t.length * px * 0.5

const KIND_ICON: Record<string, string> = { text: 'T', sticker: '😀', image: '🖼', shape: '➡', mask: '⬛' }

export default function CalquesPanel({ img, st, apply, sel, setSel, images, colors }: Props): JSX.Element {
  const [imgPick, setImgPick] = useState(false)
  useDismiss('skimgpick', imgPick, () => setImgPick(false))
  const selLayer = st.layers.find((l) => l.id === sel) ?? null
  const d = outDims(img.w, img.h, st)

  const add = (l: Layer): void => {
    apply({ ...st, layers: [...st.layers, l] })
    setSel(l.id)
  }
  const patchSel = (patch: Record<string, unknown>): void => {
    if (!sel) return
    apply({ ...st, layers: patchLayer(st.layers, sel, patch) })
  }
  const centerH = (): void => {
    if (!selLayer) return
    const b = layerBounds(selLayer, d.w, d.h, measure)
    patchSel({ x: Math.round(((d.w - b.w) / 2 / d.w) * 10000) / 10000 })
  }
  const centerV = (): void => {
    if (!selLayer) return
    const b = layerBounds(selLayer, d.w, d.h, measure)
    patchSel({ y: Math.round(((d.h - b.h) / 2 / d.h) * 10000) / 10000 })
  }

  return (
    <div className="sk-panel-col">
      <div className="sk-chip-row sk-chip-wrap">
        <button type="button" className="sk-chip-btn" aria-label="Ajouter un texte" onClick={() => add(newTextLayer(uid()))}>
          T Texte
        </button>
        <button type="button" className="sk-chip-btn" aria-label="Ajouter un sticker" onClick={() => add(newStickerLayer(uid(), '⭐'))}>
          😀 Sticker
        </button>
        <button type="button" className="sk-chip-btn" aria-label="Ajouter une forme" onClick={() => add(newShapeLayer(uid(), 'arrow'))}>
          ➡ Forme
        </button>
        <button type="button" className="sk-chip-btn" aria-label="Ajouter un masque" onClick={() => add(newMaskLayer(uid()))}>
          ⬛ Masque
        </button>
        <button
          type="button"
          className={`sk-chip-btn${imgPick ? ' active' : ''}`}
          aria-label="Ajouter une image"
          aria-expanded={imgPick}
          onClick={() => setImgPick((o) => !o)}
        >
          🖼 Image
        </button>
        <button type="button" className="sk-chip-btn" aria-label="Centrer horizontalement" disabled={!selLayer} onClick={centerH}>
          ↔ Centrer H
        </button>
        <button type="button" className="sk-chip-btn" aria-label="Centrer verticalement" disabled={!selLayer} onClick={centerV}>
          ↕ Centrer V
        </button>
      </div>

      {imgPick && (
        <div className="sk-pop" data-pop="skimgpick" role="dialog" aria-label="Choisir une image comme calque">
          <h3 className="sk-pop-title">Image de la bibliothèque</h3>
          <div className="sk-chip-row sk-chip-wrap">
            {images
              .filter((im) => im.id !== img.id)
              .map((im) => (
                <button
                  key={im.id}
                  type="button"
                  className="sk-chip-btn"
                  aria-label={`Calque image ${im.name}`}
                  onClick={() => {
                    add(newImageLayer(uid(), im.id))
                    setImgPick(false)
                  }}
                >
                  {im.name}
                </button>
              ))}
          </div>
        </div>
      )}

      {st.layers.length === 0 ? (
        <p className="sk-hint">
          Aucun calque pour l'instant. Ajoutez un <b>texte</b>, un <b>sticker</b>, une <b>forme</b> (flèche, cercle, surlignage, numéro), un{' '}
          <b>masque</b> de confidentialité (flou / pixelisé) ou une <b>image</b> de la bibliothèque en double exposition. Glissez ensuite le
          calque directement sur la photo (poignée en bas à droite pour redimensionner, en haut pour tourner ; <kbd>Alt</kbd> ignore
          l'aimantation).
        </p>
      ) : (
        <div className="sk-layer-list">
          {[...st.layers].reverse().map((l) => (
            <div key={l.id} className={`sk-layer-row${sel === l.id ? ' active' : ''}`}>
              <button
                type="button"
                className="sk-chip-btn"
                aria-label={`Sélectionner le calque ${l.name}`}
                aria-pressed={sel === l.id}
                onClick={() => setSel(sel === l.id ? null : l.id)}
              >
                <span aria-hidden>{KIND_ICON[l.kind] ?? '·'}</span> {l.name}
              </button>
              <button
                type="button"
                className={`sk-chip-btn${l.visible ? '' : ' off'}`}
                aria-label={`Basculer la visibilité de ${l.name}`}
                aria-pressed={l.visible}
                onClick={() => apply({ ...st, layers: patchLayer(st.layers, l.id, { visible: !l.visible }) })}
              >
                👁
              </button>
              <button type="button" className="sk-chip-btn" aria-label={`Monter le calque ${l.name}`} onClick={() => apply({ ...st, layers: moveLayer(st.layers, l.id, 1) })}>
                ↑
              </button>
              <button type="button" className="sk-chip-btn" aria-label={`Descendre le calque ${l.name}`} onClick={() => apply({ ...st, layers: moveLayer(st.layers, l.id, -1) })}>
                ↓
              </button>
              <button
                type="button"
                className="sk-chip-btn"
                aria-label={`Dupliquer le calque ${l.name}`}
                onClick={() => apply({ ...st, layers: [...st.layers, duplicateLayer(l, uid())] })}
              >
                ⧉
              </button>
              <button
                type="button"
                className="sk-chip-btn danger"
                aria-label={`Supprimer le calque ${l.name}`}
                onClick={() => {
                  apply({ ...st, layers: st.layers.filter((x) => x.id !== l.id) })
                  if (sel === l.id) setSel(null)
                }}
              >
                ✕
              </button>
              <label className="sk-field sk-layer-op">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={l.opacity}
                  aria-label={`Opacité de ${l.name}`}
                  onChange={(e) => apply({ ...st, layers: patchLayer(st.layers, l.id, { opacity: Number(e.target.value) }) })}
                />
                {Math.round(l.opacity * 100)} %
              </label>
            </div>
          ))}
        </div>
      )}

      {selLayer && (
        <div className="sk-panel">
          <h4 className="sk-h3">Calque sélectionné : {selLayer.name}</h4>
          <label className="sk-field">
            Nom du calque
            <input className="sk-input" aria-label="Nom du calque" value={selLayer.name} onChange={(e) => patchSel({ name: e.target.value })} />
          </label>
          {selLayer.kind === 'text' && (
            <>
              <label className="sk-field">
                Texte du calque
                <textarea className="sk-input" rows={3} aria-label="Texte du calque" value={selLayer.text} onChange={(e) => patchSel({ text: e.target.value })} />
              </label>
              <label className="sk-field">
                Police du texte
                <select className="sk-input" aria-label="Police du texte" value={selLayer.font} onChange={(e) => patchSel({ font: e.target.value })}>
                  {FONTS.map((f) => (
                    <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sk-crop-nums">
                <label className="sk-field">
                  Taille du texte : {Math.round(selLayer.size * 1000) / 10} %
                  <input type="range" min={0.02} max={0.4} step={0.005} value={selLayer.size} aria-label="Taille du texte" onChange={(e) => patchSel({ size: Number(e.target.value) })} />
                </label>
                <label className="sk-field">
                  Interligne : {selLayer.lineHeight}
                  <input type="range" min={1} max={2.5} step={0.05} value={selLayer.lineHeight} aria-label="Interligne du texte" onChange={(e) => patchSel({ lineHeight: Number(e.target.value) })} />
                </label>
              </div>
              <div className="sk-chip-row">
                <button type="button" className={`sk-chip-btn${selLayer.bold ? ' active' : ''}`} aria-label="Gras du texte" aria-pressed={selLayer.bold} onClick={() => patchSel({ bold: !selLayer.bold })}>
                  B
                </button>
                <button type="button" className={`sk-chip-btn${selLayer.italic ? ' active' : ''}`} aria-label="Italique du texte" aria-pressed={selLayer.italic} onClick={() => patchSel({ italic: !selLayer.italic })}>
                  I
                </button>
                <select className="sk-input" aria-label="Alignement du texte" value={selLayer.align} onChange={(e) => patchSel({ align: e.target.value })}>
                  <option value="left">Gauche</option>
                  <option value="center">Centré</option>
                  <option value="right">Droite</option>
                </select>
              </div>
              <div className="sk-crop-nums">
                <label className="sk-field">
                  Couleur du texte
                  <input type="color" className="sk-input sk-color" aria-label="Couleur du texte" value={selLayer.color} onChange={(e) => patchSel({ color: e.target.value })} />
                </label>
                <label className="sk-field">
                  Couleur de fond du texte
                  <input type="color" className="sk-input sk-color" aria-label="Couleur de fond du texte" value={selLayer.bg} onChange={(e) => patchSel({ bg: e.target.value })} />
                </label>
                <label className="sk-field">
                  Opacité du fond : {selLayer.bgOpacity}
                  <input type="range" min={0} max={1} step={0.05} value={selLayer.bgOpacity} aria-label="Opacité du fond du texte" onChange={(e) => patchSel({ bgOpacity: Number(e.target.value) })} />
                </label>
              </div>
            </>
          )}
          {selLayer.kind === 'sticker' && (
            <div className="sk-crop-nums">
              <label className="sk-field">
                Emoji du sticker
                <select className="sk-input" aria-label="Emoji du sticker" value={selLayer.emoji} onChange={(e) => patchSel({ emoji: e.target.value })}>
                  {STICKERS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sk-field">
                Taille du sticker : {Math.round(selLayer.size * 1000) / 10} %
                <input type="range" min={0.03} max={0.5} step={0.01} value={selLayer.size} aria-label="Taille du sticker" onChange={(e) => patchSel({ size: Number(e.target.value) })} />
              </label>
            </div>
          )}
          {selLayer.kind === 'shape' && (
            <div className="sk-crop-nums">
              <label className="sk-field">
                Type de forme
                <select className="sk-input" aria-label="Type de forme" value={selLayer.shape} onChange={(e) => patchSel({ shape: e.target.value })}>
                  {SHAPE_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sk-field">
                Couleur de la forme
                <input type="color" className="sk-input sk-color" aria-label="Couleur de la forme" value={selLayer.color} onChange={(e) => patchSel({ color: e.target.value })} />
              </label>
              <label className="sk-field">
                Épaisseur de la forme : {selLayer.width}
                <input type="range" min={1} max={24} value={selLayer.width} aria-label="Épaisseur de la forme" onChange={(e) => patchSel({ width: Number(e.target.value) })} />
              </label>
              {selLayer.shape === 'number' && (
                <label className="sk-field">
                  Numéro de la forme
                  <input type="number" min={1} className="sk-input sk-num" aria-label="Numéro de la forme" value={selLayer.num} onChange={(e) => patchSel({ num: Math.max(1, Number(e.target.value) || 1) })} />
                </label>
              )}
            </div>
          )}
          {selLayer.kind === 'mask' && (
            <label className="sk-field">
              Mode du masque
              <select className="sk-input" aria-label="Mode du masque" value={selLayer.mode} onChange={(e) => patchSel({ mode: e.target.value })}>
                <option value="blur">Flou</option>
                <option value="pixel">Pixelisé</option>
              </select>
            </label>
          )}
          {selLayer.kind === 'image' && (
            <label className="sk-field">
              Mode de fusion de l'image
              <select className="sk-input" aria-label="Mode de fusion de l'image" value={selLayer.blend} onChange={(e) => patchSel({ blend: e.target.value })}>
                {BLEND_MODES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {colors.length > 0 && (selLayer.kind === 'text' || selLayer.kind === 'shape') && (
            <div className="sk-chip-row sk-chip-wrap" aria-label="Couleurs récentes">
              {colors.map((c) => (
                <button key={c} type="button" className="sk-pal-swatch" style={{ background: c }} aria-label={`Appliquer la couleur ${c}`} onClick={() => patchSel({ color: c })}>
                  {c}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
