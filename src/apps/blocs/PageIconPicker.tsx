import { useMemo, useState } from 'react'
import { LUCIDE_ICONS } from '../../shared/IconPicker'
import { useDismiss } from '../../shared/useDismiss'
import { DEFAULT_ICON_COLOR, PAGE_EMOJIS, PAGE_ICON_COLORS, iconKind, lucideName } from './pageIcon'
import type { Page } from './types'

const normalize = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

export function PageIconPicker({ page, apply, close }: {
  page: Pick<Page, 'icon' | 'iconColor'>
  apply: (patch: Partial<Page>) => void
  close: () => void
}) {
  const [tab, setTab] = useState<'lucide' | 'emoji'>(iconKind(page.icon) === 'emoji' ? 'emoji' : 'lucide')
  const [query, setQuery] = useState('')
  const [color, setColor] = useState(page.iconColor || DEFAULT_ICON_COLOR)
  const popKey = 'karneto-page-icon'
  useDismiss(popKey, true, close)

  const lucideItems = useMemo(() => Object.entries(LUCIDE_ICONS).filter(([name]) =>
    normalize(name).includes(normalize(query))), [query])
  const emojiItems = useMemo(() => PAGE_EMOJIS.filter((emoji) =>
    !query.trim() || emoji.includes(query.trim())), [query])

  const pick = (icon: string) => {
    apply({ icon, iconColor: color })
    close()
  }

  return <div className="kn-icon-picker" role="dialog" aria-label="Icône de la page" data-pop={popKey}>
    <input
      className="kn-icon-search"
      aria-label="Rechercher une icône"
      placeholder="Rechercher une icône…"
      value={query}
      autoFocus
      onChange={(event) => setQuery(event.target.value)}
    />
    <div className="kn-icon-tabs" role="tablist" aria-label="Type d’icône">
      <button type="button" role="tab" aria-selected={tab === 'lucide'} className={tab === 'lucide' ? 'active' : ''}
        onClick={() => setTab('lucide')}>Icônes</button>
      <button type="button" role="tab" aria-selected={tab === 'emoji'} className={tab === 'emoji' ? 'active' : ''}
        onClick={() => setTab('emoji')}>Emoji</button>
    </div>
    <div className="kn-icon-grid" role="listbox" aria-label="Choisir une icône">
      {tab === 'lucide' && lucideItems.map(([name, C]) => (
        <button key={name} type="button" role="option" aria-selected={lucideName(page.icon) === name}
          className={`kn-icon-cell${lucideName(page.icon) === name ? ' active' : ''}`} title={name}
          onClick={() => pick(`lucide:${name}`)}>
          <C size={18} style={{ color }} aria-hidden />
        </button>
      ))}
      {tab === 'emoji' && emojiItems.map((emoji) => (
        <button key={emoji} type="button" role="option" aria-selected={iconKind(page.icon) === 'emoji' && page.icon === emoji}
          className={`kn-icon-cell kn-icon-emoji${iconKind(page.icon) === 'emoji' && page.icon === emoji ? ' active' : ''}`}
          onClick={() => pick(emoji)}>
          <span style={{ color }} aria-hidden>{emoji}</span>
        </button>
      ))}
      {tab === 'lucide' && lucideItems.length === 0 && <p className="kn-icon-empty">Aucune icône ne correspond.</p>}
      {tab === 'emoji' && emojiItems.length === 0 && <p className="kn-icon-empty">Aucun emoji ne correspond.</p>}
    </div>
    {tab === 'lucide' && <div className="kn-icon-colors" role="radiogroup" aria-label="Couleur de l’icône">
      {PAGE_ICON_COLORS.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Couleur ${c}`}
          className={`kn-icon-swatch${color === c ? ' active' : ''}`} style={{ background: c }}
          onClick={() => setColor(c)} />
      ))}
    </div>}
    <div className="kn-icon-foot">
      <button type="button" className="db-btn" disabled={!page.icon} onClick={() => { apply({ icon: null, iconColor: null }); close() }}>
        Retirer l’icône
      </button>
      <button type="button" className="db-btn" onClick={close}>Fermer</button>
    </div>
  </div>
}
