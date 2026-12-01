// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { arrayBuffer?: unknown }).arrayBuffer) {
  ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
    return new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(fr.result as ArrayBuffer)
      fr.onerror = () => rej(fr.error)
      fr.readAsArrayBuffer(this)
    })
  }
}
if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { stream?: unknown }).stream) {
  ;(Blob.prototype as unknown as { stream: () => ReadableStream }).stream = function (this: Blob) {
    return new ReadableStream({
      start(controller) {
        const fr = new FileReader()
        fr.onload = () => {
          controller.enqueue(new Uint8Array(fr.result as ArrayBuffer))
          controller.close()
        }
        fr.onerror = () => controller.error(fr.error)
        fr.readAsArrayBuffer(this)
      }
    })
  }
}

import Dexie from 'dexie'
import { zipFiles } from '../src/shared/zip'
import {
  exportBackup,
  planRestore,
  executeRestore,
  snapshotBeforeImport,
  BACKUP_FORMAT,
  BACKUP_VERSION
} from '../src/shared/backup'
import { ensureDbIndexes } from '../src/shared/db'

let dlNames: string[] = []
let dlBlobs: Blob[] = []
const origCreate = URL.createObjectURL?.bind(URL)
const origRevoke = URL.revokeObjectURL?.bind(URL)
const origAnchorClick = HTMLAnchorElement.prototype.click

beforeAll(() => {
  ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn((b: Blob) => {
    dlBlobs.push(b)
    return 'blob:dl'
  })
  ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = vi.fn(function (this: HTMLAnchorElement) {
    dlNames.push(this.download)
  }) as unknown as typeof HTMLAnchorElement.prototype.click
})

afterAll(() => {
  if (origCreate) (URL as unknown as { createObjectURL: unknown }).createObjectURL = origCreate
  if (origRevoke) (URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = origRevoke
  HTMLAnchorElement.prototype.click = origAnchorClick
})

beforeEach(() => {
  localStorage.clear()
  dlNames = []
  dlBlobs = []
})

afterEach(async () => {
  vi.restoreAllMocks()
  const dbs = await indexedDB.databases()
  for (const d of dbs) if (d.name) await dropDb(d.name)
  localStorage.clear()
})

const until = async (fn: () => boolean | Promise<boolean>, timeoutMs = 5000, step = 40): Promise<boolean> => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    if (await fn()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return fn()
}

const dropDb = (name: string): Promise<void> =>
  new Promise((res) => {
    const r = indexedDB.deleteDatabase(name)
    r.onsuccess = () => res()
    r.onerror = () => res()
    r.onblocked = () => res()
    setTimeout(() => res(), 2000)
  })

const openConn = (name: string): Promise<IDBDatabase> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })

const storeInfo = async (name: string, store: string): Promise<{ version: number; stores: string[]; indexes: string[]; keyPath: unknown }> => {
  const db = await openConn(name)
  try {
    const os = db.transaction(store, 'readonly').objectStore(store)
    return { version: db.version, stores: Array.from(db.objectStoreNames), indexes: Array.from(os.indexNames), keyPath: os.keyPath }
  } finally {
    db.close()
  }
}

const indexGet = async (name: string, store: string, index: string, key: IDBValidKey): Promise<unknown> => {
  const db = await openConn(name)
  try {
    const os = db.transaction(store, 'readonly').objectStore(store)
    if (!os.indexNames.contains(index)) throw new Error(`index « ${index} » absent de « ${store} »`)
    return await new Promise((res, rej) => {
      const q = os.index(index).get(key)
      q.onsuccess = () => res(q.result)
      q.onerror = () => rej(q.error)
    })
  } finally {
    db.close()
  }
}

const readAll = (name: string, store: string): Promise<unknown[]> =>
  openConn(name).then(
    (db) =>
      new Promise<unknown[]>((res, rej) => {
        if (!db.objectStoreNames.contains(store)) {
          db.close()
          res([])
          return
        }
        const q = db.transaction(store, 'readonly').objectStore(store).getAll()
        q.onsuccess = () => {
          db.close()
          res(q.result)
        }
        q.onerror = () => {
          db.close()
          rej(q.error)
        }
      })
  )

