import { useState } from 'react'
import { useDismiss } from '../../shared/useDismiss'
import { diffLines, DIFF_DISPLAY_CAP } from './diff'
import { fmtDate, type RestoreChange } from './history'
import type { KodBranch, KodCommit, KodVersion } from './store'

export function DiffView({ title, a, b, onClose }: { title: string; a: string; b: string; onClose: () => void }): JSX.Element {
  useDismiss('koddiff', true, onClose)
  const all = diffLines(a, b)
  const rows = all.slice(0, DIFF_DISPLAY_CAP)
  return (
    <div className="kd-overlay kd-quick kd-diff" data-pop="koddiff" role="dialog" aria-label={`Diff — ${title}`}>
      <div className="kd-find-row">
        <strong>{title}</strong>
        {all.length > DIFF_DISPLAY_CAP && <span className="kd-muted">affichage plafonné à {DIFF_DISPLAY_CAP} lignes</span>}
        <button type="button" className="kd-mini" aria-label="Fermer le diff" onClick={onClose}>
          ✕
        </button>
      </div>
      <ul className="kd-quick-list kd-diff-rows">
        {rows.map((r, i) => (
          <li key={i} className={`kd-diff-${r.type}`}>
            <span className="kd-diff-ln">{r.type === 'add' ? r.b : r.a}</span>
            <span>{r.type === 'del' ? '− ' : r.type === 'add' ? '+ ' : '  '}{r.text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface HistoryPanelProps {
  versions: KodVersion[]
  onClose: () => void
  onRestore: (v: KodVersion) => void
  onCompare: (v: KodVersion) => void
}

export function HistoryPanel({ versions, onClose, onRestore, onCompare }: HistoryPanelProps): JSX.Element {
  useDismiss('kodhist', true, onClose)
  const [armed, setArmed] = useState<string | null>(null)
  return (
    <div className="kd-overlay kd-quick" data-pop="kodhist" role="dialog" aria-label="Historique des versions">
      <div className="kd-find-row">
        <strong>🕘 Historique ({versions.length}/50)</strong>
        <button type="button" className="kd-mini" aria-label="Fermer l'historique" onClick={onClose}>
          ✕
        </button>
      </div>
      <ul className="kd-quick-list">
        {versions.length === 0 && <li className="kd-muted">Aucune version (Ctrl+S avec contenu modifié en crée une).</li>}
        {versions.map((v) => (
          <li key={v.id}>
            <div className="kd-hist-row">
              <span>
                {fmtDate(v.createdAt)}
                {v.label ? ` — ${v.label}` : ''} ({v.content.length} car.)
              </span>
              <span className="kd-tree-actions">
                <button type="button" className="kd-mini" aria-label={`Comparer la version du ${fmtDate(v.createdAt)} avec l'actuel`} onClick={() => onCompare(v)}>
                  Diff
                </button>
                <button
                  type="button"
                  className={`kd-mini${armed === v.id ? ' armed' : ''}`}
                  aria-label={`Restaurer la version du ${fmtDate(v.createdAt)}`}
                  onClick={() => {
                    if (armed !== v.id) {
                      setArmed(v.id)
                      return
                    }
                    setArmed(null)
                    onRestore(v)
                  }}
                >
                  {armed === v.id ? 'Confirmer la restauration ?' : 'Restaurer'}
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface GitPanelProps {
  branch: string
  branches: KodBranch[]
  commits: KodCommit[]
  activeName: string | null
  onClose: () => void
  onCommitProject: (msg: string) => void
  onCommitFile: (msg: string) => void
  onNewBranch: (name: string) => void
  onSwitchBranch: (name: string) => void
  onDeleteBranch: (id: string) => void
  onRestoreCommit: (c: KodCommit) => void
}

export function GitPanel(props: GitPanelProps): JSX.Element {
  useDismiss('kodgit', true, props.onClose)
  const [msg, setMsg] = useState('')
  const [newBr, setNewBr] = useState('')
  const [armedBr, setArmedBr] = useState<string | null>(null)
  return (
    <div className="kd-overlay kd-quick" data-pop="kodgit" role="dialog" aria-label="Git local">
      <div className="kd-find-row">
        <strong>⑂ Git local — branche</strong>
        <select aria-label="Branche courante" value={props.branch} onChange={(e) => props.onSwitchBranch(e.target.value)}>
          {props.branches.map((b) => (
            <option key={b.id} value={b.name}>
              {b.name}
            </option>
          ))}
        </select>
        <button type="button" className="kd-mini" aria-label="Fermer le panneau git" onClick={props.onClose}>
          ✕
        </button>
      </div>
      <div className="kd-find-row">
        <input aria-label="Message du commit" placeholder="Message du commit…" value={msg} onChange={(e) => setMsg(e.target.value)} />
        <button type="button" className="kd-mini" aria-label="Commit de tout le projet" onClick={() => { props.onCommitProject(msg); setMsg('') }}>
          Commit projet
        </button>
        <button type="button" className="kd-mini" aria-label={`Commit du fichier actif${props.activeName ? ` (${props.activeName})` : ''}`} disabled={!props.activeName} onClick={() => { props.onCommitFile(msg); setMsg('') }}>
          Commit fichier
        </button>
      </div>
      <div className="kd-find-row">
        <input aria-label="Nom de la nouvelle branche" placeholder="Nouvelle branche…" value={newBr} onChange={(e) => setNewBr(e.target.value)} />
        <button
          type="button"
          className="kd-mini"
          aria-label="Créer la branche"
          onClick={() => {
            if (newBr.trim()) props.onNewBranch(newBr.trim())
            setNewBr('')
          }}
        >
          + Branche
        </button>
        {props.branches.filter((b) => b.name !== props.branch).map((b) => (
          <button
            key={b.id}
            type="button"
            className={`kd-mini${armedBr === b.id ? ' armed' : ''}`}
            aria-label={`Supprimer la branche ${b.name}`}
            onClick={() => {
              if (armedBr !== b.id) {
                setArmedBr(b.id)
                return
              }
              setArmedBr(null)
              props.onDeleteBranch(b.id)
            }}
          >
            {armedBr === b.id ? `Confirmer la suppression de ${b.name} ?` : `🗑 ${b.name}`}
          </button>
        ))}
      </div>
      <ul className="kd-quick-list">
        {props.commits.length === 0 && <li className="kd-muted">Aucun commit sur « {props.branch} ».</li>}
        {props.commits.map((c) => (
          <li key={c.id}>
            <div className="kd-hist-row">
              <span>
                🌿 {c.message} — {fmtDate(c.createdAt)} ({Object.keys(c.files).length} fichier(s))
              </span>
              <button type="button" className="kd-mini" aria-label={`Restaurer le commit « ${c.message} »`} onClick={() => props.onRestoreCommit(c)}>
                Restaurer
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface RestoreConfirmProps {
  commit: KodCommit
  plan: RestoreChange[]
  onConfirm: () => void
  onClose: () => void
}

export function RestoreConfirm({ commit, plan, onConfirm, onClose }: RestoreConfirmProps): JSX.Element {
  useDismiss('kodrestore', true, onClose)
  const [armed, setArmed] = useState(false)
  const mod = plan.filter((p) => p.kind === 'modifié').length
  const add = plan.filter((p) => p.kind === 'ajouté').length
  const del = plan.filter((p) => p.kind === 'supprimé').length
  const lost = plan.filter((p) => p.lost).length
  return (
    <div className="kd-overlay kd-quick" data-pop="kodrestore" role="dialog" aria-label="Confirmer la restauration du commit">
      <div className="kd-find-row">
        <strong>Restaurer « {commit.message} » ?</strong>
        <button type="button" className="kd-mini" aria-label="Annuler la restauration" onClick={onClose}>
          ✕
        </button>
      </div>
      <p className="kd-muted">
        {plan.length} fichier(s) impacté(s) : {mod} modifié(s), {add} ajouté(s), {del} supprimé(s)
        {lost > 0 ? ` — dont ${lost} avec perte de contenu (snapshot de garde-fou créé avant)` : ''}.
      </p>
      <button
        type="button"
        className={`unvez-btn${armed ? ' danger armed' : ''}`}
        aria-label="Confirmer la restauration du commit"
        onClick={() => {
          if (!armed) {
            setArmed(true)
            return
          }
          onConfirm()
        }}
      >
        {armed ? 'Confirmer : écraser avec le commit ?' : 'Restaurer ce commit'}
      </button>
    </div>
  )
}
