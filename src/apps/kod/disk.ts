import { fileToDataURL, fileToText, isCodeName, isImageName } from './lib'

declare global {
  interface Window {
    showDirectoryPicker?: (opts?: { id?: string; mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>
    showOpenFilePicker?: (opts?: { multiple?: boolean }) => Promise<FileSystemFileHandle[]>
    showSaveFilePicker?: (opts?: { suggestedName?: string }) => Promise<FileSystemFileHandle>
  }
}

export interface WritableLike {
  write(data: string): Promise<void>
  close(): Promise<void>
}

export interface FileHandleLike {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  createWritable?(): Promise<WritableLike>
}

export interface DirHandleLike {
  kind: 'directory'
  name: string
  values?(): AsyncIterable<DirHandleLike | FileHandleLike>
  entries?(): AsyncIterable<[string, DirHandleLike | FileHandleLike]>
}

export interface DiskEntry {
  key: string
  name: string
  kind: 'file' | 'dir'
  path: string
  handle?: FileHandleLike
  mtime?: number
  children?: DiskEntry[]
}

export const SKIP_DIRS = new Set(['node_modules', '.git'])

export const diskKey = (path: string): string => `real:${path}`

export const diskBaseName = (path: string): string => path.split('/').pop() ?? path

export const diskDirKey = (path: string): string => `disk:${path}`

export async function scanDir(dir: DirHandleLike, path: string): Promise<DiskEntry[]> {
  const out: DiskEntry[] = []
  let pairs: AsyncIterable<[string, DirHandleLike | FileHandleLike]> | undefined
  if (dir.values) {
    const vals = dir.values()
    pairs = (async function* (): AsyncGenerator<[string, DirHandleLike | FileHandleLike]> {
      for await (const h of vals) yield [h.name, h]
    })()
  } else if (dir.entries) {
    pairs = dir.entries()
  }
  if (!pairs) return out
  for await (const [name, h] of pairs) {
    const p = path ? `${path}/${name}` : name
    if (h.kind === 'directory') {
      if (SKIP_DIRS.has(name)) continue
      out.push({ key: diskKey(p), name, kind: 'dir', path: p, children: await scanDir(h, p) })
    } else if (isCodeName(name)) {
      let mtime = 0
      try {
        mtime = (await h.getFile()).lastModified
      } catch {
        mtime = 0
      }
      out.push({ key: diskKey(p), name, kind: 'file', path: p, handle: h, mtime })
    }
  }
  out.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'fr') : a.kind === 'dir' ? -1 : 1))
  return out
}

export const flattenDisk = (entries: DiskEntry[], acc: DiskEntry[] = []): DiskEntry[] => {
  for (const e of entries) {
    if (e.kind === 'file') acc.push(e)
    else if (e.children) flattenDisk(e.children, acc)
  }
  return acc
}

export interface MtimeDiff {
  changed: string[]
  added: string[]
  removed: string[]
}

export function diffMtimes(prev: Record<string, number>, next: Record<string, number>): MtimeDiff {
  const changed: string[] = []
  const added: string[] = []
  const removed: string[] = []
  for (const k of Object.keys(next)) {
    if (prev[k] === undefined) added.push(k)
    else if (prev[k] !== next[k]) changed.push(k)
  }
  for (const k of Object.keys(prev)) if (next[k] === undefined) removed.push(k)
  return { changed, added, removed }
}

export type ExternalPlan = 'none' | 'reload' | 'conflict'

export function planExternal(dirty: boolean, changedOnDisk: boolean): ExternalPlan {
  if (!changedOnDisk) return 'none'
  return dirty ? 'conflict' : 'reload'
}

export async function readHandleText(handle: FileHandleLike, name: string): Promise<string> {
  const f = await handle.getFile()
  return isImageName(name) ? fileToDataURL(f) : fileToText(f)
}

export async function writeHandle(handle: FileHandleLike, content: string): Promise<void> {
  const w = await handle.createWritable?.()
  if (!w) throw new Error('createWritable indisponible')
  await w.write(content)
  await w.close()
}
