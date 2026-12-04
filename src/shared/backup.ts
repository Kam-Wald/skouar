import { zipFiles, unzipFiles, entryText, blobToU8 } from './zip'
import { APP_DB_MAP, closeAllDbs, deleteDatabaseSafe, isDeletePending, schemaOf, type IndexSpecDump } from './db'
import { stampLastBackup } from './diagnostic/model'
import { appStoreLoader } from '../apps/registry'

export const BACKUP_FORMAT = 'skouar-backup'
export const BACKUP_VERSION = 3
const SCOPED_BACKUP_VERSION = 4
export const SNAPSHOT_PREFIX = 'skouar:preImport:'
export const JOURNAL_PREFIX = 'skouar:restoreJournal:'
export const SNAPSHOT_LS_MAX_CHARS = 3_500_000
export const SNAPSHOT_KEEP = 5

const LS_PREFIX = 'skouar:'
export const APP_SETTINGS_KEY = 'skouar:settings'

const appBackupKey = (appId: string, key: string): boolean => key.startsWith(`skouar:${appId}:`)

export const isRecoveryKey = (k: string): boolean => k.startsWith(SNAPSHOT_PREFIX) || k.startsWith(JOURNAL_PREFIX)

export const isBackupKey = (k: string): boolean => k.startsWith(LS_PREFIX) && !isRecoveryKey(k)

export class BackupError extends Error {}

export class RestoreError extends Error {
  report: RestoreReport
  constructor(report: RestoreReport, message: string) {
    super(message)
    this.report = report
  }
}

const b64encode = (buf: ArrayBufferLike | ArrayBufferView): string => {
  const bytes = ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

const b64decode = (b64: string): Uint8Array => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

export interface BackupManifest {
  format: string
  version: number
  createdAt: number
  kind: 'global' | 'pre-import' | 'legacy' | 'app'
  appId?: string
  settingsComplete: boolean
}

export interface StoreDump {
  keyPath: IDBValidKey | null
  autoIncrement: boolean
  /** présent depuis le format v3 ; absent des ZIP v2 -> repli sur le schéma Dexie de l'app */
  indexes?: Record<string, IndexSpecDump>
  records: [IDBValidKey, unknown][]
}

export interface DbDump {
  version: number
  stores: Record<string, StoreDump>
}

export interface ParsedBackup {
  manifest: BackupManifest
  localStorage: Record<string, string>
  idb: Record<string, DbDump>
  warnings: string[]
}

export interface SettingsPlan {
  mode: 'replace' | 'merge'
  complete: boolean
  add: string[]
  modify: string[]
  remove: string[]
}

export interface DbPlan {
  name: string
  appId: string | null
  version: number
  stores: number
  records: number
}

export interface PreparedStore {
  keyPath: IDBValidKey | null
  records: [IDBValidKey, unknown][]
}

export interface RestorePlan {
  manifest: BackupManifest
  settings: SettingsPlan
  dbs: DbPlan[]
  warnings: string[]
  parsed: ParsedBackup
  /** enregistrements décodés et validés à la planification : aucune écriture ne décode après coup */
  prepared: Record<string, Record<string, PreparedStore>>
  signature: string
}

export interface RestoreReport {
  settings: SettingsPlan & { errors: string[] }
  dbs: { name: string; state: 'restored' | 'failed' | 'blocked'; error?: string }[]
  journalKey: string
}

const tagOf = (v: object): string => Object.prototype.toString.call(v)

const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)

const isBlobLike = (v: object): boolean => {
  const b = v as Blob
  return typeof b.arrayBuffer === 'function' && typeof b.size === 'number' && typeof b.type === 'string'
}

