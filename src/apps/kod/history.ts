import type { KodCommit, KodVersion } from './store'

export const VERSION_CAP = 50

export function rotateVersions(vs: KodVersion[], cap = VERSION_CAP): KodVersion[] {
  return [...vs].sort((a, b) => b.createdAt - a.createdAt).slice(0, cap)
}

export interface GitFile {
  id: string
  name: string
  content: string
  deleted?: boolean
}

export function gitDirtySet(files: GitFile[], commits: KodCommit[]): Set<string> {
  const s = new Set<string>()
  const live = files.filter((f) => !f.deleted)
  const sorted = [...commits].sort((a, b) => b.createdAt - a.createdAt)
  for (const f of live) {
    const c = sorted.find((cm) => cm.files[f.id])
    const ref = c?.files[f.id]
    if (!ref || ref.content !== f.content || ref.name !== f.name) s.add(f.id)
  }
  return s
}

export interface RestoreChange {
  id: string
  name: string
  kind: 'modifié' | 'ajouté' | 'supprimé'
  lost: boolean
}

export function planRestore(commit: KodCommit, current: GitFile[]): RestoreChange[] {
  const out: RestoreChange[] = []
  const live = current.filter((f) => !f.deleted)
  for (const f of live) {
    const c = commit.files[f.id]
    if (!c) {
      out.push({ id: f.id, name: f.name, kind: 'supprimé', lost: f.content !== '' })
    } else if (c.content !== f.content || c.name !== f.name) {
      out.push({ id: f.id, name: c.name, kind: 'modifié', lost: c.content !== f.content })
    }
  }
  for (const [id, c] of Object.entries(commit.files)) {
    if (!live.some((f) => f.id === id)) out.push({ id, name: c.name, kind: 'ajouté', lost: false })
  }
  return out
}

export function fmtDate(ts: number): string {
  const d = new Date(ts)
  const p = (x: number): string => String(x).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`
}
