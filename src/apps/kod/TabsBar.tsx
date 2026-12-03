import { useRef, useState } from 'react'
import { useDismiss } from '../../shared/useDismiss'
import type { KodNode } from './store'

export const NEW_EXTS = ['.ts', '.tsx', '.js', '.md', '.json', '.css', '.html', '.py', '.sh', '.txt', '']

interface Props {
  nodes: KodNode[]
  openTabs: string[]
  activeTab: string | null
  pinned: string[]
  dirty: Record<string, boolean>
  bookmarks: Record<string, number[]>
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onPin: (id: string) => void
  onMoveTab: (id: string, targetId: string | null) => void
  onCloseOthers: (id: string) => void
  onCloseRight: (id: string) => void
  onReopen: () => void
  closedCount: number
  onNewFile: (ext: string) => void
  onGoBookmark: (nodeId: string, line: number) => void
  probsCount: number
  onShowProblems: () => void
  onShowHist: () => void
  onShowGit: () => void
  onShowSnips: () => void
  onShowTemplates: () => void
  onShowStats: () => void
  canSaveAs: boolean
  onSaveAs: () => void
  onSplit: (id: string, dir: 'v' | 'h') => void
}

export default function TabsBar(props: Props): JSX.Element {
  const { nodes, openTabs, activeTab, pinned, dirty } = props
  const [ctxId, setCtxId] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [bmOpen, setBmOpen] = useState(false)
  const dragTab = useRef<string | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  useDismiss('kodtabctx', ctxId !== null, () => setCtxId(null))
  useDismiss('kodnew', newOpen, () => setNewOpen(false))
  useDismiss('kodbm', bmOpen, () => setBmOpen(false))

  const nameOf = (id: string): string => nodes.find((n) => n.id === id)?.name ?? id
  const bmEntries = Object.entries(props.bookmarks).flatMap(([nodeId, lines]) =>
    nodes.some((n) => n.id === nodeId && !n.deleted) ? lines.map((l) => ({ nodeId, line: l, name: nameOf(nodeId) })) : []
  )

  return (
    <div className="kd-tabs" ref={barRef} role="tablist" aria-label="Onglets ouverts">
      {openTabs.map((id) => (
        <div
          key={id}
          className={`kd-tab${id === activeTab ? ' active' : ''}${pinned.includes(id) ? ' pinned' : ''}`}
          role="tab"
          aria-selected={id === activeTab}
          draggable
          onDragStart={(e) => {
            dragTab.current = id
            e.dataTransfer?.setData?.('text/plain', id)
          }}
          data-drop-target=""
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (dragTab.current && dragTab.current !== id) props.onMoveTab(dragTab.current, id)
            dragTab.current = null
          }}
          onDragEnd={(e) => {
            dragTab.current = null
            const r = barRef.current?.getBoundingClientRect()
            if (!r) return
            if (e.clientX > r.right - 28) props.onSplit(id, 'v')
            else if (e.clientY > r.bottom - 12) props.onSplit(id, 'h')
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            props.onActivate(id)
            setCtxId(id)
          }}
          onClick={() => props.onActivate(id)}
          title={nameOf(id)}
        >
          {pinned.includes(id) && <span className="kd-pin">📌</span>}
          <span className="kd-tab-name">{nameOf(id)}</span>
          {dirty[id] && <span className="kd-tab-dot" aria-label="modifié">●</span>}
          <button
            type="button"
            className="kd-tab-x"
            aria-label={`Fermer l'onglet ${nameOf(id)}`}
            onClick={(e) => {
              e.stopPropagation()
              props.onClose(id)
            }}
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="kd-mini" aria-label="Nouveau fichier — choisir une extension" onClick={() => setNewOpen(!newOpen)}>
        +
      </button>
      <button
        type="button"
        className={`kd-mini${bmOpen ? ' active' : ''}`}
        aria-label={`Signets du projet (${bmEntries.length})`}
        aria-pressed={bmOpen}
        onClick={() => setBmOpen(!bmOpen)}
      >
        🔖{bmEntries.length ? ` ${bmEntries.length}` : ''}
      </button>
      {props.closedCount > 0 && (
        <button type="button" className="kd-mini" aria-label="Rouvrir l'onglet fermé (Ctrl+Shift+T)" onClick={() => props.onReopen()}>
          ↺
        </button>
      )}
      <button
        type="button"
        className={`kd-mini${props.probsCount ? ' kd-warn' : ''}`}
        aria-label={`Problèmes (${props.probsCount})`}
        aria-pressed={false}
        onClick={() => props.onShowProblems()}
      >
        ⚠{props.probsCount || ''}
      </button>
      <button type="button" className="kd-mini" aria-label="Historique des versions du fichier actif" onClick={() => props.onShowHist()}>
        🕘
      </button>
      <button type="button" className="kd-mini" aria-label="Git local (commits et branches)" onClick={() => props.onShowGit()}>
       ⑂
      </button>
      {props.canSaveAs && (
        <button type="button" className="kd-mini" aria-label="Enregistrer sous…" title="Enregistrer sous… sur le disque (File System Access)" onClick={() => props.onSaveAs()}>
          💾
        </button>
      )}
      <button type="button" className="kd-mini" aria-label="Statistiques du projet" onClick={() => props.onShowStats()}>
        📊
      </button>
      <button type="button" className="kd-mini" aria-label="Extraits (snippets)" onClick={() => props.onShowSnips()}>
        ✂️
      </button>
      {ctxId && (
        <div className="kd-pop" data-pop="kodtabctx" role="menu">
          <button
            type="button"
            role="menuitem"
            aria-label={pinned.includes(ctxId) ? `Désépingler ${nameOf(ctxId)}` : `Épingler ${nameOf(ctxId)}`}
            onClick={() => {
              props.onPin(ctxId)
              setCtxId(null)
            }}
          >
            {pinned.includes(ctxId) ? 'Désépingler 📌' : 'Épingler 📌'}
          </button>
          <button type="button" role="menuitem" aria-label={`Fermer les autres onglets que ${nameOf(ctxId)}`} onClick={() => { props.onCloseOthers(ctxId); setCtxId(null) }}>
            Fermer les autres
          </button>
          <button type="button" role="menuitem" aria-label={`Fermer les onglets à droite de ${nameOf(ctxId)}`} onClick={() => { props.onCloseRight(ctxId); setCtxId(null) }}>
            Fermer à droite
          </button>
        </div>
      )}
      {newOpen && (
        <div className="kd-pop" data-pop="kodnew" role="menu" aria-label="Choisir une extension">
          {NEW_EXTS.map((ext) => (
            <button key={ext || 'none'} type="button" role="menuitem" aria-label={`Nouveau fichier ${ext || 'sans extension'}`} onClick={() => { props.onNewFile(ext); setNewOpen(false) }}>
              nouveau{ext || ''}
            </button>
          ))}
          <button type="button" role="menuitem" aria-label="Nouveau fichier depuis un modèle" onClick={() => { setNewOpen(false); props.onShowTemplates() }}>
            … depuis un modèle
          </button>
        </div>
      )}
      {bmOpen && (
        <div className="kd-pop kd-bm" data-pop="kodbm" role="menu" aria-label="Signets du projet">
          {bmEntries.length === 0 && <p className="kd-muted">Aucun signet. Clic sur une ligne de la gouttière (non repliable) pour en poser un. F2 / Maj+F2 : suivant / précédent.</p>}
          {bmEntries.map((b) => (
            <button key={`${b.nodeId}:${b.line}`} type="button" role="menuitem" aria-label={`Aller au signet ${b.name} ligne ${b.line + 1}`} onClick={() => { props.onGoBookmark(b.nodeId, b.line); setBmOpen(false) }}>
              🔖 {b.name} — ligne {b.line + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
