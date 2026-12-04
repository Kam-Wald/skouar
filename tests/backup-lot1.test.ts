// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest'
import { Blob as NodeBlob } from 'node:buffer'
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

import { zipFiles, unzipFiles, entryText } from '../src/shared/zip'
import {
  exportBackup,
  exportAppBackup,
  importBackup,
  planRestore,
  executeRestore,
  snapshotBeforeImport,
  listSnapshots,
  restoreSnapshot,
  parseBackup,
  isBackupKey,
  isRecoveryKey,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  SNAPSHOT_PREFIX,
  type ParsedBackup
} from '../src/shared/backup'
import { deleteDatabaseSafe, isDeletePending } from '../src/shared/db'

const readAsText = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = () => rej(r.error)
    r.readAsText(b)
  })

const mkDb = (name: string, version: number, stores: Record<string, string | null>, rows: Record<string, [IDBValidKey, unknown][]>): Promise<void> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name, version)
    r.onupgradeneeded = () => {
      for (const [sn, kp] of Object.entries(stores)) r.result.createObjectStore(sn, kp == null ? {} : { keyPath: kp })
    }
    r.onsuccess = () => {
      try {
        const db = r.result
        const tx = db.transaction(Object.keys(stores), 'readwrite')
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
        rej(e)
      }
    }
    r.onerror = () => rej(r.error)
  })

const readAll = (name: string, store: string): Promise<unknown[]> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name)
    r.onblocked = () => rej(new Error('open bloqué'))
    r.onsuccess = () => {
      const db = r.result
      try {
        if (!db.objectStoreNames.contains(store)) {
          db.close()
          res([])
          return
        }
        const tx = db.transaction(store, 'readonly')
        const q = tx.objectStore(store).getAll()
        q.onsuccess = () => {
          db.close()
          res(q.result)
        }
        q.onerror = () => {
          db.close()
          rej(q.error)
        }
      } catch (e) {
        db.close()
        rej(e)
      }
    }
    r.onerror = () => rej(r.error)
  })

const readAllVia = (conn: IDBDatabase, store: string): Promise<unknown[]> =>
  new Promise((res, rej) => {
    if (!conn.objectStoreNames.contains(store)) return res([])
    const tx = conn.transaction(store, 'readonly')
    const q = tx.objectStore(store).getAll()
    q.onsuccess = () => res(q.result)
    q.onerror = () => rej(q.error)
  })

const dropDb = (name: string): Promise<void> =>
  new Promise((res) => {
    const r = indexedDB.deleteDatabase(name)
    r.onsuccess = () => res()
    r.onerror = () => res()
    r.onblocked = () => res()
    setTimeout(() => res(), 2000)
  })

const openRawConn = (name: string): Promise<IDBDatabase> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name)
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })

let dlNames: string[] = []
let dlBlobs: Blob[] = []
const origCreate = URL.createObjectURL?.bind(URL)
const origRevoke = URL.revokeObjectURL?.bind(URL)
const origAnchorClick = HTMLAnchorElement.prototype.click

let realBlob: typeof Blob

