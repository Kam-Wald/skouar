import { useRef, useState } from 'react'
import { useDismiss } from '../../shared/useDismiss'
import { fileGlyph } from './lib'
import { pathOf, type TreeNode } from './tree'
import type { KodNode, KodProject } from './store'

interface Props {
  projects: KodProject[]
  projectId: string | null
  tree: TreeNode[]
  expanded: string[]
  trash: KodNode[]
  allNodes: KodNode[]
  onSelectProject: (id: string) => void
  onAddProject: (name: string) => string | null
  onRenameProject: (id: string, name: string) => string | null
  onDeleteProject: (id: string) => void
  onToggleExpand: (id: string) => void
  onCreateNode: (parentId: string | null, kind: 'file' | 'dir', name: string) => string | null
  onRenameNode: (id: string, name: string) => string | null
  onTrashNode: (id: string) => void
  onRestoreNode: (id: string) => void
  onPurgeTrash: () => void
  onMoveNode: (id: string, targetDirId: string | null) => void
  onOpenFile: (id: string) => void
  onImportFiles: (files: File[]) => void
  gitDirty: Set<string>
  onExportZip: () => void
  onImportZip: (files: File[]) => void
  onCompareFiles: (a: string, b: string) => void
}

export default function Sidebar(props: Props): JSX.Element {
  const { projects, projectId, tree, expanded, trash, allNodes, gitDirty } = props
  const [newProject, setNewProject] = useState('')
  const [projectErr, setProjectErr] = useState('')
  const [renamingProject, setRenamingProject] = useState<string | null>(null)
  const [renameProjectName, setRenameProjectName] = useState('')
  const [armedProject, setArmedProject] = useState<string | null>(null)
  const [creating, setCreating] = useState<{ parentId: string | null; kind: 'file' | 'dir' } | null>(null)
  const [createName, setCreateName] = useState('')
  const [createErr, setCreateErr] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameName, setRenameName] = useState('')
  const [renameErr, setRenameErr] = useState('')
  const [showTrash, setShowTrash] = useState(false)
  const [armedPurge, setArmedPurge] = useState(false)
  const dragId = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const [ctxFile, setCtxFile] = useState<string | null>(null)
  useDismiss('kodcmp', ctxFile !== null, () => setCtxFile(null))

  const active = projects.find((p) => p.id === projectId) ?? null

  const submitCreate = (): void => {
    if (!creating) return
    const err = props.onCreateNode(creating.parentId, creating.kind, createName)
    if (err) {
      setCreateErr(err)
      return
    }
    setCreating(null)
    setCreateName('')
    setCreateErr('')
  }

  const submitRename = (): void => {
    if (!renamingId) return
    const err = props.onRenameNode(renamingId, renameName)
    if (err) {
      setRenameErr(err)
      return
    }
    setRenamingId(null)
    setRenameName('')
    setRenameErr('')
  }

  const CreateRow = ({ parentId, kind }: { parentId: string | null; kind: 'file' | 'dir' }): JSX.Element => (
    <div className="kd-tree-input-row">
      <input aria-label="Nom du nouvel élément" value={createName} onChange={(e) => setCreateName(e.target.value)} autoFocus />
      <button type="button" className="db-btn primary" aria-label="Créer" onClick={submitCreate}>
        Créer
      </button>
      <button type="button" className="unvez-btn" aria-label="Annuler la création" onClick={() => setCreating(null)}>
        ✕
      </button>
      {createErr && <span className="kd-err">{createErr}</span>}
    </div>
  )

  const TreeItem = ({ node, depth }: { node: TreeNode; depth: number }): JSX.Element => {
    const isOpen = expanded.includes(node.id)
    return (
      <div className="kd-tree-item">
        <div
          className={`kd-tree-row${node.kind === 'dir' ? ' dir' : ''}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          draggable
          onDragStart={(e) => {
            dragId.current = node.id
            e.dataTransfer?.setData?.('text/plain', node.id)
          }}
          data-drop-target=""
          onDragOver={(e) => {
            if (node.kind === 'dir') e.preventDefault()
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (dragId.current) props.onMoveNode(dragId.current, node.kind === 'dir' ? node.id : node.parentId)
            dragId.current = null
          }}
        >
          {node.kind === 'dir' ? (
            <button
              type="button"
              className="kd-tree-btn"
              aria-label={`Dossier ${node.name}`}
              aria-expanded={isOpen}
              onClick={() => props.onToggleExpand(node.id)}
            >
              {isOpen ? '▾' : '▸'} 📁 {node.name}
            </button>
          ) : (
            <button
              type="button"
              className="kd-tree-btn"
              aria-label={`Fichier ${node.name}`}
              onClick={() => props.onOpenFile(node.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                setCtxFile(node.id)
              }}
            >
              {fileGlyph(node.name)} {node.name}
              {gitDirty.has(node.id) && <span className="kd-git-dot" aria-label="modifié depuis le dernier commit">●</span>}
            </button>
          )}
          <span className="kd-tree-actions">
            {node.kind === 'dir' && (
              <>
                <button type="button" className="kd-mini" aria-label={`Nouveau fichier dans ${node.name}`} onClick={() => setCreating({ parentId: node.id, kind: 'file' })}>
                  +f
                </button>
                <button type="button" className="kd-mini" aria-label={`Nouveau dossier dans ${node.name}`} onClick={() => setCreating({ parentId: node.id, kind: 'dir' })}>
                  +d
                </button>
              </>
            )}
            <button
              type="button"
              className="kd-mini"
              aria-label={`Renommer ${node.name}`}
              onClick={() => {
                setRenamingId(node.id)
                setRenameName(node.name)
                setRenameErr('')
              }}
            >
              ✎
            </button>
            <button type="button" className="kd-mini" aria-label={`Supprimer ${node.name}`} onClick={() => props.onTrashNode(node.id)}>
              🗑
            </button>
          </span>
        </div>
        {renamingId === node.id && (
          <div className="kd-tree-input-row" style={{ paddingLeft: 8 + depth * 14 }}>
            <input aria-label="Nouveau nom" value={renameName} onChange={(e) => setRenameName(e.target.value)} autoFocus />
            <button type="button" className="db-btn primary" aria-label="Valider le renommage" onClick={submitRename}>
              OK
            </button>
            <button type="button" className="unvez-btn" aria-label="Annuler le renommage" onClick={() => setRenamingId(null)}>
              ✕
            </button>
            {renameErr && <span className="kd-err">{renameErr}</span>}
          </div>
        )}
        {node.kind === 'dir' && isOpen && (
          <div>
            {creating?.parentId === node.id && <div style={{ paddingLeft: 8 + (depth + 1) * 14 }}><CreateRow parentId={node.id} kind={creating.kind} /></div>}
            {node.children.map((c) => (
              <TreeItem key={c.id} node={c} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <p className="kd-side-label">Projets</p>
      <select aria-label="Projet actif" value={projectId ?? ''} onChange={(e) => props.onSelectProject(e.target.value)}>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <div className="kd-project-actions">
        {renamingProject ? (
          <div className="kd-tree-input-row">
            <input aria-label="Nom du projet" value={renameProjectName} onChange={(e) => setRenameProjectName(e.target.value)} autoFocus />
            <button
              type="button"
              className="db-btn primary"
              aria-label="Valider le nom du projet"
              onClick={() => {
                const err = props.onRenameProject(renamingProject, renameProjectName)
                if (!err) {
                  setRenamingProject(null)
                  setRenameProjectName('')
                  setProjectErr('')
                } else setProjectErr(err)
              }}
            >
              OK
            </button>
          </div>
        ) : (
          <div className="kd-tree-input-row">
            <input aria-label="Nom du nouveau projet" placeholder="Nouveau projet…" value={newProject} onChange={(e) => setNewProject(e.target.value)} />
            <button
              type="button"
              className="db-btn primary"
              aria-label="Créer le projet"
              onClick={() => {
                const err = props.onAddProject(newProject)
                if (!err) {
                  setNewProject('')
                  setProjectErr('')
                } else setProjectErr(err)
              }}
            >
              + Créer
            </button>
          </div>
        )}
        {projectErr && <span className="kd-err">{projectErr}</span>}
        {active && (
          <div className="kd-tree-input-row">
            <button type="button" className="kd-mini" aria-label={`Renommer le projet ${active.name}`} onClick={() => { setRenamingProject(active.id); setRenameProjectName(active.name) }}>
              ✎ Renommer
            </button>
            <button
              type="button"
              className={`kd-mini${armedProject === active.id ? ' armed' : ''}`}
              aria-label={`Supprimer le projet ${active.name}`}
              onClick={() => {
                if (armedProject !== active.id) {
                  setArmedProject(active.id)
                  return
                }
                setArmedProject(null)
                props.onDeleteProject(active.id)
              }}
            >
              {armedProject === active.id ? 'Confirmer la suppression ?' : '🗑 Supprimer'}
            </button>
          </div>
        )}
      </div>
      <div className="kd-tree-head">
        <p className="kd-side-label">Fichiers</p>
        <span className="kd-tree-actions">
          <button type="button" className="kd-mini" aria-label="Nouveau fichier" onClick={() => setCreating({ parentId: null, kind: 'file' })}>
            +f
          </button>
          <button type="button" className="kd-mini" aria-label="Nouveau dossier" onClick={() => setCreating({ parentId: null, kind: 'dir' })}>
            +d
          </button>
          <button type="button" className="kd-mini" aria-label="Importer des fichiers" title="Importer des fichiers (ou glissez-les dans la fenêtre)" onClick={() => fileInputRef.current?.click()}>
            📥
          </button>
          <button type="button" className={`kd-mini${showTrash ? ' active' : ''}`} aria-label="Corbeille" aria-pressed={showTrash} onClick={() => setShowTrash(!showTrash)}>
            🗑 {trash.length > 0 ? `(${trash.length})` : ''}
          </button>
          <button type="button" className="kd-mini" aria-label="Exporter le projet (.zip)" title="Exporter le projet en ZIP (corbeille exclue)" onClick={() => props.onExportZip()}>
            📦
          </button>
          <button type="button" className="kd-mini" aria-label="Importer un projet (.zip)" title="Importer un ZIP : crée un nouveau projet (jamais d'écrasement)" onClick={() => zipInputRef.current?.click()}>
            📥
          </button>
        </span>
      </div>
      {ctxFile && (
        <div className="kd-pop" data-pop="kodcmp" role="menu" aria-label={`Comparer ${allNodes.find((n) => n.id === ctxFile)?.name ?? ''} avec…`}>
          {allNodes
            .filter((n) => n.kind === 'file' && !n.deleted && n.id !== ctxFile)
            .map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitem"
                aria-label={`Comparer ${allNodes.find((n) => n.id === ctxFile)?.name ?? ''} avec ${o.name}`}
                onClick={() => {
                  props.onCompareFiles(ctxFile, o.id)
                  setCtxFile(null)
                }}
              >
                ↔ {o.name}
              </button>
            ))}
        </div>
      )}
      {showTrash ? (
        <div className="kd-trash">
          <ul>
            {trash.map((n) => (
              <li key={n.id}>
                {pathOf(allNodes, n.id)} <button type="button" className="kd-mini" aria-label={`Restaurer ${pathOf(allNodes, n.id)}`} onClick={() => props.onRestoreNode(n.id)}>Restaurer</button>
              </li>
            ))}
            {trash.length === 0 && <li className="kd-muted">Corbeille vide.</li>}
          </ul>
          {trash.length > 0 && (
            <button
              type="button"
              className={`unvez-btn${armedPurge ? ' danger armed' : ''}`}
              aria-label="Vider la corbeille"
              onClick={() => {
                if (!armedPurge) {
                  setArmedPurge(true)
                  return
                }
                setArmedPurge(false)
                props.onPurgeTrash()
              }}
            >
              {armedPurge ? 'Confirmer : suppression définitive ?' : 'Vider la corbeille'}
            </button>
          )}
        </div>
      ) : (
        <div
          className="kd-tree"
          data-drop-target=""
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (dragId.current) props.onMoveNode(dragId.current, null)
            dragId.current = null
          }}
        >
          {creating?.parentId === null && <CreateRow parentId={null} kind={creating.kind} />}
          {tree.map((n) => (
            <TreeItem key={n.id} node={n} depth={0} />
          ))}
          {tree.length === 0 && creating === null && <p className="kd-muted kd-tree-empty">Aucun fichier. Glissez des fichiers dans la fenêtre ou cliquez 📥.</p>}
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        aria-label="Choisir des fichiers à importer"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) props.onImportFiles(files)
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        hidden
        aria-label="Choisir un projet ZIP à importer"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) props.onImportZip(files)
        }}
      />
    </>
  )
}