const serializeValueAsync = async (v: unknown): Promise<unknown> => {
  if (v && typeof v === 'object') {
    const tag = tagOf(v)
    if (tag === '[object Blob]' || isBlobLike(v)) return { __blob: true, type: (v as Blob).type, b64: b64encode(await (v as Blob).arrayBuffer()) }
    if (tag === '[object ArrayBuffer]') return { __ab: true, b64: b64encode(v as ArrayBuffer) }
  }
  if (ArrayBuffer.isView(v)) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    return { __u8: true, b64: b64encode(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) }
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v)) out[k] = await serializeValueAsync(val)
    return out
  }
  if (Array.isArray(v)) {
    const out: unknown[] = []
    for (const item of v) out.push(await serializeValueAsync(item))
    return out
  }
  return v
}

const isLegacyU8Object = (o: Record<string, unknown>): boolean => {
  const keys = Object.keys(o)
  if (!keys.length) return false
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] !== String(i)) return false
    const v = o[keys[i]]
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255) return false
  }
  return true
}

const deserializeValueAsync = async (v: unknown, legacy: boolean): Promise<unknown> => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>
    if (o.__blob === true && typeof o.b64 === 'string') return new Blob([b64decode(o.b64) as BlobPart], { type: String(o.type ?? 'application/octet-stream') })
    if (o.__ab === true && typeof o.b64 === 'string') { const u = b64decode(o.b64); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer }
    if (o.__u8 === true && typeof o.b64 === 'string') return b64decode(o.b64)
    if (legacy && isLegacyU8Object(o)) return new Uint8Array(Object.values(o) as number[])
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(o)) out[k] = await deserializeValueAsync(val, legacy)
    return out
  }
  if (Array.isArray(v)) {
    const out: unknown[] = []
    for (const item of v) out.push(await deserializeValueAsync(item, legacy))
    return out
  }
  return v
}

function storedApps(raw: string | null): Record<string, unknown> {
  try {
    const apps: unknown = JSON.parse(raw ?? '{}')?.apps
    if (apps && typeof apps === 'object' && !Array.isArray(apps)) return apps as Record<string, unknown>
  } catch {
    return {}
  }
  return {}
}