beforeAll(() => {
  realBlob = globalThis.Blob
  ;(globalThis as { Blob: typeof Blob }).Blob = NodeBlob as unknown as typeof Blob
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
  ;(globalThis as { Blob: typeof Blob }).Blob = realBlob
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

it('restaure une sauvegarde Marge sans écraser les autres applications ni les réglages communs', async () => {
  await mkDb('skouar-marge', 1, { docs: 'id' }, { docs: [['d1', { id: 'd1', title: 'contrat' }]] })
  await mkDb('skouar-skeud', 1, { images: 'id' }, { images: [['i1', { id: 'i1', name: 'photo.png' }]] })
  localStorage.setItem('skouar:marge:color', 'yellow')
  localStorage.setItem('skouar:settings', JSON.stringify({ apps: { marge: { zoom: 2 }, skeud: { zoom: 3 } } }))
  localStorage.setItem('skouar:sidebarW', '300')

  const zip = await exportAppBackup('marge')
  const parsed = await parseBackup(zip)
  expect(parsed.manifest).toMatchObject({ kind: 'app', appId: 'marge', settingsComplete: false })
  expect(Object.keys(parsed.idb)).toEqual(['skouar-marge'])
  expect(JSON.parse(parsed.localStorage['skouar:settings'])).toEqual({ apps: { marge: { zoom: 2 } } })
  expect(parsed.localStorage['skouar:sidebarW']).toBeUndefined()

  await dropDb('skouar-marge')
  localStorage.setItem('skouar:settings', JSON.stringify({ apps: { marge: { zoom: 1 }, skeud: { zoom: 4 } } }))
  localStorage.setItem('skouar:sidebarW', '255')
  const plan = await planRestore(zip)
  expect(plan.settings.remove).toEqual([])
  await executeRestore(plan)
  expect(localStorage.getItem('skouar:sidebarW')).toBe('255')
  expect(localStorage.getItem('skouar:marge:color')).toBe('yellow')
  expect(JSON.parse(localStorage.getItem('skouar:settings')!)).toEqual({ apps: { marge: { zoom: 2 }, skeud: { zoom: 4 } } })
  expect(await readAll('skouar-marge', 'docs')).toEqual([{ id: 'd1', title: 'contrat' }])
  expect(await readAll('skouar-skeud', 'images')).toEqual([{ id: 'i1', name: 'photo.png' }])
})

describe('Lot 1 — binaires préservés (Skeud Uint8Array, Marge ArrayBuffer, Racine Blob)', () => {
  it('aller-retour global : octets et types restaurés, annotations conservées', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 0, 255, 1, 2])
    const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]).buffer as ArrayBuffer
    await mkDb('skouar-skeud', 1, { images: 'id', raw: null }, { images: [['i1', { id: 'i1', name: 'photo.png', blob: png, orig: png }]], raw: [['bin1', new Uint8Array([9, 8, 7])]] })
    await mkDb('skouar-marge', 1, { docs: 'id' }, { docs: [['d1', { id: 'd1', title: 'contrat', data: pdf, annots: [{ page: 1, x: 10, y: 20, text: 'signé ici' }] }]] })
    await mkDb('skouar-racine', 1, { files: 'id' }, { files: [['f1', { id: 'f1', name: 'ordonnance.pdf', blob: new Blob(['%PDF-fake'], { type: 'application/pdf' }) }]] })
    localStorage.setItem('skouar:sidebarW', '300')
    localStorage.setItem('skouar:settings', JSON.stringify({ apps: { kod: { theme: 'dark' } } }))
    localStorage.setItem(`${SNAPSHOT_PREFIX}999`, 'snap-ancien')

    const zip = await exportBackup()
    const entries = await unzipFiles(zip)
    const manifest = JSON.parse(entryText(entries.find((e) => e.name === 'manifest.json')!))
    expect(manifest.format).toBe(BACKUP_FORMAT)
    expect(manifest.version).toBe(BACKUP_VERSION)
    expect(manifest.settingsComplete).toBe(true)

    for (const n of ['skouar-skeud', 'skouar-marge', 'skouar-racine']) await dropDb(n)
    localStorage.clear()

    const r = await importBackup(zip)
    expect(r.dbs).toBe(3)
    expect(r.ls).toBe(2)

    const imgs = (await readAll('skouar-skeud', 'images')) as { blob: unknown }[]
    expect(ArrayBuffer.isView(imgs[0].blob)).toBe(true)
    expect((imgs[0].blob as object).constructor.name).toBe('Uint8Array')
    expect(Array.from(imgs[0].blob as Uint8Array)).toEqual([137, 80, 78, 71, 0, 255, 1, 2])

    const raws = (await readAll('skouar-skeud', 'raw')) as unknown[]
    expect(ArrayBuffer.isView(raws[0])).toBe(true)
    expect(Array.from(raws[0] as Uint8Array)).toEqual([9, 8, 7])

    const docs = (await readAll('skouar-marge', 'docs')) as { data: unknown; annots: unknown[] }[]
    expect(Object.prototype.toString.call(docs[0].data)).toBe('[object ArrayBuffer]')
    expect(Array.from(new Uint8Array(docs[0].data as ArrayBuffer))).toEqual([37, 80, 68, 70, 45, 49, 46, 52])
    expect(docs[0].annots).toEqual([{ page: 1, x: 10, y: 20, text: 'signé ici' }])

    const files = (await readAll('skouar-racine', 'files')) as { blob: Blob }[]
    expect(Object.prototype.toString.call(files[0].blob)).toBe('[object Blob]')
    expect(typeof files[0].blob.arrayBuffer).toBe('function')
    expect(files[0].blob.type).toBe('application/pdf')
    expect(await files[0].blob.text()).toBe('%PDF-fake')

    expect(localStorage.getItem('skouar:sidebarW')).toBe('300')
    expect(localStorage.getItem('skouar:settings')).toContain('dark')
  })
})

