import { useDismiss } from '../../shared/useDismiss'
import { useId, useState } from 'react'
import { BLOCK_CATS, BLOCK_CAT_ORDER, BLOCK_TYPES } from './blockTypes'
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
  return <div className="kn-menu" data-pop={popKey} role="dialog" aria-label="Types de blocs"
    onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
      }
    }}>
    <input aria-label="Filtrer les blocs" value={query} autoFocus onChange={(event) => {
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
    <div className="kn-menu-choices">
      {BLOCK_CAT_ORDER.map((category) => {
        const choices = items.filter((item) => BLOCK_CATS[item.type] === category)
        return choices.length > 0 && <section key={category} aria-label={category}>
          <p>{category}</p>
          {choices.map((item) => <button key={item.type} type="button" className="db-btn"
            aria-current={items[index] === item ? 'true' : undefined}
            onClick={() => choose(item.type)}>{item.label} {item.title}</button>)}
        </section>
      })}
    </div>
    {!items.length && <p role="status">Aucun type de bloc correspondant.</p>}
    <button type="button" className="db-btn" onClick={close}>Fermer</button>
  </div>
}
