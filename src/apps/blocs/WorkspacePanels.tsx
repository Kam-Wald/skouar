import { useDismiss } from '../../shared/useDismiss'
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { TEMPLATES, type TemplateSpec } from './templates'
import { budgetTemplate, workspaceSearch } from './workspaceLogic'
import { PageIcon } from './PageCover'
import type { Page } from './types'

export function TemplatePicker({ choose, close }: { choose: (template?: TemplateSpec) => void; close: () => void }) {
  const [selected, setSelected] = useState<TemplateSpec>()
  useDismiss('karneto-templates', true, close)
  return <section className="kn-message" role="dialog" aria-label="Modèles de pages" data-pop="karneto-templates">
    <h2>Nouvelle page</h2>
    <button className="db-btn" type="button" onClick={() => choose()}>Page vierge</button>
    <select aria-label="Choisir un modèle" value={selected?.name ?? ''} autoFocus onChange={(e) => setSelected([...TEMPLATES, budgetTemplate].find((item) => item.name === e.target.value))}>
      <option value="">Choisir un modèle</option>
      {[...TEMPLATES, budgetTemplate].map((item) => <option key={item.name} value={item.name}>{item.icon} {item.name}</option>)}
    </select>
    {selected && <>
      <ul>{selected.blocks.slice(0, 6).map((block, index) => <li key={index}>{block.text || block.type}</li>)}</ul>
      <button className="db-btn" type="button" onClick={() => choose(selected)}>Utiliser ce modèle</button>
    </>}
    <button className="db-btn" type="button" onClick={close}>Annuler</button>
  </section>
}

export function QuickPalette({ pages, open, create, close }: { pages: Page[]; open: (id: string, blockId: string | null) => void; create: () => void; close: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  useDismiss('karneto-quick', true, close)
  const results = query.trim() ? workspaceSearch(pages, query) : pages.slice(0, 10).map((page) => ({ page, blockId: null, snippet: page.title }))
  const options = [
    { icon: <Plus size={15} aria-hidden />, label: 'Nouvelle page ou modèle', run: create },
    ...results.map((result) => ({ icon: <PageIcon page={result.page} size={15}/>, label: result.snippet, run: () => open(result.page.id, result.blockId) }))
  ]
  return <section className="kn-palette" role="dialog" aria-label="Accès rapide" data-pop="karneto-quick">
    <input className="kn-menu-filter" autoFocus aria-label="Rechercher une page ou une action" placeholder="Rechercher une page…" value={query} onChange={(e) => {
      setQuery(e.target.value)
      setIndex(e.target.value.trim() ? 1 : 0)
    }} onKeyDown={(e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setIndex((previous) => Math.max(0, Math.min(options.length - 1, previous + (e.key === 'ArrowDown' ? 1 : -1))))
      }
      if (e.key === 'Enter') { e.preventDefault(); options[index]?.run() }
    }}/>
    <div className="kn-palette-list" role="listbox" aria-label="Résultats">
      {options.map((option, i) => <button role="option" aria-selected={index === i} type="button" className="kn-pal-item" key={i}
        onClick={option.run} onMouseEnter={() => setIndex(i)}>
        <span className="kn-pal-ic">{option.icon}</span>
        <span>{option.label}</span>
      </button>)}
    </div>
    <p className="kn-menu-foot">↑↓ naviguer · Entrée ouvrir · Échap fermer</p>
  </section>
}