describe('Lot 1 — formats : v2 versionné, v1 relu, archives incompatibles signalées', () => {
  it('archive v1 (sans manifest, idb plat) : lue en fusion, Uint8Array dégradé récupéré', async () => {
    await mkDb('skouar-old', 1, { kv: null, bin: null }, { kv: [['k1', 'avant']], bin: [['x', 'OLD-BIN']] })
    localStorage.setItem('skouar:keep', 'oui')
    const legacyZip = await zipFiles([
      { name: 'localStorage.json', data: JSON.stringify({ 'skouar:legacy': 'valeur' }) },
      {
        name: 'idb.json',
        data: JSON.stringify({
          'skouar-old': {
            kv: { keyPath: null, autoIncrement: false, records: [['k1', { 0: 65, 1: 66, 2: 67 }]] },
            bin: { keyPath: null, autoIncrement: false, records: [['x', { 0: 1, 1: 2 }]] }
          }
        })
      }
    ])
    const plan = await planRestore(legacyZip)
    expect(plan.manifest.version).toBe(1)
    expect(plan.settings.mode).toBe('merge')
    expect(plan.settings.remove).toEqual([])
    expect(plan.warnings.length).toBeGreaterThan(0)
    await executeRestore(plan)
    const rows = (await readAll('skouar-old', 'kv')) as unknown[]
    expect(ArrayBuffer.isView(rows[0])).toBe(true)
    expect(Array.from(rows[0] as Uint8Array)).toEqual([65, 66, 67])
    const bins = (await readAll('skouar-old', 'bin')) as unknown[]
    expect(ArrayBuffer.isView(bins[0])).toBe(true)
    expect(Array.from(bins[0] as Uint8Array)).toEqual([1, 2])
    expect(localStorage.getItem('skouar:legacy')).toBe('valeur')
    expect(localStorage.getItem('skouar:keep')).toBe('oui')
  })

  it('archive d’appli (format étranger) et ZIP corrompu : erreurs claires, rien d’écrit', async () => {
    localStorage.setItem('skouar:x', '1')
    const appZip = await zipFiles([{ name: 'manifest.json', data: JSON.stringify({ app: 'skouar-skeud', format: 'skouar-skeud-lib' }) }])
    await expect(parseBackup(appZip)).rejects.toThrow(/non reconnue/)
    await expect(parseBackup(new Blob([new Uint8Array([1, 2, 3])]))).rejects.toThrow(/ZIP illisible/)
    expect(localStorage.getItem('skouar:x')).toBe('1')
  })
})

