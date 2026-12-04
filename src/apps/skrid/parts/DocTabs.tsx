import { useRef, useState } from 'react'
import { docIcon, type SkridDoc } from '../store'
import { tabsOf, type SkridTabs } from '../tabs'
import { useDismiss } from '../../../shared/useDismiss'

interface Props {
  docs: SkridDoc[]
  tabs: SkridTabs | undefined
  currentId: string | null
  dirty: Record<string, boolean>
  onOpen: (id: string) => void
  onClose: (id: string) => void
  onPin?: (id: string) => void
  onReorder: (fromId: string, toId: string) => void
  onReopen: (id: string) => void
}

export default function DocTabs({ docs, tabs, currentId, dirty, onOpen, onClose, onPin, onReorder, onReopen }: Props): JSX.Element {
  const t = tabsOf(tabs)
  const [reopenOpen, setReopenOpen] = useState(false)
  const dragRef = useRef('')
  useDismiss('sktabsreopen', reopenOpen, () => setReopenOpen(false))
  const byId = (id: string): SkridDoc | undefined => docs.find((d) => d.id === id)
  const ordered = onPin ? [...t.pinned, ...t.open.filter((id) => !t.pinned.includes(id))] : t.open

  const renderTab = (id: string): JSX.Element | null => {
    const d = byId(id)
    if (!d) return null
    const pinned = Boolean(onPin && t.pinned.includes(id))
    return (
      <div
        key={id}
        className={`skrid-tab${currentId === id ? ' active' : ''}${pinned ? ' pinned' : ''}`}
        draggable
        onDragStart={(e) => {
          dragRef.current = id
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', id)
        }}
        data-drop-target=""
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const from = dragRef.current || e.dataTransfer?.getData('text/plain') || ''
          dragRef.current = ''
          if (from && from !== id) onReorder(from, id)
        }}
      >
        <button
          type="button"
          className="skrid-tab-btn"
          aria-label={`Onglet ${d.title}`}
          aria-current={currentId === id ? 'page' : undefined}
          onClick={() => onOpen(id)}
        >
          <span aria-hidden>{docIcon(d)}</span>
          <span className="skrid-tab-title">{d.title}</span>
          {dirty[id] && <span className="skrid-tab-dot" title="modifié" aria-label="modifié" />}
        </button>
        {onPin && <button
          type="button"
          className="skrid-mini"
          aria-label={pinned ? `Retirer l'onglet ${d.title} des épinglés` : `Épingler l'onglet ${d.title}`}
          onClick={() => onPin(id)}
        >
          {pinned ? '📌' : '📍'}
        </button>}
        <button type="button" className="skrid-tab-close" aria-label={`Fermer l'onglet ${d.title}`} onClick={() => onClose(id)}>
          ✕
        </button>
      </div>
    )
  }

  return (
    <div className="skrid-tabs-bar" role="group" aria-label="Onglets de pages ouvertes">
      {ordered.map(renderTab)}
      {t.closed.length > 0 && (
        <div className="skrid-tab-reopen">
          <button
            type="button"
            className="skrid-mini"
            data-pop="sktabsreopen"
            aria-label="Réouvrir un onglet fermé"
            aria-expanded={reopenOpen}
            onClick={() => setReopenOpen((o) => !o)}
          >
            ↺ {t.closed.length}
          </button>
          {reopenOpen && (
            <div className="skrid-pop skrid-reopen-pop" data-pop="sktabsreopen" role="dialog" aria-label="Réouvrir un onglet fermé">
              {t.closed.map((id) => {
                const d = byId(id)
                if (!d) return null
                return (
                  <button key={id} type="button" className="skrid-ver-row" aria-label={`Réouvrir ${d.title}`} onClick={() => { onReopen(id); setReopenOpen(false) }}>
                    <span aria-hidden>{docIcon(d)}</span> {d.title}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
