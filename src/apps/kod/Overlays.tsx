import { useMemo, useState } from 'react'
import { useDismiss } from '../../shared/useDismiss'
import { findAll, fuzzyRank, type FindOpts, type Match } from './search'
import { pathOf, type TreeNode } from './tree'
import type { KodNode } from './store'

export interface FindBarProps {
  content: string
  initialReplace: boolean
  onClose: () => void
  onSelect: (m: Match) => void
  onReplaceOne: (m: Match, repl: string, q: string, opts: FindOpts) => void
  onReplaceAll: (query: string, repl: string, opts: FindOpts) => number
}

export function FindBar(props: FindBarProps): JSX.Element {
  const [q, setQ] = useState('')
  const [repl, setRepl] = useState('')
  const [regex, setRegex] = useState(false)
  const [cs, setCs] = useState(false)
  const [idx, setIdx] = useState(0)
  const [showRepl, setShowRepl] = useState(props.initialReplace)
  useDismiss('kodfind', true, props.onClose)

  const opts: FindOpts = { regex, caseSensitive: cs }
  const matches = useMemo(() => findAll(props.content, q, opts), [props.content, q, regex, cs])
  const cur = matches[Math.min(idx, Math.max(matches.length - 1, 0))] ?? null

  const go = (m: Match | null, i: number): void => {
    if (!m) return
    setIdx(i)
    props.onSelect(m)
  }

  return (
    <div className="kd-overlay" data-pop="kodfind" role="dialog" aria-label="Rechercher dans le fichier">
      <div className="kd-find-row">
        <input
          aria-label="Rechercher"
          placeholder="Rechercher…"
          value={q}
          autoFocus
          onChange={(e) => {
            setQ(e.target.value)
            setIdx(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              const i = e.shiftKey ? (idx - 1 + matches.length) % Math.max(matches.length, 1) : matches.length ? (idx + 1) % matches.length : 0
              go(matches[i] ?? null, matches.length ? i : 0)
            }
            if (e.key === 'Escape') props.onClose()
          }}
        />
        <span className="kd-count" aria-label="Occurrences">{q ? `${matches.length ? Math.min(idx + 1, matches.length) : 0}/${matches.length}` : ''}</span>
        <button type="button" className="kd-mini" aria-label="Occurrence précédente" onClick={() => go(matches[(idx - 1 + matches.length) % Math.max(matches.length, 1)] ?? null, (idx - 1 + matches.length) % Math.max(matches.length, 1))}>↑</button>
        <button type="button" className="kd-mini" aria-label="Occurrence suivante" onClick={() => go(matches[(idx + 1) % Math.max(matches.length, 1)] ?? null, (idx + 1) % Math.max(matches.length, 1))}>↓</button>
        <button type="button" className={`kd-mini${regex ? ' active' : ''}`} aria-label="Activer la recherche regex" aria-pressed={regex} onClick={() => setRegex(!regex)}>
          .*
        </button>
        <button type="button" className={`kd-mini${cs ? ' active' : ''}`} aria-label="Respecter la casse" aria-pressed={cs} onClick={() => setCs(!cs)}>
          Aa
        </button>
        <button type="button" className="kd-mini" aria-label="Afficher le remplacement" aria-pressed={showRepl} onClick={() => setShowRepl(!showRepl)}>
          ⇄
        </button>
        <button type="button" className="kd-mini" aria-label="Fermer la recherche" onClick={props.onClose}>
          ✕
        </button>
      </div>
      {showRepl && (
        <div className="kd-find-row">
          <input aria-label="Remplacer par" placeholder="Remplacer par…" value={repl} onChange={(e) => setRepl(e.target.value)} />
          <button
            type="button"
            className="kd-mini"
            aria-label="Remplacer l'occurrence courante"
            onClick={() => {
              if (cur) props.onReplaceOne(cur, repl, q, opts)
            }}
          >
            Remplacer
          </button>
          <button
            type="button"
            className="kd-mini"
            aria-label="Tout remplacer dans le fichier"
            onClick={() => {
              const n = props.onReplaceAll(q, repl, opts)
              setQ('')
              setIdx(0)
              void n
            }}
          >
            Tout remplacer
          </button>
        </div>
      )}
      {q && matches.length > 0 && cur && <p className="kd-muted kd-find-hint">Ligne {cur.line + 1}</p>}
    </div>
  )
}

export interface ProjectFindProps {
  nodes: KodNode[]
  tree: TreeNode[]
  getContent: (id: string) => string
  onClose: () => void
  onOpenAt: (nodeId: string, line: number) => void
  onReplaceAll: (query: string, repl: string, opts: FindOpts) => { count: number; files: number }
}

