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

import { zipFiles } from '../src/shared/zip'
import { snapshotBeforeImport, listSnapshots, BACKUP_FORMAT, BACKUP_VERSION, SNAPSHOT_PREFIX } from '../src/shared/backup'
import { createAppDb } from '../src/shared/db'

let dlNames: string[] = []
let dlBlobs: Blob[] = []
const origCreate = URL.createObjectURL?.bind(URL)
const origRevoke = URL.revokeObjectURL?.bind(URL)
const origAnchorClick = HTMLAnchorElement.prototype.click

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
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

import SettingsButton from '../src/shared/Settings'

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function renderSettings() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(SettingsButton, { appId: 'kod', appName: 'Kod' }))
  })
  await flush(React, 60)
  return { React, root, div }
}

const unmount = async (React: typeof import('react'), root: import('react-dom/client').Root, div: HTMLElement): Promise<void> => {
  await React.act(async () => {
    root.unmount()
  })
  div.remove()
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const openPanel = async (React: typeof import('react'), div: HTMLElement): Promise<void> => {
  await click(React, btn(div, 'Réglages')!)
  await flush(React, 80)
}

const fileInput = (div: HTMLElement): HTMLInputElement => div.querySelector('input[type="file"]') as HTMLInputElement

const feedFile = async (React: typeof import('react'), inp: HTMLInputElement, f: File): Promise<void> => {
  await React.act(async () => {
    Object.defineProperty(inp, 'files', { value: [f], configurable: true })
    inp.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await flush(React, 150)
}

const previewDialog = (div: HTMLElement): HTMLElement | null =>
  (Array.from(div.querySelectorAll('[role="dialog"]')).find((d) => (d.getAttribute('aria-label') ?? '').startsWith('Aperçu avant restauration')) ?? null) as HTMLElement | null

const dlDialog = (div: HTMLElement): HTMLElement | null =>
  (Array.from(div.querySelectorAll('[role="dialog"]')).find((d) => (d.getAttribute('aria-label') ?? '').includes('ZIP de secours')) ?? null) as HTMLElement | null

const waitFor = async (React: typeof import('react'), fn: () => unknown, timeoutMs = 9000): Promise<void> => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    let ok = false
    await React.act(async () => {
      ok = !!fn()
    })
    if (ok) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('waitFor: état attendu introuvable')
}

const mkZip = async (ls: Record<string, string>, idb: unknown): Promise<Blob> =>
  zipFiles([
    { name: 'manifest.json', data: JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: 1, kind: 'global', settingsComplete: true }) },
    { name: 'localStorage.json', data: JSON.stringify(ls) },
    { name: 'idb.json', data: JSON.stringify(idb) }
  ])

const readAll = (name: string, store: string): Promise<unknown[]> =>
  new Promise((res, rej) => {
    const r = indexedDB.open(name)
    r.onsuccess = () => {
      const db = r.result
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
    }
    r.onerror = () => rej(r.error)
  })

const dropDb = (name: string): Promise<void> =>
  new Promise((res) => {
    const r = indexedDB.deleteDatabase(name)
    r.onsuccess = () => res()
    r.onerror = () => res()
    r.onblocked = () => res()
    setTimeout(() => res(), 2000)
  })

const seedKod = async (): Promise<void> => {
  const db = createAppDb('skouar-kod', [{ version: 1, stores: { kv: 'id', items: 'id' } }])
  await db.table('items').put({ id: 'a1', name: 'AVANT' })
  localStorage.setItem('skouar:theme', 'dark')
  localStorage.setItem('skouar:kod:vue', 'liste')
}