const mkRaw = (name: string, version: number, build: (db: IDBDatabase) => void, rows: Record<string, [IDBValidKey, unknown][]> = {}): Promise<void> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name, version)
    r.onupgradeneeded = () => build(r.result)
    r.onsuccess = () => {
      const db = r.result
      try {
        const names = Object.keys(rows)
        if (!names.length) {
          db.close()
          res()
          return
        }
        const tx = db.transaction(names, 'readwrite')
        for (const [sn, list] of Object.entries(rows)) {
          const os = tx.objectStore(sn)
          for (const [k, v] of list) {
            if (os.keyPath == null) os.put(v, k)
            else os.put(v)
          }
        }
        tx.oncomplete = () => {
          db.close()
          res()
        }
        tx.onerror = () => {
          db.close()
          rej(tx.error)
        }
      } catch (e) {
        db.close()
        rej(e)
      }
    }
    r.onerror = () => rej(r.error)
  })

const mkSkeudLike = (name: string, withIndexes: boolean, versionRow: unknown): Promise<void> =>
  mkRaw(
    name,
    2,
    (db) => {
      const imgs = db.createObjectStore('images', { keyPath: 'id' })
      if (withIndexes) {
        imgs.createIndex('createdAt', 'createdAt')
        imgs.createIndex('name', 'name')
      }
      db.createObjectStore('kv', { keyPath: 'id' })
      const ver = db.createObjectStore('versions', { keyPath: 'id' })
      if (withIndexes) {
        ver.createIndex('imageId', 'imageId')
        ver.createIndex('at', 'at')
      }
    },
    {
      images: [['img1', { id: 'img1', name: 'photo.png', createdAt: 1, blob: new Uint8Array([1, 2, 3]) }]],
      kv: [['k', { id: 'k', value: 1 }]],
      versions: [['v1', versionRow]]
    }
  )

const mkZip = (version: number, ls: Record<string, string>, idb: unknown): Promise<Blob> =>
  zipFiles([
    { name: 'manifest.json', data: JSON.stringify({ format: BACKUP_FORMAT, version, createdAt: 1, kind: 'global', settingsComplete: true }) },
    { name: 'localStorage.json', data: JSON.stringify(ls) },
    { name: 'idb.json', data: JSON.stringify(idb) }
  ])

const skeudV3Dump = (): unknown => ({
  'skouar-skeud': {
    version: 2,
    stores: {
      images: {
        keyPath: 'id',
        autoIncrement: false,
        indexes: {
          createdAt: { name: 'createdAt', keyPath: 'createdAt', unique: false, multiEntry: false },
          name: { name: 'name', keyPath: 'name', unique: false, multiEntry: false }
        },
        records: [['img1', { id: 'img1', name: 'photo.png', createdAt: 1, blob: { __u8: true, b64: 'AQID' } }]]
      },
      kv: { keyPath: 'id', autoIncrement: false, indexes: {}, records: [] },
      versions: {
        keyPath: 'id',
        autoIncrement: false,
        indexes: {
          imageId: { name: 'imageId', keyPath: 'imageId', unique: false, multiEntry: false },
          at: { name: 'at', keyPath: 'at', unique: false, multiEntry: false }
        },
        records: [['v1', { id: 'v1', imageId: 'img1', at: 123, label: 'avant' }]]
      }
    }
  }
})