export async function dumpAll(appId?: string): Promise<{ localStorage: Record<string, string>; idb: Record<string, DbDump> }> {
  const ls: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && isBackupKey(k) && (!appId || appBackupKey(appId, k))) ls[k] = localStorage.getItem(k) ?? ''
  }
  if (appId) {
    const apps = storedApps(localStorage.getItem(APP_SETTINGS_KEY))
    if (Object.hasOwn(apps, appId)) ls[APP_SETTINGS_KEY] = JSON.stringify({ apps: { [appId]: apps[appId] } })
  }
  const idb: Record<string, DbDump> = {}
  if (!('indexedDB' in window)) return { localStorage: ls, idb }
  const metas = await indexedDB.databases()
  for (const meta of metas) {
    if (!meta.name || (appId && meta.name !== APP_DB_MAP[appId])) continue
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(meta.name!)
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const stores: Record<string, StoreDump> = {}
    for (const sn of Array.from(db.objectStoreNames)) {
      const tx = db.transaction(sn, 'readonly')
      const os = tx.objectStore(sn)
      const keys = await new Promise<IDBValidKey[]>((res, rej) => {
        const r = os.getAllKeys()
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const vals = await new Promise<unknown[]>((res, rej) => {
        const r = os.getAll()
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const indexes: Record<string, IndexSpecDump> = {}
      for (const iname of Array.from(os.indexNames)) {
        const ix = os.index(iname)
        indexes[iname] = { name: iname, keyPath: ix.keyPath as string | string[] | null, unique: ix.unique, multiEntry: ix.multiEntry }
      }
      stores[sn] = {
        keyPath: os.keyPath,
        autoIncrement: os.autoIncrement,
        indexes,
        records: await Promise.all(vals.map(async (v, i) => [keys[i], await serializeValueAsync(v)] as [IDBValidKey, unknown]))
      }
    }
    idb[meta.name] = { version: meta.version ?? 1, stores }
    db.close()
  }
  return { localStorage: ls, idb }
}

async function buildBackupZip(data: { localStorage: Record<string, string>; idb: Record<string, DbDump> }, kind: 'global' | 'pre-import' | 'app', appId?: string): Promise<Blob> {
  const manifest: BackupManifest = { format: BACKUP_FORMAT, version: kind === 'app' ? SCOPED_BACKUP_VERSION : BACKUP_VERSION, createdAt: Date.now(), kind, appId, settingsComplete: kind !== 'app' }
  return zipFiles([
    { name: 'manifest.json', data: JSON.stringify(manifest) },
    { name: 'localStorage.json', data: JSON.stringify(data.localStorage) },
    { name: 'idb.json', data: JSON.stringify(data.idb) }
  ])
}

export async function exportBackup(): Promise<Blob> {
  return buildBackupZip(await dumpAll(), 'global')
}

const downloadZip = (zip: Blob, filename: string): void => {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof document === 'undefined') return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(zip)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export async function exportAppBackup(appId: string): Promise<Blob> {
  if (!Object.hasOwn(APP_DB_MAP, appId)) throw new BackupError('Application inconnue')
  return buildBackupZip(await dumpAll(appId), 'app', appId)
}

export async function downloadBackup(appId?: string): Promise<void> {
  const zip = appId ? await exportAppBackup(appId) : await exportBackup()
  const date = new Date().toISOString().slice(0, 10)
  downloadZip(zip, `skouar${appId ? `-${appId}` : ''}-sauvegarde-${date}.zip`)
  if (!appId) stampLastBackup()
}

export interface SnapshotInfo {
  key: string
  ts: number
  sizeChars: number
  kind: 'zip' | 'legacy'
}

export function listSnapshots(): SnapshotInfo[] {
  const out: SnapshotInfo[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k || !k.startsWith(SNAPSHOT_PREFIX)) continue
    const v = localStorage.getItem(k) ?? ''
    const ts = Number(k.slice(SNAPSHOT_PREFIX.length))
    out.push({ key: k, ts: Number.isFinite(ts) ? ts : 0, sizeChars: v.length, kind: v.startsWith('{') ? 'legacy' : 'zip' })
  }
  return out.sort((a, b) => b.ts - a.ts)
}

const pruneSnapshots = (): void => {
  const keys = listSnapshots().slice(SNAPSHOT_KEEP).map((s) => s.key)
  for (const k of keys) localStorage.removeItem(k)
}

export async function snapshotBeforeImport(): Promise<'localStorage' | 'download'> {
  const zip = await buildBackupZip(await dumpAll(), 'pre-import')
  const b64 = b64encode(await blobToU8(zip))
  const key = `${SNAPSHOT_PREFIX}${Date.now()}`
  if (b64.length < SNAPSHOT_LS_MAX_CHARS) {
    try {
      localStorage.setItem(key, b64)
      if (localStorage.getItem(key) === b64) {
        await parseBackup(new Blob([b64decode(b64) as unknown as BlobPart], { type: 'application/zip' }))
        pruneSnapshots()
        return 'localStorage'
      }
      localStorage.removeItem(key)
    } catch {
      try {
        localStorage.removeItem(key)
      } catch {
        // ignore
      }
    }
  }
  downloadZip(zip, `skouar-avant-import-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}.zip`)
  return 'download'
}

const normalizeIdb = (raw: unknown, legacy: boolean, warnings: string[]): Record<string, DbDump> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BackupError('idb.json malformé (objet attendu)')
  const out: Record<string, DbDump> = {}
  for (const [name, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) throw new BackupError(`base « ${name} » malformée dans idb.json`)
    let stores: Record<string, StoreDump>
    let version = 1
    const v = val as Record<string, unknown>
    if (v.stores && typeof v.stores === 'object' && !Array.isArray(v.stores)) {
      stores = v.stores as Record<string, StoreDump>
      version = typeof v.version === 'number' ? v.version : 1
    } else {
      stores = v as Record<string, StoreDump>
      if (legacy) warnings.push(`archive v1 : base « ${name} » lue sans version de schéma (v1 supposée)`)
    }
    const normStores: Record<string, StoreDump> = {}
    for (const [sn, meta] of Object.entries(stores)) {
      const m = meta as Partial<StoreDump>
      if (!m || typeof m !== 'object' || !Array.isArray(m.records)) throw new BackupError(`store « ${sn} » de « ${name} » malformé (records attendu)`)
      const idxIn = (m as { indexes?: unknown }).indexes
      let indexes: Record<string, IndexSpecDump> | undefined
      if (idxIn && typeof idxIn === 'object' && !Array.isArray(idxIn)) {
        indexes = {}
        for (const [iname, ispec] of Object.entries(idxIn as Record<string, unknown>)) {
          const sp = ispec as Partial<IndexSpecDump>
          if (!sp || typeof sp !== 'object' || typeof sp.name !== 'string') throw new BackupError(`index malformé dans « ${sn} » (${iname})`)
          indexes[iname] = { name: sp.name, keyPath: (sp.keyPath ?? null) as string | string[] | null, unique: !!sp.unique, multiEntry: !!sp.multiEntry }
        }
      }
      normStores[sn] = { keyPath: (m.keyPath ?? null) as IDBValidKey | null, autoIncrement: !!m.autoIncrement, indexes, records: m.records as [IDBValidKey, unknown][] }
    }
    out[name] = { version, stores: normStores }
  }
  return out
}

export async function parseBackup(zip: Blob): Promise<ParsedBackup> {
  let entries
  try {
    entries = await unzipFiles(zip)
  } catch (e) {
    throw new BackupError(`ZIP illisible (${e instanceof Error ? e.message : 'archive corrompue'})`)
  }
  const manifestEntry = entries.find((e) => e.name === 'manifest.json')
  const lsEntry = entries.find((e) => e.name === 'localStorage.json')
  const idbEntry = entries.find((e) => e.name === 'idb.json')
  let manifest: BackupManifest
  let legacy = false
  const warnings: string[] = []
  if (manifestEntry) {
    let m: Record<string, unknown>
    try {
      m = JSON.parse(entryText(manifestEntry))
    } catch {
      throw new BackupError('manifest.json illisible')
    }
    if (m.format !== BACKUP_FORMAT) {
      throw new BackupError(
        `archive non reconnue (format « ${String(m.format ?? m.app ?? '?')} ») : ce n'est pas une sauvegarde globale Skouar — les exports d'appli se restaurent dans leur appli`
      )
    }
    const version = Number(m.version ?? 1)
    if (version > SCOPED_BACKUP_VERSION) throw new BackupError(`version d'archive non supportée (${version} > ${SCOPED_BACKUP_VERSION})`)
    manifest = { format: BACKUP_FORMAT, version, createdAt: Number(m.createdAt ?? 0), kind: (m.kind as BackupManifest['kind']) ?? 'global', settingsComplete: m.settingsComplete === true }
    if (manifest.kind === 'app') {
      if (version !== SCOPED_BACKUP_VERSION || typeof m.appId !== 'string' || !Object.hasOwn(APP_DB_MAP, m.appId) || manifest.settingsComplete) {
        throw new BackupError('Périmètre de sauvegarde d’application invalide')
      }
      manifest.appId = m.appId
    }
    if (version === 1) legacy = true
  } else if (!lsEntry || !idbEntry) {
    throw new BackupError('archive incomplète : localStorage.json ou idb.json absent')
  } else {
    legacy = true
    manifest = { format: BACKUP_FORMAT, version: 1, createdAt: 0, kind: 'legacy', settingsComplete: false }
    warnings.push('archive ancienne (v1, sans manifest) : les réglages seront fusionnés (clés absentes conservées), les Uint8Array dégradés sont récupérés quand c’est possible')
  }
  if (!lsEntry || !idbEntry) throw new BackupError('archive incomplète : localStorage.json ou idb.json absent')
  let lsRaw: unknown
  let idbRaw: unknown
  try {
    lsRaw = JSON.parse(entryText(lsEntry))
    idbRaw = JSON.parse(entryText(idbEntry))
  } catch {
    throw new BackupError('localStorage.json ou idb.json illisible (JSON invalide)')
  }
  if (!lsRaw || typeof lsRaw !== 'object' || Array.isArray(lsRaw)) throw new BackupError('localStorage.json malformé (objet attendu)')
  const localStorage: Record<string, string> = {}
  for (const [k, v] of Object.entries(lsRaw as Record<string, unknown>)) {
    if (typeof v === 'string' && isBackupKey(k)) localStorage[k] = v
  }
  const idb = normalizeIdb(idbRaw, legacy, warnings)
  if (manifest.appId) {
    const appId = manifest.appId
    if (Object.keys(idb).some((name) => name !== APP_DB_MAP[appId]) ||
        Object.keys(localStorage).some((key) => key !== APP_SETTINGS_KEY && !appBackupKey(appId, key))) {
      throw new BackupError('La sauvegarde contient des données hors du périmètre de l’application')
    }
    const settings = localStorage[APP_SETTINGS_KEY]
    if (settings !== undefined) {
      const apps = storedApps(settings)
      if (Object.keys(apps).length !== 1 || !Object.hasOwn(apps, appId)) throw new BackupError('Réglages d’application invalides')
    }
  }
  return { manifest, localStorage, idb, warnings }
}

const appIdOfDb = (name: string): string | null => {
  for (const [appId, dbName] of Object.entries(APP_DB_MAP)) if (dbName === name) return appId
  return null
}

export const appSchemaOf = async (name: string): Promise<ReturnType<typeof schemaOf> | null> => {
  const appId = appIdOfDb(name)
  if (!appId) return null
  const loader = appStoreLoader(appId)
  if (!loader) return null
  try {
    const mod = (await loader()) as { db?: unknown }
    if (!mod || !mod.db) return null
    return schemaOf(mod.db as Parameters<typeof schemaOf>[0])
  } catch {
    return null
  }
}

const hashStr = (s: string): string => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

const prepareParsed = async (parsed: ParsedBackup): Promise<{ prepared: RestorePlan['prepared']; hash: string }> => {
  const legacy = parsed.manifest.version < BACKUP_VERSION
  const prepared: RestorePlan['prepared'] = {}
  const parts: string[] = []
  for (const [dbName, dump] of Object.entries(parsed.idb)) {
    const stores: Record<string, PreparedStore> = {}
    for (const [sn, meta] of Object.entries(dump.stores)) {
      const recs: [IDBValidKey, unknown][] = []
      for (const [key, val] of meta.records) {
        let decoded: unknown
        try {
          decoded = await deserializeValueAsync(val, legacy)
        } catch {
          throw new BackupError(`enregistrement illisible dans « ${dbName} » / « ${sn} » (clé ${JSON.stringify(key)}) : binaire invalide — archive refusée avant toute écriture`)
        }
        recs.push([key, decoded])
        parts.push(JSON.stringify(key), JSON.stringify(val))
      }
      stores[sn] = { keyPath: (meta.keyPath ?? null) as IDBValidKey | null, records: recs }
    }
    prepared[dbName] = stores
  }
  for (const [k, v] of Object.entries(parsed.localStorage)) parts.push(k, v)
  return { prepared, hash: hashStr(parts.join(String.fromCharCode(1))) }
}

const currentBackupKeys = (): Record<string, string> => {
  const cur: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && isBackupKey(k)) cur[k] = localStorage.getItem(k) ?? ''
  }
  return cur
}

