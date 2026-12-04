import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useDismiss } from './useDismiss'
import { fuzzyRank } from './fuzzy'

// Palette de commandes commune (Ctrl+K) — même présentation dans toutes les applis Skouar.

export interface PaletteCommand {
  id: string
  label: string
  /** icône (Lucide ou emoji) affichée à gauche */
  icon?: ReactNode
  /** texte à droite (raccourci, info) */
  hint?: string
  /** mots-clés supplémentaires pour la recherche floue */
  keywords?: string
  run: () => void
}

interface Props {
  commands: PaletteCommand[]
  onClose: () => void
  /** libellé du champ, ex. « Une commande… » */
  placeholder?: string
  title?: string
  /** requête initiale (ex. pré-remplie depuis la barre commune) */
  initialQuery?: string
}

const POP_KEY = 'skouar-cmdpal'

export function CommandPalette({ commands, onClose, placeholder = 'Une commande… (Ctrl+K)', title = 'Palette de commandes', initialQuery = '' }: Props): JSX.Element {
  const [query, setQuery] = useState(initialQuery)
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  useDismiss(POP_KEY, true, () => onClose())

  const results = useMemo(
    () => fuzzyRank(query, commands, (c) => `${c.label} ${c.keywords ?? ''}`.trim()).slice(0, 20),
    [query, commands]
  )

  useEffect(() => {
    setIndex(0)
  }, [query])

  // pré-remplissage externe (barre commune) : suit la requête initiale tant qu'elle change
  useEffect(() => {
    setQuery(initialQuery)
  }, [initialQuery])

  useEffect(() => {
    const el = listRef.current?.querySelector('[aria-selected="true"]')
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
  }, [index])

  const run = (cmd: PaletteCommand | undefined): void => {
    if (!cmd) return
    onClose()
    cmd.run()
  }

  return (
    <div className="skpal-backdrop">
      <section className="skpal" role="dialog" aria-modal="true" aria-label={title} data-pop={POP_KEY}>
        <input
          className="skpal-input"
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="skpal-list"
          aria-activedescendant={results[index] ? `skpal-opt-${results[index].id}` : undefined}
          aria-label={title}
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setIndex((i) => Math.min(i + 1, Math.max(0, results.length - 1)))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(results[index] ?? results[0])
            }
          }}
        />
        <div className="skpal-list" role="listbox" id="skpal-list" ref={listRef}>
          {results.map((cmd, i) => (
            <button
              key={cmd.id}
              type="button"
              role="option"
              id={`skpal-opt-${cmd.id}`}
              aria-label={cmd.label}
              aria-selected={i === index}
              className="skpal-item"
              onClick={() => run(cmd)}
              onMouseEnter={() => setIndex(i)}
            >
              <span className="skpal-ic" aria-hidden>{cmd.icon}</span>
              <span className="skpal-label">{cmd.label}</span>
              {cmd.hint && <span className="skpal-hint">{cmd.hint}</span>}
            </button>
          ))}
          {results.length === 0 && <p className="skpal-empty" role="status">Aucune commande ne correspond.</p>}
        </div>
        <p className="skpal-foot">↑↓ naviguer · Entrée exécuter · Échap fermer</p>
      </section>
    </div>
  )
}

/** Attache Ctrl/Cmd+K : bascule la palette. */
export function useCmdK(active: boolean, onToggle: () => void): void {
  const ref = useRef(onToggle)
  ref.current = onToggle
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}
