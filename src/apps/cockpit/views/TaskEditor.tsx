import { useState } from 'react'
import type { CkCtx } from '../CockpitApp'
import { useDismiss } from '../../../shared/useDismiss'
import { notify } from '../../../shared/notify'
import { parseDueInput, RECUR_LABELS, weekStartOf } from '../logic'
import type { CkTask } from '../store'

export const CK_COLORS = ['#64748b', '#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7']

export default function TaskEditor({ task, ctx, onClose }: { task: CkTask; ctx: CkCtx; onClose: () => void }): JSX.Element {
  const [title, setTitle] = useState(task.title)
  const [estMin, setEstMin] = useState(task.estMin)
  const [color, setColor] = useState(task.color)
  const [value, setValue] = useState(task.value)
  const [urgent, setUrgent] = useState(task.urgent)
  const [important, setImportant] = useState(task.important)
  const [dueText, setDueText] = useState(task.due ?? '')
  const [tags, setTags] = useState((task.tags ?? []).join(', '))
  const [goalId, setGoalId] = useState(task.goalId ?? '')
  const [recur, setRecur] = useState(task.recur ?? '')
  const [newSub, setNewSub] = useState('')
  useDismiss('ck-task', true, onClose)

  const subs = ctx.subtasks.filter((s) => s.taskId === task.id)
  const weekGoals = ctx.goals.filter((g) => g.weekStart === weekStartOf())
  const dueParsed = dueText.trim() ? parseDueInput(dueText, ctx.today) : null
  const dueInvalid = dueText.trim() !== '' && dueParsed === null

  const current = (due: string | null): CkTask => ({
    ...task,
    title: title.trim() || task.title,
    estMin,
    color,
    value,
    urgent,
    important,
    due,
    tags: tags
      .split(',')
      .map((x) => x.trim().replace(/^#/, ''))
      .filter(Boolean),
    goalId: goalId || null,
    recur: recur || null
  })

  const save = async (): Promise<void> => {
    if (dueInvalid) {
      notify('Échéance non reconnue (ex. demain, dans 3 jours, vendredi, 25/12/2026) — ancienne date conservée')
      await ctx.saveTask(current(task.due ?? null))
    } else {
      await ctx.saveTask(current(dueParsed))
    }
    notify('Tâche enregistrée')
    onClose()
  }

  const move = async (col: CkTask['col']): Promise<void> => {
    await ctx.saveTask({ ...current(dueInvalid ? task.due ?? null : dueParsed), col, doneAt: col === 'done' ? Date.now() : null })
    notify(col === 'done' ? 'Tâche terminée 🎉' : 'Tâche déplacée')
    onClose()
  }

  return (
    <div className="ck-pop-backdrop">
      <div className="ck-pop ck-task-pop" data-pop="ck-task" role="dialog" aria-label="Édition de la tâche">
        <h3>✏️ Tâche</h3>
        <input className="ck-input" aria-label="Titre de la tâche" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre" />
        <div className="ck-edit-grid">
          <label>
            Estimé (min)
            <input aria-label="Estimation en minutes" type="number" min={0} max={999} value={estMin} onChange={(e) => setEstMin(Number(e.target.value))} />
          </label>
          <label>
            Valeur (★)
            <select aria-label="Valeur en étoiles" value={value} onChange={(e) => setValue(Number(e.target.value))}>
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} {n >= 4 ? '★' : n >= 2 ? '☆' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Échéance
            <input aria-label="Échéance en date naturelle" className="ck-input" value={dueText} onChange={(e) => setDueText(e.target.value)} placeholder="demain, dans 3 jours, vendredi, 25/12/2026…" />
          </label>
          <label>
            Récurrence
            <select aria-label="Récurrence" value={recur} onChange={(e) => setRecur(e.target.value)}>
              <option value="">Aucune</option>
              {Object.entries(RECUR_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  🔄 {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {dueText.trim() !== '' && (
          <p className={`ck-due-hint${dueInvalid ? ' err' : ''}`}>
            {dueInvalid ? 'Format non reconnu — ex. « demain », « dans 3 jours », « vendredi », « 25/12/2026 »' : `→ ${dueParsed}`}
          </p>
        )}
        <label className="ck-field">
          Tags (séparés par des virgules)
          <input className="ck-input" aria-label="Tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="#pro, #urgent…" />
        </label>
        <label className="ck-field">
          Objectif de la semaine
          <select className="ck-input" aria-label="Objectif de la semaine" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">Aucun</option>
            {weekGoals.map((g) => (
              <option key={g.id} value={g.id}>
                🎯 {g.label}
              </option>
            ))}
          </select>
        </label>
        <div className="ck-colors" aria-label="Couleur de la carte">
          {CK_COLORS.map((c) => (
            <button key={c} type="button" className={`ck-color-dot${color === c ? ' active' : ''}`} style={{ background: c }} aria-label={`Couleur ${c}`} onClick={() => setColor(c)} title={c} />
          ))}
        </div>
        <label className="ck-check-row">
          <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
          <span>⚡ Urgent</span>
        </label>
        <label className="ck-check-row">
          <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} />
          <span>🎯 Important</span>
        </label>

        <div className="ck-subtasks">
          <p className="ck-col-sub">
            Sous-tâches ({subs.filter((s) => s.done).length}/{subs.length})
          </p>
          <ul className="ck-checks">
            {subs.map((s) => (
              <li key={s.id} className="ck-check-row">
                <label>
                  <input type="checkbox" checked={s.done} onChange={(e) => void ctx.toggleSubtask(s, e.target.checked)} aria-label={`Sous-tâche ${s.label}`} />
                  <span className={s.done ? 'ck-done' : ''}>{s.label}</span>
                </label>
                <button type="button" className="ck-mini" aria-label={`Supprimer la sous-tâche ${s.label}`} onClick={() => void ctx.removeSubtask(s.id)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <div className="ck-add-row">
            <input
              className="ck-input"
              aria-label="Nouvelle sous-tâche"
              placeholder="+ Sous-tâche…"
              value={newSub}
              onChange={(e) => setNewSub(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newSub.trim()) {
                  void ctx.addSubtask(task.id, newSub.trim())
                  setNewSub('')
                }
              }}
            />
            <button
              type="button"
              className="ck-btn"
              aria-label="Ajouter la sous-tâche"
              onClick={() => {
                if (newSub.trim()) {
                  void ctx.addSubtask(task.id, newSub.trim())
                  setNewSub('')
                }
              }}
            >
              +
            </button>
          </div>
        </div>

        {task.actualMin > 0 && <p className="ck-hint">Temps réel passé : {task.actualMin} min</p>}
        <div className="ck-pop-actions">
          <button type="button" className="ck-btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="ck-btn danger"
            aria-label="Supprimer la tâche"
            onClick={async () => {
              await ctx.deleteTask(task.id)
              onClose()
            }}
          >
            🗑 Supprimer
          </button>
          <button type="button" className="ck-btn primary" aria-label="Enregistrer la tâche" onClick={() => void save()}>
            Enregistrer
          </button>
        </div>
        <div className="ck-pop-actions">
          {task.col !== 'todo' && (
            <button type="button" className="ck-btn ghost" onClick={() => void move('todo')}>
              → À faire
            </button>
          )}
          {task.col !== 'doing' && (
            <button type="button" className="ck-btn ghost" onClick={() => void move('doing')}>
              → En cours
            </button>
          )}
          {task.col !== 'done' && (
            <button type="button" className="ck-btn ghost" onClick={() => void move('done')}>
              → Terminé ✅
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
