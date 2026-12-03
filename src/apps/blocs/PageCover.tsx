import { useState } from 'react'
import { IconView } from '../../shared/IconPicker'
import { useDismiss } from '../../shared/useDismiss'
import { COVER_COLORS, COVER_PATTERNS, coverStyle } from './covers'
import type { Page } from './types'

export function PageIcon({ page, size = 18 }: { page: Pick<Page, 'icon' | 'iconColor'>; size?: number }) {
  if (!page.icon) return null
  return <span className="kn-page-icon" style={{ color: page.iconColor ?? undefined }} aria-hidden>
    {page.icon.startsWith('lucide:') ? <IconView name={page.icon.slice(7)} size={size} /> : <span style={{ fontSize: size }}>{page.icon}</span>}
  </span>
}

export function PageCover({ cover }: Pick<Page, 'cover'>) {
  if (!cover) return null
  if (cover.kind === 'color' && /^#[0-9a-f]{3,8}$/i.test(cover.value)) {
    return <div aria-hidden className="kn-cover" style={coverStyle(cover)}/>
  }
  if (cover.kind === 'pattern' && COVER_PATTERNS.some((pattern) => pattern.id === cover.value.split('|')[0])) {
    return <div aria-hidden className="kn-cover" style={coverStyle(cover)}/>
  }
  if (cover.kind === 'file' && /^data:image\/(png|jpeg|gif|webp);base64,[\w+/=]+$/i.test(cover.value)) {
    return <img className="kn-cover" src={cover.value} alt=""/>
  }
  if (cover.kind === 'url' && /^https?:\/\//i.test(cover.value)) {
    return <a href={cover.value} rel="noreferrer" target="_blank">Lien de la couverture d’origine</a>
  }
  return null
}

// Popover façon Notion : galerie de couleurs et motifs + image locale + suppression.
export function CoverPicker({ page, apply, fail, close }: {
  page: Pick<Page, 'cover'>
  apply: (patch: Partial<Page>) => void
  fail: (message: string) => void
  close: () => void
}) {
  const [tab, setTab] = useState<'colors' | 'patterns' | 'image'>('colors')
  const [patternColor, setPatternColor] = useState(() => {
    const m = page.cover?.kind === 'pattern' ? page.cover.value.split('|')[1] : null
    return m && /^#[0-9a-f]{3,8}$/i.test(m) ? m : '#312e81'
  })
  const popKey = 'karneto-page-cover'
  useDismiss(popKey, true, close)
  const current = page.cover?.kind === 'color' ? `color:${page.cover.value}`
    : page.cover?.kind === 'pattern' ? `pattern:${page.cover.value.split('|')[0]}` : ''
  const pickColor = (color: string) => apply({ cover: { kind: 'color', value: color } })
  const pickPattern = (id: string) => apply({ cover: { kind: 'pattern', value: `${id}|${patternColor}` } })
  const recolorPattern = (hex: string) => {
    setPatternColor(hex)
    if (page.cover?.kind === 'pattern') apply({ cover: { kind: 'pattern', value: `${page.cover.value.split('|')[0]}|${hex}` } })
  }
  return <div className="kn-cover-picker" role="dialog" aria-label="Couverture de la page" data-pop={popKey}>
    <div className="kn-icon-tabs" role="tablist" aria-label="Type de couverture">
      <button type="button" role="tab" aria-selected={tab === 'colors'} className={tab === 'colors' ? 'active' : ''}
        onClick={() => setTab('colors')}>Couleurs</button>
      <button type="button" role="tab" aria-selected={tab === 'patterns'} className={tab === 'patterns' ? 'active' : ''}
        onClick={() => setTab('patterns')}>Motifs</button>
      <button type="button" role="tab" aria-selected={tab === 'image'} className={tab === 'image' ? 'active' : ''}
        onClick={() => setTab('image')}>Image</button>
    </div>
    {tab !== 'image' && <div className="kn-cover-grid" role="listbox" aria-label="Choisir une couverture">
      {tab === 'colors' && COVER_COLORS.map((color) => (
        <button key={color} type="button" role="option" aria-selected={current === `color:${color}`}
          className={`kn-cover-cell${current === `color:${color}` ? ' active' : ''}`} style={{ background: color }}
          aria-label={`Couleur ${color}`} onClick={() => pickColor(color)} />
      ))}
      {tab === 'patterns' && COVER_PATTERNS.map((pattern) => (
        <button key={pattern.id} type="button" role="option" aria-selected={current === `pattern:${pattern.id}`}
          className={`kn-cover-cell${current === `pattern:${pattern.id}` ? ' active' : ''}`} style={coverStyle({ kind: 'pattern', value: `${pattern.id}|${patternColor}` })}
          aria-label={pattern.name} title={pattern.name} onClick={() => pickPattern(pattern.id)} />
      ))}
    </div>}
    {tab === 'patterns' && <div className="kn-icon-colors" role="radiogroup" aria-label="Couleur du motif">
      {COVER_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={patternColor.toLowerCase() === c.toLowerCase()} aria-label={`Couleur ${c}`}
          className={`kn-icon-swatch${patternColor.toLowerCase() === c.toLowerCase() ? ' active' : ''}`} style={{ background: c }}
          onClick={() => recolorPattern(c)} />
      ))}
    </div>}
    {tab === 'image' && <label className="kn-cover-file">Télécharger une image locale (PNG, JPEG, GIF, WebP — 8 Mo max)
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        if (file.size > 8 * 1024 * 1024 || !/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
          fail('Choisis une image PNG, JPEG, GIF ou WebP de 8 Mo maximum.')
          return
        }
        const reader = new FileReader()
        reader.onerror = () => fail('Impossible de lire la couverture.')
        reader.onload = () => { apply({ cover: { kind: 'file', value: String(reader.result) } }); close() }
        reader.readAsDataURL(file)
      }}/>
    </label>}
    <div className="kn-icon-foot">
      <button type="button" className="db-btn" disabled={!page.cover} onClick={() => { apply({ cover: null }); close() }}>
        Retirer la couverture
      </button>
      <button type="button" className="db-btn" onClick={close}>Fermer</button>
    </div>
  </div>
}
