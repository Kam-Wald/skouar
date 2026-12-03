import { useRef, useState } from 'react'
import type { CkCtx } from '../CockpitApp'
import { allTags, dueChip, filterTasks, parseTaskLines, sortTasks, WIP_LIMIT, wipExceeded, type SortMode } from '../logic'
import { notify } from '../../../shared/notify'
import { useDismiss } from '../../../shared/useDismiss'
import { uid, type CkTask } from '../store'
import TaskEditor from './TaskEditor'

const COLS: { id: CkTask['col']; label: string; icon: string }[] = [
  { id: 'todo', label: 'À faire', icon: '📥' },
  { id: 'doing', label: 'En cours', icon: '▶️' },
  { id: 'done', label: 'Terminé', icon: '✅' }
]

export default function KanbanView({ ctx }: { ctx: CkCtx }): JSX.Element {
  const [editId, setEditId] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState<Record<string, string>>({})
  const [overCol, setOverCol] = useState<CkTask['col'] | null>(null)
  const [overCard, setOverCard] = useState<string | null>(null)
  const [tag, setTag] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortMode>('order')
  const dragIdRef = useRef('')
  useDismiss('ck-import', showImport, () => setShowImport(false))

  const doing = ctx.tasks.filter((t) => t.col === 'doing').length
  const editTask = ctx.tasks.find((t) => t.id === editId)
  const tags = allTags(ctx.tasks)
  const visible = (t: CkTask): boolean => !tag || (t.tags ?? []).includes(tag)

  const addTask = async (col: CkTask['col'], title: string): Promise<void> => {
    const clean = title.trim()
    if (!clean) return
    const colTasks = ctx.tasks.filter((t) => t.col === col)
    const t: CkTask = {
      id: uid(),
      title: clean,
      col,
      estMin: 30,
      urgent: false,
      important: col === 'doing',
      color: '#64748b',
      value: 3,
      createdAt: Date.now(),
      doneAt: null,
      actualMin: 0,
      due: null,
      tags: [],
      goalId: null,
      recur: null,
      order: (Math.max(0, ...colTasks.map((x) => x.order ?? 0)) || 0) + 1024
    }
    await ctx.saveTask(t)
  }

  const doImport = async (): Promise<void> => {
    const lines = parseTaskLines(importText)
    for (const l of lines) await addTask('todo', l)
    notify(`${lines.length} tâche(s) importée(s) 📋`)
    setImportText('')
    setShowImport(false)
  }

  const dropOnCard = async (col: CkTask['col'], targetId: string, e: React.DragEvent): Promise<void> => {
    e.preventDefault()
    e.stopPropagation()
    setOverCol(null)
    setOverCard(null)
    const id = dragIdRef.current || e.dataTransfer?.getData('text/plain') || ''
    if (!id || id === targetId) return
    const colTasks = sortTasks(filterTasks(ctx.tasks.filter((t) => t.col === col), ''), sort, ctx.today)
    const idx = colTasks.findIndex((t) => t.id === targetId)
    await ctx.moveTask(id, col, idx < 0 ? colTasks.length : idx)
  }

  const dropOnCol = async (col: CkTask['col'], e: React.DragEvent): Promise<void> => {
    e.preventDefault()
    setOverCol(null)
    setOverCard(null)
    const id = dragIdRef.current || e.dataTransfer?.getData('text/plain') || ''
    if (!id) return
    const task = ctx.tasks.find((t) => t.id === id)
    if (!task) return
    if (task.col === col) {
      const colTasks = sortTasks(ctx.tasks.filter((t) => t.col === col), sort, ctx.today)
      await ctx.moveTask(id, col, colTasks.length)
    } else {
      const colTasks = sortTasks(ctx.tasks.filter((t) => t.col === col), sort, ctx.today)
      await ctx.moveTask(id, col, colTasks.length)
    }
  }

  const subCount = (taskId: string): string | null => {
    const subs = ctx.subtasks.filter((s) => s.taskId === taskId)
    return subs.length ? `☑ ${subs.filter((s) => s.done).length}/${subs.length}` : null
  }

  return (
    <div className="ck-kanban-wrap">
      {wipExceeded(doing) && (
        <div className="ck-banner warn" role="alert">
          🚧 {doing} tâches en cours (limite {WIP_LIMIT}) : termine-en une avant d’en commencer une autre.
        </div>
      )}
      <div className="ck-kanban-toolbar">
        <div className="ck-tag-filters" aria-label="Filtrer par tag">
          <button type="button" className={`ck-chip${tag === '' ? ' active' : ''}`} onClick={() => setTag('')}>
            Tous
          </button>
          {tags.map((tg) => (
            <button key={tg} type="button" className={`ck-chip${tag === tg ? ' active' : ''}`} onClick={() => setTag(tag === tg ? '' : tg)}>
              #{tg}
            </button>
          ))}
        </div>
        <div className="ck-kanban-tools">
          <input className="ck-input ck-search" aria-label="Rechercher une tâche" placeholder="🔍 Rechercher une tâche…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="ck-input ck-sort" aria-label="Trier les tâches" value={sort} onChange={(e) => setSort(e.target.value as SortMode)} title="Trier">
            <option value="order">Trier : mon ordre</option>
            <option value="created">Trier : création</option>
            <option value="due">Trier : échéance</option>
            <option value="value">Trier : valeur ★</option>
            <option value="est">Trier : estimé</option>
          </select>
        </div>
        <button type="button" className="ck-btn ghost" aria-label="Importer une liste de tâches" onClick={() => setShowImport(true)}>
          📋 Importer une liste
        </button>
      </div>
      <div className="ck-kanban">
        {COLS.map((c) => {
          const tasks = sortTasks(filterTasks(ctx.tasks.filter((t) => t.col === c.id && visible(t)), q), sort, ctx.today)
          return (
            <section
              key={c.id}
              className={`ck-col${overCol === c.id ? ' over skouar-drop-zone' : ''}`}
              aria-label={`Colonne ${c.label}`}
              data-drop-target=""
              onDragOver={(e) => {
                e.preventDefault()
                setOverCol(c.id)
                setOverCard(null)
              }}
              onDragLeave={() => setOverCol((prev) => (prev === c.id ? null : prev))}
              onDrop={(e) => void dropOnCol(c.id, e)}
            >
              <header className="ck-col-head">
                <span>
                  {c.icon} {c.label}
                </span>
                <span className="ck-col-count">{tasks.length}</span>
              </header>
              <div className="ck-col-cards">
                {tasks.map((t) => {
                  const dc = dueChip(t, ctx.today)
                  const sc = subCount(t.id)
                  return (
                    <article
                      key={t.id}
                      className={`ck-card-task${overCard === t.id ? ' over skouar-drop-zone' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        dragIdRef.current = t.id
                        if (e.dataTransfer) e.dataTransfer.setData('text/plain', t.id)
                      }}
                      data-drop-target=""
                      onDragOver={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        setOverCard(t.id)
                      }}
                      onDrop={(e) => void dropOnCard(c.id, t.id, e)}
                      onClick={() => setEditId(t.id)}
                    >
                      <span className="ck-dot" style={{ background: t.color }} />
                      <span className="ck-task-title">{t.title}</span>
                      <button
                        type="button"
                        className={`ck-mini${ctx.todayTask === t.id ? ' active' : ''}`}
                        aria-label={`Grenouille du jour : ${t.title}`}
                        title={ctx.todayTask === t.id ? 'Grenouille du jour 🐸' : 'Définir comme grenouille du jour 🐸'}
                        onClick={(e) => {
                          e.stopPropagation()
                          void ctx.setTodayTask(ctx.todayTask === t.id ? '' : t.id)
                        }}
                      >
                        🐸
                      </button>
                      <span className="ck-task-chips">
                        {t.recur && (
                          <span className="ck-chip-mini" title="Récurrente">
                            🔄
                          </span>
                        )}
                        {dc && <span className={`ck-chip-mini ck-due-${dc}`}>{dc === 'late' ? '⚠️' : dc === 'today' ? '📅' : '🗓️'}</span>}
                        {sc && <span className="ck-chip-mini">{sc}</span>}
                        {t.estMin > 0 && <span className="ck-chip-mini">⏱ {t.estMin}</span>}
                        {t.actualMin > 0 && <span className="ck-chip-mini">✓ {t.actualMin}</span>}
                        {t.value > 0 && <span className="ck-chip-mini">★ {t.value}</span>}
                        {t.urgent && <span className="ck-chip-mini">⚡</span>}
                        {t.important && <span className="ck-chip-mini">🎯</span>}
                        {(t.tags ?? []).map((tg) => (
                          <span key={tg} className="ck-chip-mini">
                            #{tg}
                          </span>
                        ))}
                      </span>
                    </article>
                  )
                })}
                {tasks.length === 0 && <p className="ck-hint">Glisse une carte ici, ou ajoute une tâche ci-dessous.</p>}
              </div>
              <div className="ck-add-row">
                <input
                  className="ck-input"
                  aria-label={`Nouvelle tâche dans ${c.label}`}
                  placeholder="+ Nouvelle tâche…"
                  value={newTitle[c.id] ?? ''}
                  onChange={(e) => setNewTitle((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      void addTask(c.id, newTitle[c.id] ?? '')
                      setNewTitle((prev) => ({ ...prev, [c.id]: '' }))
                    }
                  }}
                />
                <button
                  type="button"
                  className="ck-btn"
                  aria-label={`Ajouter dans ${c.label}`}
                  onClick={() => {
                    void addTask(c.id, newTitle[c.id] ?? '')
                    setNewTitle((prev) => ({ ...prev, [c.id]: '' }))
                  }}
                >
                  +
                </button>
              </div>
            </section>
          )
        })}
      </div>
      {editTask && <TaskEditor task={editTask} ctx={ctx} onClose={() => setEditId(null)} />}
      {showImport && (
        <div className="ck-pop-backdrop">
          <div className="ck-pop" data-pop="ck-import" role="dialog" aria-label="Importer une liste">
            <h3>📋 Importer une liste</h3>
            <p className="ck-hint">Une tâche par ligne (les « - » sont nettoyés).</p>
            <textarea className="ck-input ck-note" aria-label="Liste de tâches à importer" placeholder={'- Rappeler le plombier\nPréparer la présentation\n- Lire 20 pages'} value={importText} onChange={(e) => setImportText(e.target.value)} />
            <div className="ck-pop-actions">
              <button type="button" className="ck-btn ghost" onClick={() => setShowImport(false)}>
                Annuler
              </button>
              <button type="button" className="ck-btn primary" aria-label="Importer dans À faire" onClick={() => void doImport()}>
                Importer dans « À faire »
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