export async function planRestore(source: Blob): Promise<RestorePlan> {
  return buildPlanFromParsed(await parseBackup(source))
}

export async function planRestoreSnapshot(key: string): Promise<RestorePlan> {
  const v = localStorage.getItem(key)
  if (!v) throw new BackupError('snapshot introuvable (clé supprimée entre-temps)')
  if (v.startsWith('{')) {
    const raw = JSON.parse(v) as { localStorage?: Record<string, string>; idb?: unknown }
    const warnings = ['snapshot local ancien (JSON brut) : réglages fusionnés, clés absentes conservées']
    const idb = normalizeIdb(raw.idb ?? {}, true, warnings)
    const ls: Record<string, string> = {}
    for (const [k, val] of Object.entries(raw.localStorage ?? {})) if (typeof val === 'string' && isBackupKey(k)) ls[k] = val
    const parsed: ParsedBackup = { manifest: { format: BACKUP_FORMAT, version: 1, createdAt: Number(key.slice(SNAPSHOT_PREFIX.length)) || 0, kind: 'legacy', settingsComplete: false }, localStorage: ls, idb, warnings }
    return buildPlanFromParsed(parsed)
  }
  const blob = new Blob([b64decode(v) as BlobPart], { type: 'application/zip' })
  return planRestore(blob)
}