describe('Point 1a — schéma IDB complet restauré, réparation non destructive, compat ZIP v2', () => {
  it('profil neuf : le ZIP v3 est restauré AVEC les index, requête indexée réelle sur versions.imageId', async () => {
    await mkSkeudLike('skouar-skeud', true, { id: 'v1', imageId: 'img1', at: 123, label: 'avant', state: {} })
    localStorage.setItem('skouar:theme', 'dark')
    const zip = await exportBackup()
    await dropDb('skouar-skeud')
    localStorage.clear()

    const plan = await planRestore(zip)
    expect(plan.dbs.map((d) => d.name)).toContain('skouar-skeud')
    const report = await executeRestore(plan)
    expect(report.dbs.find((d) => d.name === 'skouar-skeud')?.state).toBe('restored')

    const info = await storeInfo('skouar-skeud', 'versions')
    expect(info.version).toBeGreaterThanOrEqual(2)
    expect(info.stores.sort()).toEqual(['images', 'kv', 'versions'])
    expect(info.indexes.sort()).toEqual(['at', 'imageId'])
    const imgs = await storeInfo('skouar-skeud', 'images')
    expect(imgs.indexes.sort()).toEqual(['createdAt', 'name'])

    const viaIndex = (await indexGet('skouar-skeud', 'versions', 'imageId', 'img1')) as { label: string; id: string }
    expect(viaIndex.label).toBe('avant')
    const viaAt = (await indexGet('skouar-skeud', 'versions', 'at', 123)) as { id: string }
    expect(viaAt.id).toBe('v1')
    const imgRows = (await readAll('skouar-skeud', 'images')) as { blob: unknown }[]
    expect(ArrayBuffer.isView(imgRows[0].blob)).toBe(true)
    expect(Array.from(imgRows[0].blob as Uint8Array)).toEqual([1, 2, 3])
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
  })

  it('profil déjà restauré sans index : ensureDbIndexes répare sans toucher aux données', async () => {
    await mkRaw('test-repair', 2, (db) => db.createObjectStore('versions', { keyPath: 'id' }), {
      versions: [['v1', { id: 'v1', imageId: 'img1', at: 5, label: 'conservé' }]]
    })
    const d = new Dexie('test-repair')
    d.version(2).stores({ versions: 'id, imageId, at' })
    await ensureDbIndexes(d)
    const info = await storeInfo('test-repair', 'versions')
    expect(info.version).toBeGreaterThan(2)
    expect(info.indexes.sort()).toEqual(['at', 'imageId'])
    const row = (await indexGet('test-repair', 'versions', 'imageId', 'img1')) as { label: string }
    expect(row.label).toBe('conservé')
  })

  it('profil déjà restauré sans index : le chargement du store Skeud répare skouar-skeud (createAppDb → ensureDbIndexes)', async () => {
    await mkSkeudLike('skouar-skeud', false, { id: 'v9', imageId: 'img1', at: 9, label: 'profil ancien', state: {} })
    const before = await storeInfo('skouar-skeud', 'versions')
    expect(before.indexes).toEqual([])
    vi.resetModules()
    await import('../src/apps/skeud/store')
    const repaired = await until(async () => (await storeInfo('skouar-skeud', 'versions')).indexes.includes('imageId'))
    expect(repaired).toBe(true)
    const info = await storeInfo('skouar-skeud', 'versions')
    expect(info.indexes.sort()).toEqual(['at', 'imageId'])
    const row = (await indexGet('skouar-skeud', 'versions', 'imageId', 'img1')) as { label: string }
    expect(row.label).toBe('profil ancien')
  })

  it('ZIP v2 sans métadonnées d’index : repli sur le schéma Dexie de l’app (stores + index recréés, version relevée)', async () => {
    const zip = await mkZip(2, { 'skouar:theme': 'light' }, {
      'skouar-skeud': {
        version: 1,
        stores: {
          versions: { keyPath: 'id', autoIncrement: false, records: [['v1', { id: 'v1', imageId: 'img1', at: 42, label: 'v2zip' }]] }
        }
      }
    })
    const plan = await planRestore(zip)
    expect(plan.manifest.version).toBe(2)
    const report = await executeRestore(plan)
    expect(report.dbs.find((d) => d.name === 'skouar-skeud')?.state).toBe('restored')

    const info = await storeInfo('skouar-skeud', 'versions')
    expect(info.version).toBeGreaterThanOrEqual(2)
    expect(info.stores.sort()).toEqual(['images', 'kv', 'versions'])
    expect(info.indexes.sort()).toEqual(['at', 'imageId'])
    const row = (await indexGet('skouar-skeud', 'versions', 'imageId', 'img1')) as { label: string }
    expect(row.label).toBe('v2zip')
    const imgs = await storeInfo('skouar-skeud', 'images')
    expect(imgs.indexes.sort()).toEqual(['createdAt', 'name'])
    expect(localStorage.getItem('skouar:theme')).toBe('light')
  })

  it('restauration v3 planifiée puis exécutée : le plan décodé (prepared) est identique à l’exécution', async () => {
    const zip = await mkZip(BACKUP_VERSION, {}, skeudV3Dump())
    const plan = await planRestore(zip)
    const prep = plan.prepared['skouar-skeud'].versions
    expect(prep.records).toHaveLength(1)
    const imgs = plan.prepared['skouar-skeud'].images
    expect(ArrayBuffer.isView(imgs.records[0][1] && (imgs.records[0][1] as { blob: unknown }).blob)).toBe(true)
    await executeRestore(plan)
    const row = (await indexGet('skouar-skeud', 'versions', 'imageId', 'img1')) as { label: string }
    expect(row.label).toBe('avant')
  })
})