export function ProjectFind(props: ProjectFindProps): JSX.Element {
  const [q, setQ] = useState('')
  const [repl, setRepl] = useState('')
  const [regex, setRegex] = useState(false)
  const [cs, setCs] = useState(false)
  const [showRepl, setShowRepl] = useState(false)
  useDismiss('kodgfind', true, props.onClose)

  const opts: FindOpts = { regex, caseSensitive: cs }
  const files = props.nodes.filter((n) => n.kind === 'file')
  const results = useMemo(() => {
    const out: { node: KodNode; matches: Match[] }[] = []
    for (const n of files) {
      const ms = findAll(props.getContent(n.id), q, opts)
      if (ms.length) out.push({ node: n, matches: ms.slice(0, 50) })
    }
    return out
  }, [files, q, regex, cs, props])

  const total = results.reduce((a, r) => a + r.matches.length, 0)

  return (
    <div className="kd-overlay kd-gfind" data-pop="kodgfind" role="dialog" aria-label="Rechercher dans le projet">
      <div className="kd-find-row">
        <input aria-label="Rechercher dans le projet" placeholder="Rechercher dans le projet…" value={q} autoFocus onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') props.onClose() }} />
        <span className="kd-count">{q ? `${total} résultat(s)` : ''}</span>
        <button type="button" className={`kd-mini${regex ? ' active' : ''}`} aria-label="Activer la recherche regex" aria-pressed={regex} onClick={() => setRegex(!regex)}>
          .*
        </button>
        <button type="button" className={`kd-mini${cs ? ' active' : ''}`} aria-label="Respecter la casse" aria-pressed={cs} onClick={() => setCs(!cs)}>
          Aa
        </button>
        <button type="button" className="kd-mini" aria-label="Afficher le remplacement" aria-pressed={showRepl} onClick={() => setShowRepl(!showRepl)}>
          ⇄
        </button>
        <button type="button" className="kd-mini" aria-label="Fermer la recherche projet" onClick={props.onClose}>
          ✕
        </button>
      </div>
      {showRepl && (
        <div className="kd-find-row">
          <input aria-label="Remplacer par dans tout le projet" placeholder="Remplacer par…" value={repl} onChange={(e) => setRepl(e.target.value)} />
          <button
            type="button"
            className="kd-mini"
            aria-label="Tout remplacer dans le projet"
            onClick={() => {
              const r = props.onReplaceAll(q, repl, opts)
              setQ('')
              void r
            }}
          >
            Tout remplacer ({total})
          </button>
        </div>
      )}
      <ul className="kd-gfind-results">
        {results.map((r) => (
          <li key={r.node.id}>
            <strong>{pathOf(props.nodes as unknown as KodNode[], r.node.id)}</strong>
            <ul>
              {r.matches.map((m, i) => (
                <li key={i}>
                  <button
                    type="button"
                    aria-label={`Aller à ${r.node.name} ligne ${m.line + 1}`}
                    onClick={() => props.onOpenAt(r.node.id, m.line)}
                  >
                    L{m.line + 1} : {props.getContent(r.node.id).split('\n')[m.line]?.trim().slice(0, 80)}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
        {q && total === 0 && <li className="kd-muted">Aucun résultat.</li>}
      </ul>
    </div>
  )
}

export interface QuickItem {
  id: string
  label: string
  hint?: string
}

export interface QuickOpenProps {
  mode: 'files' | 'symbols' | 'commands' | 'goto'
  items: QuickItem[]
  title: string
  onPick: (id: string) => void
  onGotoLine: (line: number) => void
  onClose: () => void
}

export function QuickOpen(props: QuickOpenProps): JSX.Element {
  const [q, setQ] = useState('')
  useDismiss('kodquick', true, props.onClose)
  const ranked = useMemo(() => (props.mode === 'goto' ? props.items : fuzzyRank(q, props.items, (i) => i.label + ' ' + (i.hint ?? ''))), [q, props.items, props.mode])

  return (
    <div className="kd-overlay kd-quick" data-pop="kodquick" role="dialog" aria-label={props.title}>
      <input
        aria-label={props.title}
        placeholder={props.mode === 'goto' ? 'Numéro de ligne…' : props.title + '…'}
        value={q}
        autoFocus
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (props.mode === 'goto') {
              const n = parseInt(q, 10)
              if (!Number.isNaN(n)) props.onGotoLine(n)
            } else if (ranked.length) props.onPick(ranked[0].id)
          }
          if (e.key === 'Escape') props.onClose()
        }}
      />
      {props.mode !== 'goto' && (
        <ul className="kd-quick-list">
          {ranked.slice(0, 30).map((it) => (
            <li key={it.id}>
              <button type="button" aria-label={it.label} onClick={() => props.onPick(it.id)}>
                <span>{it.label}</span>
                {it.hint && <span className="kd-muted">{it.hint}</span>}
              </button>
            </li>
          ))}
          {q && ranked.length === 0 && <li className="kd-muted">Aucun résultat.</li>}
        </ul>
      )}
    </div>
  )
}
