import { useEffect, useMemo, useRef, useState } from 'react'
import { KOD_TEMPLATES, templateGroups, type KodTemplate } from './templates'
import type { KodSnippet } from './snippets'
import type { ProjectStats } from './stats'
import { useDismiss } from '../../shared/useDismiss'
import { findAll, fuzzyRank, type FindOpts, type Match } from './search'
import { pathOf, type TreeNode } from './tree'
import type { KodNode } from './store'

export interface FindBarProps {
  content: string
  initialReplace: boolean
  initialQ?: string
  onClose: () => void
  onSelect: (m: Match) => void
  onReplaceOne: (m: Match, repl: string, q: string, opts: FindOpts) => void
  onReplaceAll: (query: string, repl: string, opts: FindOpts) => number
}

export function FindBar(props: FindBarProps): JSX.Element {
  const [q, setQ] = useState(props.initialQ ?? '')
  useEffect(() => {
    if (props.initialQ !== undefined) setQ(props.initialQ)
  }, [props.initialQ])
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
  initialQ?: string
  onClose: () => void
  onOpenAt: (nodeId: string, line: number) => void
  onReplaceAll: (query: string, repl: string, opts: FindOpts) => { count: number; files: number }
}

export function ProjectFind(props: ProjectFindProps): JSX.Element {
  const [q, setQ] = useState(props.initialQ ?? '')
  useEffect(() => {
    if (props.initialQ !== undefined) setQ(props.initialQ)
  }, [props.initialQ])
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

export interface SnippetsPanelProps {
  snippets: KodSnippet[]
  onClose: () => void
  onAdd: (lang: string, label: string, body: string) => void
  onDelete: (id: string) => void
  onInsert: (body: string) => void
  onExport: () => void
  onImportFile: (files: File[]) => void
}

export function SnippetsPanel(props: SnippetsPanelProps): JSX.Element {
  useDismiss('kodsnips', true, props.onClose)
  const [lang, setLang] = useState('typescript')
  const [label, setLabel] = useState('')
  const [body, setBody] = useState('')
  const [armed, setArmed] = useState<string | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  return (
    <div className="kd-overlay kd-quick" data-pop="kodsnips" role="dialog" aria-label="Extraits (snippets)">
      <div className="kd-find-row">
        <strong>✂️ Extraits ({props.snippets.length})</strong>
        <button type="button" className="kd-mini" aria-label="Exporter les extraits (JSON)" onClick={() => props.onExport()}>
          ⬇ JSON
        </button>
        <button type="button" className="kd-mini" aria-label="Importer des extraits (JSON)" onClick={() => importRef.current?.click()}>
          ⬆ JSON
        </button>
        <button type="button" className="kd-mini" aria-label="Fermer les extraits" onClick={props.onClose}>
          ✕
        </button>
      </div>
      <div className="kd-find-row">
        <input aria-label="Langage de l'extrait" placeholder="lang (ex. typescript, *)" value={lang} onChange={(e) => setLang(e.target.value)} style={{ maxWidth: 140 }} />
        <input aria-label="Libellé de l'extrait" placeholder="Libellé…" value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <textarea aria-label="Corps de l'extrait (tabstops $1…$0)" placeholder="Corps… $1, $2, $0" value={body} onChange={(e) => setBody(e.target.value)} rows={3} style={{ width: '100%', fontFamily: 'var(--font-mono)', background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 6, padding: 6 }} />
      <div className="kd-find-row">
        <button
          type="button"
          className="kd-mini"
          aria-label="Ajouter l'extrait"
          onClick={() => {
            if (label.trim() && body) props.onAdd(lang.trim() || '*', label.trim(), body)
            setLabel('')
            setBody('')
          }}
        >
          + Ajouter
        </button>
      </div>
      <ul className="kd-quick-list">
        {props.snippets.length === 0 && <li className="kd-muted">Aucun extrait. Tabstops : $1, $2… parcourus au Tab, $0 = position finale.</li>}
        {props.snippets.map((s) => (
          <li key={s.id}>
            <div className="kd-hist-row">
              <span>
                ✂️ {s.label} <span className="kd-muted">({s.lang})</span>
              </span>
              <span className="kd-tree-actions">
                <button type="button" className="kd-mini" aria-label={`Insérer l'extrait ${s.label}`} onClick={() => props.onInsert(s.body)}>
                  Insérer
                </button>
                <button
                  type="button"
                  className={`kd-mini${armed === s.id ? ' armed' : ''}`}
                  aria-label={`Supprimer l'extrait ${s.label}`}
                  onClick={() => {
                    if (armed !== s.id) {
                      setArmed(s.id)
                      return
                    }
                    setArmed(null)
                    props.onDelete(s.id)
                  }}
                >
                  {armed === s.id ? 'Confirmer ?' : '🗑'}
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="Choisir un fichier d'extraits JSON à importer"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) props.onImportFile(files)
        }}
      />
    </div>
  )
}

export interface TemplatesPanelProps {
  onClose: () => void
  onPick: (t: KodTemplate) => void
}

export function TemplatesPanel({ onClose, onPick }: TemplatesPanelProps): JSX.Element {
  useDismiss('kodtpl', true, onClose)
  const groups = templateGroups()
  return (
    <div className="kd-overlay kd-quick" data-pop="kodtpl" role="dialog" aria-label="Modèles de fichiers">
      <div className="kd-find-row">
        <strong>📄 Modèles ({KOD_TEMPLATES.length})</strong>
        <button type="button" className="kd-mini" aria-label="Fermer les modèles" onClick={onClose}>
          ✕
        </button>
      </div>
      <ul className="kd-quick-list">
        {groups.map((g) => (
          <li key={g}>
            <strong className="kd-muted">{g}</strong>
            <ul>
              {KOD_TEMPLATES.filter((t) => t.group === g).map((t) => (
                <li key={t.label}>
                  <button type="button" aria-label={`Modèle ${t.label}`} onClick={() => onPick(t)}>
                    {t.icon} {t.label} <span className="kd-muted">{t.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function StatsPanel({ stats, onClose }: { stats: ProjectStats; onClose: () => void }): JSX.Element {
  useDismiss('kodstats', true, onClose)
  const langs = Object.entries(stats.byLang).sort((a, b) => b[1] - a[1])
  return (
    <div className="kd-overlay kd-quick" data-pop="kodstats" role="dialog" aria-label="Statistiques du projet">
      <div className="kd-find-row">
        <strong>📊 Statistiques du projet</strong>
        <button type="button" className="kd-mini" aria-label="Fermer les statistiques" onClick={onClose}>
          ✕
        </button>
      </div>
      <ul className="kd-quick-list">
        <li>{stats.files} fichier(s), {stats.dirs} dossier(s)</li>
        <li>{stats.lines} lignes, {stats.chars} caractères</li>
        {langs.map(([lang, n]) => (
          <li key={lang}>
            {lang} : {n} fichier(s)
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ConflictDialog(props: { name: string; onKeep(): void; onTake(): void; onCompare(): void; onClose(): void }): JSX.Element {
  useDismiss('kodconflict', true, props.onClose)
  return (
    <div className="kd-overlay kd-quick kd-conflict" data-pop="kodconflict" role="alertdialog" aria-label={`Conflit disque — ${props.name}`}>
      <div className="kd-find-row">
        <strong>⚠ « {props.name} » a changé sur le disque</strong>
        <button type="button" className="kd-mini" aria-label="Fermer le conflit" onClick={props.onClose}>
          ✕
        </button>
      </div>
      <p className="kd-muted">Le fichier a été modifié sur le disque et contient aussi des modifications locales non enregistrées.</p>
      <div className="kd-conflict-actions">
        <button type="button" className="db-btn" aria-label="Garder le mien" onClick={props.onKeep}>
          Garder le mien
        </button>
        <button type="button" className="db-btn" aria-label="Prendre le disque" onClick={props.onTake}>
          Prendre le disque
        </button>
        <button type="button" className="db-btn" aria-label="Comparer avec le disque" onClick={props.onCompare}>
          Comparer
        </button>
      </div>
    </div>
  )
}