describe('Lot 1 — plan de restauration : 4 cas de réglages', () => {
  const mkV2Zip = async (ls: Record<string, string>, idb: unknown): Promise<Blob> =>
    zipFiles([
      { name: 'manifest.json', data: JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: 1, kind: 'global', settingsComplete: true }) },
      { name: 'localStorage.json', data: JSON.stringify(ls) },
      { name: 'idb.json', data: JSON.stringify(idb) }
    ])

  it('archive complète : clé absente supprimée, clé de récupération conservée, plan sans écriture', async () => {
    localStorage.setItem('skouar:a', '1')
    localStorage.setItem('skouar:b', '2')
    localStorage.setItem(`${SNAPSHOT_PREFIX}42`, 'snap')
    await mkDb('skouar-t', 1, { t: null }, { t: [['old', 'OLD']] })
    const zip = await mkV2Zip({ 'skouar:a': '1', 'skouar:c': '3' }, { 'skouar-t': { version: 1, stores: { t: { keyPath: null, autoIncrement: false, records: [['new', 'NEW']] } } } })

    const plan = await planRestore(zip)
    expect(plan.settings.mode).toBe('replace')
    expect(plan.settings.add).toEqual(['skouar:c'])
    expect(plan.settings.remove).toEqual(['skouar:b'])
    expect(isRecoveryKey(`${SNAPSHOT_PREFIX}42`)).toBe(true)
    expect(isBackupKey(`${SNAPSHOT_PREFIX}42`)).toBe(false)
    // l'aperçu n'écrit rien
    expect(localStorage.getItem('skouar:b')).toBe('2')
    expect((await readAll('skouar-t', 't'))[0]).toBe('OLD')

    await executeRestore(plan)
    expect(localStorage.getItem('skouar:b')).toBeNull()
    expect(localStorage.getItem('skouar:c')).toBe('3')
    expect(localStorage.getItem(`${SNAPSHOT_PREFIX}42`)).toBe('snap')
    expect((await readAll('skouar-t', 't'))[0]).toBe('NEW')
  })

  it('archive invalide (idb illisible) : réglages et bases d’origine intacts', async () => {
    localStorage.setItem('skouar:a', '1')
    await mkDb('skouar-t', 1, { t: null }, { t: [['old', 'OLD']] })
    const bad = await mkV2Zip({ 'skouar:a': '9' }, { 'skouar-t': { version: 1, stores: { t: { keyPath: null, records: 'pas-un-tableau' } } } })
    await expect(planRestore(bad)).rejects.toThrow(/malformé/)
    expect(localStorage.getItem('skouar:a')).toBe('1')
    expect((await readAll('skouar-t', 't'))[0]).toBe('OLD')
  })
})

describe('Lot 1 — restauration en transaction (sans suppression) + interruption', () => {
  it('remplacement en transaction : données remplacées (pas fusionnées), table supplémentaire vidée', async () => {
    await mkDb('skouar-a', 1, { t: null }, { t: [['k', 'OLD']] })
    const zip = await exportBackupWith({ 'skouar-a': { version: 1, stores: { t: { keyPath: null, autoIncrement: false, records: [['k', 'NEW']] } } } })
    // la base courante gagne une table 'extra' (schéma v2) remplie de données parasites
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('skouar-a', 2)
      r.onupgradeneeded = () => r.result.createObjectStore('extra', { keyPath: 'id' })
      r.onsuccess = () => {
        const db = r.result
        const tx = db.transaction('extra', 'readwrite')
        tx.objectStore('extra').put({ id: 'junk' })
        tx.oncomplete = () => {
          db.close()
          res()
        }
      }
      r.onerror = () => rej(r.error)
    })
    await importBackup(zip)
    expect((await readAll('skouar-a', 't'))[0]).toBe('NEW')
    expect(await readAll('skouar-a', 'extra')).toEqual([])
  })

  it('interruption sur une base bloquée : rapport partiel, base bloquée intacte, copie de secours signalée', async () => {
    await mkDb('skouar-a', 1, { t: null }, { t: [['a', 'OLD-A']] })
    await mkDb('skouar-b', 1, { t: null }, { t: [['b', 'OLD-B']] })
    // archive : a en keyPath 'id' (compatible), b en keyPath 'name' (incompatible -> voie suppression)
    const zip = await zipFiles([
      { name: 'manifest.json', data: JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: 1, kind: 'global', settingsComplete: true }) },
      { name: 'localStorage.json', data: JSON.stringify({ 'skouar:test': 'v2' }) },
      {
        name: 'idb.json',
        data: JSON.stringify({
          'skouar-a': { version: 1, stores: { t: { keyPath: null, autoIncrement: false, records: [['a', 'NEW-A']] } } },
          'skouar-b': { version: 1, stores: { t: { keyPath: 'name', autoIncrement: false, records: [['b', 'NEW-B']] } } }
        })
      }
    ])
    const plan = await planRestore(zip)
    // onglet « bloquant » : connexion raw ouverte sur skouar-b (on la garde ouverte pendant les assertions)
    const conn = await openRawConn('skouar-b')
    let err: unknown
    try {
      await executeRestore(plan, { deleteTimeoutMs: 300 })
    } catch (e) {
      err = e
    }
    expect(err).toBeTruthy()
    expect((err as Error).message).toMatch(/partielle/)
    expect((err as Error).message).toMatch(/skouar-a/)
    expect((err as Error).message).toMatch(/copie de secours/i)
    expect((await readAll('skouar-a', 't'))[0]).toBe('NEW-A')
    expect((await readAllVia(conn, 't'))[0]).toBe('OLD-B')
    expect(localStorage.getItem('skouar:test')).toBe('v2')
    conn.close()
    await new Promise((r) => setTimeout(r, 200))
    expect(isDeletePending('skouar-b')).toBe(false)
  })
})