const archiveKod = (): Promise<Blob> =>
  mkZip({ 'skouar:theme': 'light', 'skouar:kod:vue': 'liste', 'skouar:neuf': '1' }, {
    'skouar-kod': { version: 1, stores: { kv: { keyPath: 'id', autoIncrement: false, records: [] }, items: { keyPath: 'id', autoIncrement: false, records: [['a1', { id: 'a1', name: 'APRÈS' }]] } } }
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

describe('Réglages — sauvegardes et restauration (smoke UI)', () => {
  it('aperçu de l’import puis Annuler : aucune donnée modifiée', async () => {
    await seedKod()
    const { React, root, div } = await renderSettings()
    await openPanel(React, div)
    const zip = await archiveKod()
    await feedFile(React, fileInput(div), new File([zip], 'sauvegarde.zip', { type: 'application/zip' }))
    const dlg = previewDialog(div)
    expect(dlg).toBeTruthy()
    expect(dlg!.textContent).toContain('remplacer')
    expect(dlg!.textContent).toContain('Kod')
    expect(dlg!.textContent).toContain('1 enregistrement(s)')
    await click(React, btn(dlg!, 'Annuler la restauration (aucune modification)')!)
    await flush(React, 60)
    expect(previewDialog(div)).toBeNull()
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
    expect(localStorage.getItem('skouar:neuf')).toBeNull()
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('AVANT')
    await unmount(React, root, div)
  })

  it('Confirmer applique exactement les changements annoncés + copie de secours créée et listée', async () => {
    await seedKod()
    const { React, root, div } = await renderSettings()
    await openPanel(React, div)
    const zip = await archiveKod()
    await feedFile(React, fileInput(div), new File([zip], 'sauvegarde.zip', { type: 'application/zip' }))
    const dlg = previewDialog(div)!
    await click(React, btn(dlg, 'Confirmer la restauration')!)
    await flush(React, 250)
    expect(localStorage.getItem('skouar:theme')).toBe('light')
    expect(localStorage.getItem('skouar:neuf')).toBe('1')
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('APRÈS')
    const snaps = listSnapshots()
    expect(snaps.length).toBe(1)
    expect(snaps[0].kind).toBe('zip')
    expect(div.textContent).toContain('Sauvegardes et restauration')
    expect(btn(div, `Aperçu du snapshot du ${new Date(snaps[0].ts).toLocaleString('fr-FR')}`)).toBeTruthy()
    await unmount(React, root, div)
  })

  it('snapshot local listé puis restauré depuis l’interface (bouton Aperçu)', async () => {
    await seedKod()
    const how = await snapshotBeforeImport()
    expect(how).toBe('localStorage')
    const db = createAppDb('skouar-kod', [{ version: 1, stores: { kv: 'id', items: 'id' } }])
    await db.table('items').put({ id: 'a1', name: 'MODIFIÉ' })
    localStorage.setItem('skouar:theme', 'solarized')
    const { React, root, div } = await renderSettings()
    await openPanel(React, div)
    const snap = listSnapshots()[0]
    const apBtn = btn(div, `Aperçu du snapshot du ${new Date(snap.ts).toLocaleString('fr-FR')}`)
    expect(apBtn).toBeTruthy()
    await click(React, apBtn!)
    await flush(React, 120)
    const dlg = previewDialog(div)!
    expect(dlg.getAttribute('aria-label')).toContain('snapshot local')
    expect(dlg.textContent).toContain('remplacer')
    await click(React, btn(dlg, 'Confirmer la restauration')!)
    await flush(React, 250)
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('AVANT')
    await unmount(React, root, div)
  })

  it('grosse sauvegarde téléchargée (ZIP) : porte de confirmation, puis le ZIP se réimporte via le parcours standard', async () => {
    const gros = Array.from({ length: 2_700_000 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 58))).join('')
    localStorage.setItem('skouar:gros', gros)
    await seedKod()
    const { React, root, div } = await renderSettings()
    await openPanel(React, div)
    const zip = await archiveKod()
    await feedFile(React, fileInput(div), new File([zip], 'sauvegarde.zip', { type: 'application/zip' }))
    const dlg = previewDialog(div)!
    await click(React, btn(dlg, 'Confirmer la restauration')!)
    await waitFor(React, () => dlDialog(div))
    expect(dlNames.length).toBe(1)
    expect(dlNames[0]).toMatch(/^skouar-avant-import-.*\.zip$/)
    expect(dlBlobs.length).toBe(1)
    const dl = dlDialog(div)!
    expect(dl.textContent).toContain('skouar-avant-import')
    await click(React, btn(dl, 'Confirmer que le ZIP de secours est conservé, puis continuer la restauration')!)
    await waitFor(React, () => localStorage.getItem('skouar:theme') === 'light')
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('APRÈS')
    await unmount(React, root, div)

    localStorage.removeItem('skouar:gros')
    localStorage.setItem('skouar:theme', 'solarized')
    await dropDb('skouar-kod')
    const r2 = await renderSettings()
    await openPanel(r2.React, r2.div)
    await feedFile(r2.React, fileInput(r2.div), new File([dlBlobs[0]], 'skouar-avant-import.zip', { type: 'application/zip' }))
    const dlg2 = previewDialog(r2.div)
    expect(dlg2).toBeTruthy()
    await click(r2.React, btn(dlg2!, 'Confirmer la restauration')!)
    await waitFor(r2.React, () => localStorage.getItem('skouar:gros') === gros)
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('AVANT')
    await unmount(r2.React, r2.root, r2.div)
  })

  it('ZIP de secours volumineux puis ANNULÉ sans confirmation : aucune donnée modifiée', async () => {
    const gros = Array.from({ length: 2_700_000 }, (_, i) => String.fromCharCode(65 + (i % 26))).join('')
    localStorage.setItem('skouar:gros', gros)
    await seedKod()
    const { React, root, div } = await renderSettings()
    await openPanel(React, div)
    const zip = await archiveKod()
    await feedFile(React, fileInput(div), new File([zip], 'sauvegarde.zip', { type: 'application/zip' }))
    const dlg = previewDialog(div)!
    await click(React, btn(dlg, 'Confirmer la restauration')!)
    await waitFor(React, () => dlDialog(div))
    expect(dlNames.length).toBe(1)
    expect(dlNames[0]).toMatch(/^skouar-avant-import-.*\.zip$/)
    await click(React, btn(dlDialog(div)!, 'Annuler la restauration, données intactes')!)
    await waitFor(React, () => !previewDialog(div) && !dlDialog(div))
    expect(localStorage.getItem('skouar:gros')).toBe(gros)
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
    expect(localStorage.getItem('skouar:neuf')).toBeNull()
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('AVANT')
    await unmount(React, root, div)
  })

  it('copie de secours impossible → la restauration ne démarre pas, données intactes', async () => {
    await seedKod()
    const { React, root, div } = await renderSettings()
    await openPanel(React, div)
    const zip = await archiveKod()
    await feedFile(React, fileInput(div), new File([zip], 'sauvegarde.zip', { type: 'application/zip' }))
    const dlg = previewDialog(div)!
    vi.spyOn(indexedDB, 'databases').mockRejectedValue(new Error('boom'))
    await click(React, btn(dlg, 'Confirmer la restauration')!)
    await flush(React, 200)
    expect(previewDialog(div)).toBeNull()
    expect(localStorage.getItem('skouar:theme')).toBe('dark')
    expect(localStorage.getItem('skouar:neuf')).toBeNull()
    expect(((await readAll('skouar-kod', 'items'))[0] as { name: string }).name).toBe('AVANT')
    expect(Object.keys(localStorage).some((k) => k.startsWith(SNAPSHOT_PREFIX))).toBe(false)
    await unmount(React, root, div)
  })
})
