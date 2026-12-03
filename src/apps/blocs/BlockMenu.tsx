import { useDismiss } from '../../shared/useDismiss'
import { useId, useState } from 'react'
import { BLOCK_CATS, BLOCK_CAT_ORDER, BLOCK_DESCS, BLOCK_TYPES } from './blockTypes'
import type { BlockType } from './types'

const normalize = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

export default function BlockMenu({ choose, close, dismiss }: { choose: (type: BlockType) => void; close: () => void; dismiss: () => void }) {
  const [query, setQuery] = useState('')
  const popKey = useId()
  useDismiss(popKey, true, (reason) => reason === 'escape' ? close() : dismiss())
  const [index, setIndex] = useState(0)
  const items = BLOCK_CAT_ORDER.flatMap((category) => BLOCK_TYPES.filter((item) =>
    BLOCK_CATS[item.type] === category && normalize(item.title).includes(normalize(query))
  ))
  return <div className="kn-menu" data-pop={popKey} role="dialog" aria-label="Insérer un bloc"
    onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    }}>
    <input className="kn-menu-filter" aria-label="Filtrer les blocs" placeholder="Tapez « / » puis filtrez…" value={query} autoFocus onChange={(event) => {
      setQuery(event.target.value)
      setIndex(0)
    }} onKeyDown={(event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setIndex((previous) => Math.max(0, Math.min(items.length - 1, previous + (event.key === 'ArrowDown' ? 1 : -1))))
      }
      if (event.key === 'Enter' && items[index]) {
        event.preventDefault()
        choose(items[index].type)
      }
    }}/>
    <div className="kn-menu-choices" role="listbox" aria-label="Types de blocs">
      {BLOCK_CAT_ORDER.map((category) => {
        const choices = items.filter((item) => BLOCK_CATS[item.type] === category)
        return choices.length > 0 && <section key={category} aria-label={category}>
          <p className="kn-menu-cat">{category}</p>
          {choices.map((item) => <button key={item.type} type="button" role="option" className="kn-menu-item"
            aria-selected={items[index] === item}
            onClick={() => choose(item.type)}
            onMouseEnter={() => setIndex(items.indexOf(item))}>
            <span className="kn-menu-ic" aria-hidden>{item.label}</span>
            <span className="kn-menu-txt">
              <strong>{item.title}</strong>
              <small>{BLOCK_DESCS[item.type]}</small>
            </span>
          </button>)}
        </section>
      })}
    </div>
    {!items.length && <p className="kn-menu-empty" role="status">Aucun type de bloc correspondant.</p>}
    <p className="kn-menu-foot">↑↓ naviguer · Entrée insérer · Échap fermer</p>
  </div>
}