const settingsWrites = (parsed: ParsedBackup): Record<string, string> => {
  const appId = parsed.manifest.appId
  const settings = parsed.localStorage[APP_SETTINGS_KEY]
  if (!appId || settings === undefined) return parsed.localStorage
  const appSettings = storedApps(settings)[appId]
  const current = storedApps(localStorage.getItem(APP_SETTINGS_KEY))
  return { ...parsed.localStorage, [APP_SETTINGS_KEY]: JSON.stringify({ apps: { ...current, [appId]: appSettings } }) }
}

const planSettingsOf = (parsed: ParsedBackup): SettingsPlan => {
  const cur = currentBackupKeys()
  const arch = settingsWrites(parsed)
  const add: string[] = []
  const modify: string[] = []
  const remove: string[] = []
  for (const k of Object.keys(arch)) {
    if (!(k in cur)) add.push(k)
    else if (cur[k] !== arch[k]) modify.push(k)
  }
  const complete = parsed.manifest.settingsComplete
  if (complete) for (const k of Object.keys(cur)) if (!(k in arch)) remove.push(k)
  return { mode: complete ? 'replace' : 'merge', complete, add, modify, remove }
}

const planDbsOf = (parsed: ParsedBackup): DbPlan[] =>
  Object.entries(parsed.idb).map(([name, d]) => ({
    name,
    appId: appIdOfDb(name),
    version: d.version,
    stores: Object.keys(d.stores).length,
    records: Object.values(d.stores).reduce((n, s) => n + s.records.length, 0)
  }))

