import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { searchGlobal } from './engine'
import type { SearchOutcome } from './types'

const Q_KEY = 'skouar:gsearch:q'
const SCROLL_KEY = 'skouar:gsearch:scroll'

export default function SearchOverlay({ onClose }: { onClose: () => void }): JSX.Element {
  const navigate = useNavigate()
  const [q, setQ] = useState(() => sessionStorage.getItem(Q_KEY) ?? '')
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null)
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const run = useCallback(async (query: string): Promise<void> => {
    setLoading(true)
    try {
      const res = await searchGlobal(query)
      setOutcome(res)
      setActive(0)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    inputRef.current?.focus()
    const savedScroll = Number(sessionStorage.getItem(SCROLL_KEY) ?? 0)
    void run(q).then(() => {
      if (listRef.current && savedScroll) listRef.current.scrollTop = savedScroll
    })
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [run, q])

  const onQ = (v: string): void => {
    setQ(v)
    sessionStorage.setItem(Q_KEY, v)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void run(v), 150)
  }

  const open = (idx: number): void => {
    const hit = outcome?.hits[idx]
    if (!hit) return
    sessionStorage.setItem(SCROLL_KEY, String(listRef.current?.scrollTop ?? 0))
    navigate(hit.doc.route)
    onClose()
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    const n = outcome?.hits.length ?? 0
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (n ? (a + 1) % n : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (n ? (a - 1 + n) % n : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      open(active)
    }
  }

  return (
    <div className="gsearch-overlay" role="dialog" aria-modal="true" aria-label="Rechercher dans Skouar" onKeyDown={onKeyDown}>
      <div className="gsearch-panel">
        <div className="gsearch-head">
          <input
            ref={inputRef}
            className="gsearch-input"
            type="search"
            aria-label="Rechercher dans Skouar (Karneto, Marge…)"
            placeholder="Rechercher dans Skouar… (ex. « assurance habitation »)"
            value={q}
            onChange={(e) => onQ(e.target.value)}
          />
          <button type="button" className="db-btn" aria-label="Fermer la recherche" onClick={onClose}>
            ✕
          </button>
        </div>
        {outcome && outcome.unavailable.length > 0 && (
          <p className="gsearch-warn" role="status">
            Source indisponible : {outcome.unavailable.join(', ')} — résultats partiels.
          </p>
        )}
        <ul className="gsearch-list" role="listbox" aria-label="Résultats" ref={listRef} onScroll={() => sessionStorage.setItem(SCROLL_KEY, String(listRef.current?.scrollTop ?? 0))}>
          {outcome?.hits.map((h, i) => (
            <li key={h.doc.id} role="option" aria-selected={i === active} className={i === active ? ' active' : ''}>
              <button type="button" className="gsearch-item" onClick={() => open(i)} onMouseEnter={() => setActive(i)}>
                <span className="gsearch-app">{h.doc.appLabel}</span>
                <strong className="gsearch-title">{h.doc.title}</strong>
                {h.doc.excerpt && <span className="gsearch-excerpt">{h.doc.excerpt}</span>}
              </button>
            </li>
          ))}
          {!loading && outcome && q.trim() && outcome.hits.length === 0 && <li className="gsearch-empty">Aucun résultat pour « {q.trim()} ».</li>}
          {!loading && !q.trim() && <li className="gsearch-empty">Tape une recherche — elle porte sur les titres, tags et extraits de Karneto et les documents de Marge.</li>}
        </ul>
        <p className="gsearch-foot" role="status">
          {loading ? 'Indexation…' : outcome ? `${outcome.hits.length} résultat${outcome.hits.length > 1 ? 's' : ''} — ↑↓ naviguer, Entrée ouvrir, Échap fermer` : ''}
        </p>
      </div>
    </div>
  )
}