async function exportBackupWith(idb: unknown): Promise<Blob> {
  return zipFiles([
    { name: 'manifest.json', data: JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: 1, kind: 'global', settingsComplete: true }) },
    { name: 'localStorage.json', data: JSON.stringify({}) },
    { name: 'idb.json', data: JSON.stringify(idb) }
  ])
}

describe('Lot 1 — deleteDatabaseSafe : 5 cas', () => {
  it('succès immédiat', async () => {
    await mkDb('skouar-x', 1, { t: null }, { t: [['a', 1]] })
    const h = deleteDatabaseSafe('skouar-x', 500)
    expect(await h.promise).toBe('deleted')
    expect(h.wasBlocked()).toBe(false)
  })

  it('blocage résolu avant le délai -> deleted', async () => {
    await mkDb('skouar-y', 1, { t: null }, { t: [['a', 1]] })
    const conn = await openRawConn('skouar-y')
    const h = deleteDatabaseSafe('skouar-y', 2000)
    await new Promise((r) => setTimeout(r, 150))
    expect(isDeletePending('skouar-y')).toBe(true)
    conn.close()
    expect(await h.promise).toBe('deleted')
    expect(h.wasBlocked()).toBe(true)
    expect(isDeletePending('skouar-y')).toBe(false)
  })

  it('succès tardif après expiration -> pending puis onSettled(deleted)', async () => {
    await mkDb('skouar-z', 1, { t: null }, { t: [['a', 1]] })
    const conn = await openRawConn('skouar-z')
    const h = deleteDatabaseSafe('skouar-z', 250)
    const settled: string[] = []
    h.onSettled((s) => settled.push(s))
    expect(await h.promise).toBe('pending')
    expect(h.wasBlocked()).toBe(true)
    await new Promise((r) => setTimeout(r, 450))
    conn.close()
    await new Promise((r) => setTimeout(r, 150))
    expect(settled).toEqual(['deleted'])
    expect(isDeletePending('skouar-z')).toBe(false)
  })

  it('échec réel (onerror) -> failed', async () => {
    await mkDb('skouar-f', 1, { t: null }, { t: [['a', 1]] })
    const conn = await openRawConn('skouar-f')
    const orig = indexedDB.deleteDatabase.bind(indexedDB)
    vi.spyOn(indexedDB, 'deleteDatabase').mockImplementation(() => {
      const req = orig('skouar-f')
      setTimeout(() => {
        if (req.onerror) req.onerror(new Event('error') as never)
      }, 10)
      return req
    })
    const h = deleteDatabaseSafe('skouar-f', 1000)
    expect(await h.promise).toBe('failed')
    conn.close()
  })

  it('double clic : une seule demande pour la même base', async () => {
    await mkDb('skouar-d', 1, { t: null }, { t: [['a', 1]] })
    const conn = await openRawConn('skouar-d')
    const spy = vi.spyOn(indexedDB, 'deleteDatabase')
    const h1 = deleteDatabaseSafe('skouar-d', 300)
    const h2 = deleteDatabaseSafe('skouar-d', 300)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(await h1.promise).toBe('pending')
    expect(await h2.promise).toBe('pending')
    const settled: string[] = []
    h2.onSettled((s) => settled.push(s))
    conn.close()
    await new Promise((r) => setTimeout(r, 150))
    expect(settled).toEqual(['deleted'])
  })
})