const buildPlanFromParsed = async (parsed: ParsedBackup): Promise<RestorePlan> => {
  const { prepared, hash } = await prepareParsed(parsed)
  const settings = planSettingsOf(parsed)
  const dbs = planDbsOf(parsed)
  const signature = JSON.stringify({ s: [settings.add, settings.modify, settings.remove, settings.complete], d: dbs.map((d) => [d.name, d.records]), h: hash })
  return { manifest: parsed.manifest, settings, dbs, warnings: parsed.warnings, parsed, prepared, signature }
}

const openRaw = (name: string, version: number, stores: Record<string, StoreDump>): Promise<IDBDatabase> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name, version)
    r.onupgradeneeded = () => {
      const d = r.result
      for (const [sn, meta] of Object.entries(stores)) {
        if (!d.objectStoreNames.contains(sn)) d.createObjectStore(sn, { keyPath: (meta.keyPath ?? undefined) as string | string[] | null | undefined, autoIncrement: meta.autoIncrement })
        const os = r.transaction!.objectStore(sn)
        for (const ix of Object.values(meta.indexes ?? {})) {
          if (!os.indexNames.contains(ix.name)) os.createIndex(ix.name, ix.keyPath as string | string[], { unique: ix.unique, multiEntry: ix.multiEntry })
        }
      }
    }
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
    r.onblocked = () => rej(new BackupError(`ouverture de « ${name} » bloquée par une connexion ouverte`))
  })

