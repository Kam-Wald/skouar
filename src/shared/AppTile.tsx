import { ArrowRight, ChevronLeft, ChevronRight, GripVertical } from 'lucide-react'
import type { CSSProperties, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import type { AppMeta } from '../apps/registry'

interface DndProps {
  layout?: 'tiles' | 'list'
  edit?: boolean
  dragging?: boolean
  dropBefore?: boolean
  onGripDragStart?: (id: string) => void
  onTileDragOver?: (id: string) => void
  onTileDrop?: (id: string) => void
  onDragEnd?: () => void
  onMove?: (id: string, offset: -1 | 1) => void
  canMoveBack?: boolean
  canMoveForward?: boolean
  onTileKeyDown?: (id: string, e: ReactKeyboardEvent) => void
}

export default function AppTile({ app, idx, ...dnd }: { app: AppMeta; idx: string } & DndProps): JSX.Element {
  const wip = !app.soon && !app.component
  const cls = `app-tile${dnd.layout === 'list' ? ' row' : ''}${app.soon ? ' soon' : ''}${wip ? ' wip' : ''}${dnd.dragging ? ' dragging' : ''}${dnd.dropBefore ? ' drop-before' : ''}`
  const grip = dnd.edit ? (
    <div className="app-tile-reorder">
      <span
        className="app-tile-grip"
        draggable
        title="Glisser pour réordonner"
        aria-hidden="true"
        onDragStart={(event) => {
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', app.id)
          }
          dnd.onGripDragStart?.(app.id)
        }}
        onDragEnd={() => dnd.onDragEnd?.()}
      >
        <GripVertical size={17} />
      </span>
      <button type="button" aria-label={`Avancer ${app.name} dans l’ordre`} disabled={!dnd.canMoveBack} onClick={() => dnd.onMove?.(app.id, -1)}>
        <ChevronLeft size={17} aria-hidden />
      </button>
      <button type="button" aria-label={`Reculer ${app.name} dans l’ordre`} disabled={!dnd.canMoveForward} onClick={() => dnd.onMove?.(app.id, 1)}>
        <ChevronRight size={17} aria-hidden />
      </button>
    </div>
  ) : null
  const dndHandlers = dnd.edit
    ? {
        onDragOver: (e: ReactDragEvent) => {
          e.preventDefault()
          dnd.onTileDragOver?.(app.id)
        },
        onDrop: (e: ReactDragEvent) => {
          e.preventDefault()
          e.stopPropagation()
          dnd.onTileDrop?.(app.id)
        },
        onKeyDown: (e: ReactKeyboardEvent) => dnd.onTileKeyDown?.(app.id, e)
      }
    : {}
  const inner = (
    <>
      {grip}
      {dnd.edit && <span className="app-tile-index">{idx}</span>}
      {app.logo ? (
        <img className="app-tile-logo" src={app.logo} alt="" draggable={false} />
      ) : (
        <span className="app-tile-icon" aria-hidden>
          {app.icon}
        </span>
      )}
      <span className="app-tile-name">
        {app.name}
      </span>
      <span className="app-tile-desc">{app.description}</span>
      {dnd.layout === 'list' && !dnd.edit && !app.soon && app.component && <ArrowRight className="app-tile-arrow" size={18} aria-hidden />}
      {app.soon && <span className="app-tile-badge">Bientôt</span>}
      {wip && <span className="app-tile-badge wip">En chantier</span>}
    </>
  )
  const disabled = !!app.soon || !app.component
  const tileStyle = { '--app-c': app.color } as CSSProperties
  return disabled || dnd.edit ? (
    <div className={cls} aria-disabled={disabled || undefined} data-app-id={app.id} style={tileStyle} {...dndHandlers}>
      {inner}
    </div>
  ) : (
    <Link to={`/app/${app.id}`} className={cls} data-app-id={app.id} style={tileStyle} {...dndHandlers}>
      {inner}
    </Link>
  )
}
