import { diskBaseName, diskDirKey, type DiskEntry } from './disk'
import { fileGlyph } from './lib'

interface Props {
  dirName: string | null
  tree: DiskEntry[]
  expanded: string[]
  extChanged: string[]
  onOpenDir(): void
  onOpenFiles(): void
  onRescan(): void
  onToggleDir(key: string): void
  onOpenFile(key: string): void
  onReloadExternal(): void
}

const Row = (props: { e: DiskEntry; depth: number; expanded: string[]; onToggleDir(key: string): void; onOpenFile(key: string): void }): JSX.Element => {
  const { e, depth, expanded, onToggleDir, onOpenFile } = props
  const pad = 8 + depth * 14
  if (e.kind === 'dir') {
    const open = expanded.includes(diskDirKey(e.path))
    return (
      <div className="kd-tree-item">
        <div className="kd-tree-row dir" style={{ paddingLeft: pad }}>
          <button type="button" className="kd-tree-btn" aria-label={`Dossier disque ${e.path}`} aria-expanded={open} onClick={() => onToggleDir(diskDirKey(e.path))}>
            {open ? '▾' : '▸'} 📁 {e.name}
          </button>
        </div>
        {open && (e.children ?? []).map((c) => <Row key={c.key} e={c} depth={depth + 1} expanded={expanded} onToggleDir={onToggleDir} onOpenFile={onOpenFile} />)}
      </div>
    )
  }
  return (
    <div className="kd-tree-item">
      <div className="kd-tree-row" style={{ paddingLeft: pad }}>
        <button type="button" className="kd-tree-btn" aria-label={`Fichier disque ${e.path}`} onClick={() => onOpenFile(e.key)}>
          {fileGlyph(e.name)} {diskBaseName(e.path)}
        </button>
      </div>
    </div>
  )
}

export default function DiskPanel(props: Props): JSX.Element {
  const { dirName, tree, expanded, extChanged } = props
  return (
    <section className="kd-disk" aria-label="Fichiers du disque">
      <p className="kd-side-label">💾 Disque</p>
      <div className="kd-project-actions">
        <button type="button" className="kd-mini" aria-label="Ouvrir un dossier du disque" title="Ouvrir un dossier réel du disque (File System Access)" onClick={() => props.onOpenDir()}>
          📂
        </button>
        <button type="button" className="kd-mini" aria-label="Ouvrir un fichier du disque" title="Ouvrir un fichier réel du disque" onClick={() => props.onOpenFiles()}>
          🗎
        </button>
        {dirName && (
          <button type="button" className="kd-mini" aria-label="Actualiser le dossier depuis le disque" title="Re-scan manuel du dossier" onClick={() => props.onRescan()}>
            ⟳
          </button>
        )}
      </div>
      {dirName && (
        <>
          <p className="kd-disk-name" title={`Dossier réel : ${dirName}`}>📂 {dirName} (disque)</p>
          {extChanged.length > 0 && (
            <div className="kd-extwarn">
              <span>⚠ {extChanged.length} modifié(s) sur le disque</span>
              <button type="button" className="db-btn" aria-label="Recharger les fichiers modifiés sur le disque" onClick={() => props.onReloadExternal()}>
                Recharger
              </button>
            </div>
          )}
          <div className="kd-disk-tree">
            {tree.map((e) => (
              <Row key={e.key} e={e} depth={0} expanded={expanded} onToggleDir={props.onToggleDir} onOpenFile={props.onOpenFile} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