export async function executeRestore(plan: RestorePlan, opts: { deleteTimeoutMs?: number } = {}): Promise<RestoreReport> {
  const journalKey = `${JOURNAL_PREFIX}${Date.now()}`
  localStorage.setItem(journalKey, JSON.stringify({ at: Date.now(), kind: plan.manifest.kind, settings: plan.settings, dbs: plan.dbs.map((d) => d.name) }))

  const errors: string[] = []
  const sp = plan.settings
  try {
    const values = settingsWrites(plan.parsed)
    for (const k of sp.remove) localStorage.removeItem(k)
    for (const k of sp.add) localStorage.setItem(k, values[k])
    for (const k of sp.modify) localStorage.setItem(k, values[k])
  } catch (e) {
    errors.push(errMsg(e))
  }

  const dbResults: RestoreReport['dbs'] = []
  if ('indexedDB' in window) {
    const metas = await indexedDB.databases()
    for (const dp of plan.dbs) {
      const dump = plan.parsed.idb[dp.name]
      if (isDeletePending(dp.name)) {
        dbResults.push({ name: dp.name, state: 'blocked', error: 'suppression déjà en cours pour cette base' })
        continue
      }
      let dbh: IDBDatabase | null = null
      try {
        closeAllDbs()
        const appSchema = await appSchemaOf(dp.name)
        const appTables = new Map((appSchema?.tables ?? []).map((t) => [t.name, t]))
        const stores: Record<string, StoreDump> = {}
        for (const [sn, meta] of Object.entries(dump.stores)) {
          const at = appTables.get(sn)
          stores[sn] = {
            keyPath: meta.keyPath,
            autoIncrement: meta.autoIncrement,
            indexes: meta.indexes ?? (at ? Object.fromEntries(at.indexes.map((i) => [i.name, i])) : undefined),
            records: meta.records
          }
        }
        for (const t of appSchema?.tables ?? []) {
          if (!stores[t.name]) stores[t.name] = { keyPath: t.keyPath, autoIncrement: t.autoIncrement, indexes: Object.fromEntries(t.indexes.map((i) => [i.name, i])), records: [] }
        }
        const prepAll = plan.prepared[dp.name] ?? {}
        const cur = metas.find((m) => m.name === dp.name)
        const openVersion = Math.max(cur?.version ?? 0, dump.version, appSchema?.version ?? 0, 1)
        dbh = await openRaw(dp.name, openVersion, stores)
        let needUpgrade = Object.keys(stores).some((sn) => !dbh!.objectStoreNames.contains(sn))
        if (!needUpgrade) {
          for (const [sn, meta] of Object.entries(stores)) {
            if (!dbh!.objectStoreNames.contains(sn)) continue
            const os = dbh!.transaction(sn, 'readonly').objectStore(sn)
            const have = new Set(Array.from(os.indexNames))
            for (const ix of Object.values(meta.indexes ?? {})) {
              if (!have.has(ix.name)) {
                needUpgrade = true
                break
              }
            }
            if (needUpgrade) break
          }
        }
        if (needUpgrade) {
          const nv = dbh.version + 1
          dbh.close()
          dbh = await openRaw(dp.name, nv, stores)
        }
        let needRebuild = false
        const existing: string[] = Array.from(dbh.objectStoreNames)
        for (const [sn, meta] of Object.entries(stores)) {
          if (!existing.includes(sn)) continue
          const kp = dbh.transaction(sn, 'readonly').objectStore(sn).keyPath
          if (JSON.stringify(kp ?? null) !== JSON.stringify(meta.keyPath ?? null)) needRebuild = true
        }
        if (!needRebuild) {
          const allStores = Array.from(new Set([...existing, ...Object.keys(dump.stores)]))
          const tx = dbh.transaction(allStores, 'readwrite')
          for (const sn of allStores) {
            const os = tx.objectStore(sn)
            os.clear()
            const prep = prepAll[sn]
            if (prep) for (const [key, v] of prep.records) { if (prep.keyPath == null) os.put(v, key); else os.put(v) }
          }
          await new Promise<void>((res, rej) => {
            tx.oncomplete = () => res()
            tx.onerror = () => rej(tx.error ?? new Error('transaction interrompue'))
            tx.onabort = () => rej(tx.error ?? new Error('transaction annulée'))
          })
          dbh.close()
          dbh = null
          dbResults.push({ name: dp.name, state: 'restored' })
        } else {
          dbh.close()
          dbh = null
          const h = deleteDatabaseSafe(dp.name, opts.deleteTimeoutMs ?? 8000)
          const st = await h.promise
          if (st === 'deleted') {
            const db2 = await openRaw(dp.name, Math.max(dump.version, appSchema?.version ?? 0, 1), stores)
            const names = Object.keys(stores)
            const tx = db2.transaction(names, 'readwrite')
            for (const [sn, prep] of Object.entries(prepAll)) {
              const os = tx.objectStore(sn)
              for (const [key, v] of prep.records) { if (prep.keyPath == null) os.put(v, key); else os.put(v) }
            }
            await new Promise<void>((res, rej) => {
              tx.oncomplete = () => res()
              tx.onerror = () => rej(tx.error ?? new Error('transaction interrompue'))
              tx.onabort = () => rej(tx.error ?? new Error('transaction annulée'))
            })
            db2.close()
            dbResults.push({ name: dp.name, state: 'restored' })
          } else if (st === 'pending') {
            dbResults.push({ name: dp.name, state: 'blocked', error: `suppression en attente${h.wasBlocked() ? ' (autre onglet ouvert)' : ''} — copie de secours conservée, reprise manuelle via Réglages` })
          } else {
            dbResults.push({ name: dp.name, state: 'failed', error: 'suppression refusée par IndexedDB' })
          }
        }
      } catch (e) {
        if (dbh) {
          try {
            dbh.close()
          } catch {
            // ignore
          }
        }
        dbResults.push({ name: dp.name, state: 'failed', error: errMsg(e) })
      }
    }
  }

  const report: RestoreReport = { settings: { ...sp, errors }, dbs: dbResults, journalKey }
  const failed = dbResults.filter((d) => d.state !== 'restored')
  if (errors.length || failed.length) {
    const applied = dbResults.filter((d) => d.state === 'restored').map((d) => d.name)
    throw new RestoreError(
      report,
      `restauration partielle : ${applied.length ? `appliquée pour ${applied.join(', ')}` : 'aucune base appliquée'}${
        failed.length ? `, échouée pour ${failed.map((d) => d.name).join(', ')}` : ''
      }${errors.length ? ', réglages en erreur' : ''} — copie de secours disponible dans Réglages → Sauvegardes et restauration (${journalKey})`
    )
  }
  return report
}

export async function importBackup(zip: Blob): Promise<{ ls: number; dbs: number }> {
  const plan = await planRestore(zip)
  const report = await executeRestore(plan)
  return { ls: report.settings.add.length + report.settings.modify.length, dbs: report.dbs.filter((d) => d.state === 'restored').length }
}

export async function restoreSnapshot(key: string): Promise<{ ls: number; dbs: number }> {
  const plan = await planRestoreSnapshot(key)
  const report = await executeRestore(plan)
  return { ls: report.settings.add.length + report.settings.modify.length, dbs: report.dbs.filter((d) => d.state === 'restored').length }
}