describe('Point 1b — décodage/validation AVANT toute écriture', () => {
  it('structure valide mais binaire invalide (b64 corrompu) : refusé à la planification, réglages et bases intacts', async () => {
    localStorage.setItem('skouar:keep', 'oui')
    await mkRaw('skouar-old', 1, (db) => db.createObjectStore('kv'), { kv: [['k1', 'avant']] })
    const bad = await mkZip(BACKUP_VERSION, { 'skouar:theme': 'light' }, {
      'skouar-old': {
        version: 1,
        stores: {
          kv: { keyPath: null, autoIncrement: false, records: [['k1', { __u8: true, b64: '###pas-base64###' }]] }
        }
      }
    })
    await expect(planRestore(bad)).rejects.toThrow(/avant toute écriture/)
    expect(localStorage.getItem('skouar:keep')).toBe('oui')
    expect(localStorage.getItem('skouar:theme')).toBeNull()
    expect(await readAll('skouar-old', 'kv')).toEqual(['avant'])
  })

  it('témoin : même archive avec un b64 valide passe la planification', async () => {
    const ok = await mkZip(BACKUP_VERSION, {}, {
      'skouar-old': { version: 1, stores: { kv: { keyPath: null, autoIncrement: false, records: [['k1', { __u8: true, b64: 'aGVsbG8=' }]] } } }
    })
    const plan = await planRestore(ok)
    expect(plan.prepared['skouar-old'].kv.records[0][1]).toBeInstanceOf(Uint8Array)
    expect(Array.from(plan.prepared['skouar-old'].kv.records[0][1] as Uint8Array)).toEqual([104, 101, 108, 108, 111])
  })

  it('signature : stable pour la même archive, change si le contenu des données change', async () => {
    const z1 = await mkZip(BACKUP_VERSION, {}, { 'skouar-old': { version: 1, stores: { kv: { keyPath: null, autoIncrement: false, records: [['k', 'aaa']] } } } })
    const z2 = await mkZip(BACKUP_VERSION, {}, { 'skouar-old': { version: 1, stores: { kv: { keyPath: null, autoIncrement: false, records: [['k', 'bbb']] } } } })
    const p1a = await planRestore(z1)
    const p1b = await planRestore(z1)
    const p2 = await planRestore(z2)
    expect(p1a.signature).toBe(p1b.signature)
    expect(p1a.signature).not.toBe(p2.signature)
  })
})

describe('Point 1c — ZIP de secours volumineux (repli téléchargement)', () => {
  it('snapshotBeforeImport rebascule en download et le ZIP capturé se réimporte par le parcours standard', async () => {
    const gros = Array.from({ length: 2_700_000 }, (_, i) => String.fromCharCode(65 + (i % 26))).join('')
    localStorage.setItem('skouar:gros', gros)
    localStorage.setItem('skouar:theme', 'dark')
    const how = await snapshotBeforeImport()
    expect(how).toBe('download')
    expect(dlNames[0]).toMatch(/^skouar-avant-import-.*\.zip$/)
    expect(dlBlobs).toHaveLength(1)

    localStorage.clear()
    const plan = await planRestore(dlBlobs[0])
    expect(plan.manifest.kind).toBe('pre-import')
    const report = await executeRestore(plan)
    expect(report.dbs).toEqual([])
    expect(localStorage.getItem('skouar:gros')).toBe(gros)
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
  })
})