describe('Lot 1 — snapshots de secours (localStorage b64 / téléchargement)', () => {
  it('sous le seuil : stocké en localStorage (zip b64), listé, restaurable', async () => {
    await mkDb('skouar-s', 1, { t: null }, { t: [['k', 'SNAP']] })
    localStorage.setItem('skouar:snaptest', 'avant')
    const how = await snapshotBeforeImport()
    expect(how).toBe('localStorage')
    const snaps = listSnapshots()
    expect(snaps.length).toBe(1)
    expect(snaps[0].kind).toBe('zip')
    const key = snaps[0].key
    const v = localStorage.getItem(key)!
    expect(v.startsWith('{')).toBe(false)

    await dropDb('skouar-s')
    localStorage.removeItem('skouar:snaptest')
    await restoreSnapshot(key)
    expect(localStorage.getItem('skouar:snaptest')).toBe('avant')
    expect((await readAll('skouar-s', 't'))[0]).toBe('SNAP')
  })

  it('snapshot legacy (JSON brut) : listé « legacy », restaurable en fusion', async () => {
    localStorage.setItem('skouar:keepme', '1')
    localStorage.setItem(`${SNAPSHOT_PREFIX}111`, JSON.stringify({ localStorage: { 'skouar:legacykey': 'ok' }, idb: {} }))
    const snaps = listSnapshots()
    expect(snaps[0].kind).toBe('legacy')
    await restoreSnapshot(`${SNAPSHOT_PREFIX}111`)
    expect(localStorage.getItem('skouar:legacykey')).toBe('ok')
    expect(localStorage.getItem('skouar:keepme')).toBe('1')
  })

  it('au-dessus du seuil : téléchargement du même ZIP, réimportable par le parcours standard', async () => {
    const gros = Array.from({ length: 3_000_000 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 58))).join('')
    localStorage.setItem('skouar:gros', gros)
    const how = await snapshotBeforeImport()
    expect(how).toBe('download')
    expect(dlNames[0]).toMatch(/^skouar-avant-import-.*\.zip$/)
    expect(dlBlobs.length).toBe(1)
    localStorage.removeItem('skouar:gros')
    await importBackup(dlBlobs[0])
    expect(localStorage.getItem('skouar:gros')).toBe(gros)
  })

  it('quota plein (setItem échoue) : repli téléchargement, snapshots existants conservés', async () => {
    await mkDb('skouar-q', 1, { t: null }, { t: [['k', 'V']] })
    localStorage.setItem(`${SNAPSHOT_PREFIX}777`, 'ancien-snapshot')
    const origSet = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith(SNAPSHOT_PREFIX)) throw new DOMException('quota', 'QuotaExceededError')
      return origSet.call(this, k, v)
    })
    const how = await snapshotBeforeImport()
    expect(how).toBe('download')
    expect(dlNames.length).toBe(1)
    expect(localStorage.getItem(`${SNAPSHOT_PREFIX}777`)).toBe('ancien-snapshot')
  })
})
