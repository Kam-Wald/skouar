import Dexie, { type Transaction } from 'dexie'

export const uid = (): string => Math.random().toString(36).slice(2) + Date.now().toString(36)

export interface KVRow {
  id?: string
  key?: string
  value: unknown
}

export function kvOf(db: Dexie): {
  loadKV: <T>(id: string) => Promise<T | undefined>
  saveKV: (id: string, value: unknown) => Promise<void>
} {
  const t = () => db.table<KVRow, string>('kv')
  return {
    loadKV: async <T,>(id: string): Promise<T | undefined> => ((await t().get(id))?.value) as T | undefined,
    saveKV: async (id: string, value: unknown): Promise<void> => {
      const keyPath = (t().schema.primKey.keyPath as string | undefined) ?? 'id'
      await t().put(keyPath === 'key' ? { key: id, value } : { id, value })
    }
  }
}

export function createAppDb(
  name: string,
  versions: { version: number; stores: Record<string, string>; upgrade?: (tx: Transaction) => void | Promise<void> }[]
): Dexie {
  const db = new Dexie(name)
  for (const v of versions) {
    const ver = db.version(v.version).stores(v.stores)
    if (v.upgrade) ver.upgrade(v.upgrade)
  }
  registerDb(db)
  void ensureDbIndexes(db).catch(() => {})
  return db
}

export interface IndexSpecDump {
  name: string
  keyPath: string | string[] | null
  unique: boolean
  multiEntry: boolean
}

export interface TableSpecDump {
  name: string
  keyPath: string | string[] | null
  autoIncrement: boolean
  indexes: IndexSpecDump[]
}

export function schemaOf(db: Dexie): { version: number; tables: TableSpecDump[] } {
  return {
    version: db.verno,
    tables: db.tables.map((t) => ({
      name: t.name,
      keyPath: (t.schema.primKey.keyPath ?? null) as string | string[] | null,
      autoIncrement: !!(t.schema.primKey as unknown as { autoIncrement?: boolean }).autoIncrement,
      indexes: t.schema.indexes.map((i) => ({ name: i.name, keyPath: i.keyPath as string | string[] | null, unique: !!i.unique, multiEntry: !!(i as unknown as { multiEntry?: boolean }).multiEntry }))
    }))
  }
}

// Réparation non destructive : recrée les index manquants (ex. profil restauré avant le lot de fiabilisation)
export async function ensureDbIndexes(db: Dexie): Promise<void> {
  if (!('indexedDB' in window)) return
  const name = db.name
  const expected = schemaOf(db)
  const cur = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(name)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
  const missing: { store: string; spec: IndexSpecDump }[] = []
  for (const t of expected.tables) {
    if (!cur.objectStoreNames.contains(t.name)) continue
    const os = cur.transaction(t.name, 'readonly').objectStore(t.name)
    const have = new Set(Array.from(os.indexNames))
    for (const ix of t.indexes) if (!have.has(ix.name)) missing.push({ store: t.name, spec: ix })
  }
  const ver = cur.version
  cur.close()
  if (!missing.length) return
  await new Promise<void>((res, rej) => {
    const r = indexedDB.open(name, ver + 1)
    r.onupgradeneeded = () => {
      const d = r.result
      for (const m of missing) {
        if (!d.objectStoreNames.contains(m.store)) continue
        const os = r.transaction!.objectStore(m.store)
        if (!os.indexNames.contains(m.spec.name)) {
          os.createIndex(m.spec.name, m.spec.keyPath as string | string[], { unique: m.spec.unique, multiEntry: m.spec.multiEntry })
        }
      }
    }
    r.onsuccess = () => {
      r.result.close()
      res()
    }
    r.onerror = () => rej(r.error)
    r.onblocked = () => rej(new Error('repair blocked'))
  })
}

const openDbs: Dexie[] = []

export function registerDb(db: Dexie): void {
  if (!openDbs.includes(db)) openDbs.push(db)
}

export function closeAllDbs(): void {
  for (const d of openDbs) {
    try {
      d.close()
    } catch {
      // ignore
    }
  }
}

export type DeleteDbState = 'deleted' | 'pending' | 'failed'

export interface DeleteDbHandle {
  promise: Promise<DeleteDbState>
  wasBlocked: () => boolean
  onSettled: (cb: (s: 'deleted' | 'failed') => void) => void
}

interface PendingDelete {
  promise: Promise<DeleteDbState>
  blocked: boolean
  settled: boolean
  cbs: ((s: 'deleted' | 'failed') => void)[]
  resolve: (s: DeleteDbState) => void
}

const pendingDeletes = new Map<string, PendingDelete>()

export function isDeletePending(name: string): boolean {
  return pendingDeletes.has(name)
}

export function deleteDatabaseSafe(name: string, timeoutMs = 8000): DeleteDbHandle {
  const existing = pendingDeletes.get(name)
  if (existing) {
    return { promise: existing.promise, wasBlocked: () => existing.blocked, onSettled: (cb) => void existing.cbs.push(cb) }
  }
  closeAllDbs()
  let resolvePromise!: (s: DeleteDbState) => void
  const promise = new Promise<DeleteDbState>((res) => {
    resolvePromise = res
  })
  const entry: PendingDelete = { promise, blocked: false, settled: false, cbs: [], resolve: resolvePromise }
  pendingDeletes.set(name, entry)
  const settle = (s: 'deleted' | 'failed'): void => {
    if (entry.settled) return
    entry.settled = true
    pendingDeletes.delete(name)
    entry.resolve(s)
    for (const cb of entry.cbs.splice(0)) cb(s)
  }
  try {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => settle('deleted')
    req.onerror = () => settle('failed')
    req.onblocked = () => {
      entry.blocked = true
    }
    setTimeout(() => {
      if (!entry.settled) entry.resolve('pending')
    }, timeoutMs)
  } catch {
    settle('failed')
  }
  return {
    promise,
    wasBlocked: () => entry.blocked,
    onSettled: (cb) => {
      if (entry.settled) return
      entry.cbs.push(cb)
    }
  }
}

export async function isDatabasePresent(name: string): Promise<boolean> {
  if (typeof indexedDB === 'undefined' || !('databases' in indexedDB)) return true
  const dbs = await indexedDB.databases()
  return dbs.some((d) => d.name === name)
}

export const APP_DB_MAP: Record<string, string> = {
  karneto: 'skouar-karneto',
  skrid: 'skouar-skrid',
  marge: 'skouar-marge',
  skeud: 'skouar-skeud',
  kod: 'skouar-kod',
  cockpit: 'skouar-cockpit',
  taol: 'skouar-taol',
  fichorama: 'skouar-fichorama',
  racine: 'skouar-racine',
  unvez: 'skouar-unvez',
  suricate: 'skouar-suricate',
  tassou: 'skouar-tassou',
  tres: 'skouar-tres',
  klevet: 'skouar-klevet',
  trameflash: 'skouar-trameflash'
}
