// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { arrayBuffer?: unknown }).arrayBuffer) {
  ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
    const self = this
    return new Promise((res, rej) => {
      const fr = new FileReader()
      fr.onload = () => res(fr.result as ArrayBuffer)
      fr.onerror = () => rej(fr.error)
      fr.readAsArrayBuffer(self)
    })
  }
}
if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { stream?: unknown }).stream) {
  ;(Blob.prototype as unknown as { stream: () => ReadableStream }).stream = function (this: Blob) {
    const self = this
    return new ReadableStream({
      start(controller) {
        const fr = new FileReader()
        fr.onload = () => {
          controller.enqueue(new Uint8Array(fr.result as ArrayBuffer))
          controller.close()
        }
        fr.onerror = () => controller.error(fr.error)
        fr.readAsArrayBuffer(self)
      }
    })
  }
}

import { acquireEditLock } from '../src/apps/tres/tabLock'
import { newBoard, newDrawing, type Board, type BoardItem } from '../src/apps/tres/model'
import { addObject, commit, initHistory, lassoSelect, moveObjects, redo, undo, newStroke, HISTORY_LIMIT } from '../src/apps/tres/engine'
import { addItem, alignItems, distributeItems, hitItem, moveZ, topItemAt } from '../src/apps/tres/board'
import { saveBoard, saveDrawing, saveMedia, savePiste, saveProject } from '../src/apps/tres/store'
import { dumpAll, exportBackup, parseBackup } from '../src/shared/backup'

const setLocks = (lm: unknown): void => {
  Object.defineProperty(navigator, 'locks', { value: lm, configurable: true })
}

afterEach(() => {
  setLocks(undefined)
})

describe('Tres — TR5 : verrou d\u2019édition deux onglets (navigator.locks)', () => {
  it('sans LockManager (navigateur ancien) : édition autorisée', async () => {
    setLocks(undefined)
    const l = await acquireEditLock('p1')
    expect(l.granted).toBe(true)
    l.release()
  })

  it('verrou disponible : accordé, puis libéré par release()', async () => {
    let held = false
    setLocks({
      request: async (name: string, _opts: unknown, cb: (lock: { name: string } | null) => Promise<void> | void) => {
        if (held) return cb(null)
        held = true
        await cb({ name })
        held = false
      }
    })
    const l = await acquireEditLock('p1')
    expect(l.granted).toBe(true)
    expect(held).toBe(true)
    l.release()
    await new Promise((r) => setTimeout(r, 0))
    expect(held).toBe(false)
    const again = await acquireEditLock('p1')
    expect(again.granted).toBe(true)
    again.release()
  })

  it('verrou détenu par un autre onglet (ifAvailable) : refusé', async () => {
    setLocks({
      request: async (_name: string, opts: { ifAvailable?: boolean }, cb: (lock: null) => void) => {
        expect(opts.ifAvailable).toBe(true)
        cb(null)
      }
    })
    const l = await acquireEditLock('p1')
    expect(l.granted).toBe(false)
  })

  it('request qui lève : repli édition autorisée (pas de blocage)', async () => {
    setLocks({ request: () => Promise.reject(new Error('indisponible')) })
    const l = await acquireEditLock('p1')
    expect(l.granted).toBe(true)
  })
})

describe('Tres — TR5 : sauvegarde globale (skouar-tres dans l\u2019archive Skouar)', () => {
  it('dumpAll + exportBackup/parseBackup incluent projets, dessins, planches, pistes, médias et kv', async () => {
    const pid = 'tr5-proj'
    const did = 'tr5-draw'
    const bid = 'tr5-board'
    await saveProject({ id: pid, kind: 'board', name: 'Projet TR5', drawingIds: [did, bid], createdAt: 1, updatedAt: 2 })
    await saveDrawing(pid, newDrawing(did, 'Croquis TR5', 'l1'))
    const board: Board = { ...newBoard(bid, 'Planche TR5'), items: [] }
    await saveBoard(pid, board)
    await savePiste(pid, { id: 'piste1', name: 'Piste 1', drawingId: did, refItemIds: [], mediaIds: ['m1'], note: 'note', createdAt: 3 })
    await saveMedia(pid, { id: 'm1', name: 'img.png', mime: 'image/png', size: 3, blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }) })

    const dump = await dumpAll()
    const tres = dump.idb['skouar-tres']
    expect(tres).toBeTruthy()
    for (const t of ['kv', 'projects', 'drawings', 'boards', 'pistes', 'media']) {
      expect(tres.stores[t], `table ${t}`).toBeTruthy()
    }
    expect(tres.stores.projects.records).toHaveLength(1)
    expect(tres.stores.media.records).toHaveLength(1)

    const parsed = await parseBackup(await exportBackup())
    const tresParsed = parsed.idb['skouar-tres']
    expect(tresParsed).toBeTruthy()
    expect(tresParsed.stores.drawings.records).toHaveLength(1)
    expect(tresParsed.stores.boards.records).toHaveLength(1)
    expect(tresParsed.stores.pistes.records).toHaveLength(1)
    expect(tresParsed.stores.media.records).toHaveLength(1)
  })
})

describe('Tres — TR5 : tenue à l\u2019échelle (références CDC : 1000 traits / planche 100 objets)', () => {
  it('croquis de 1000 traits : lasso, undo/redo, déplacement global, hit-test — exacts et rapides', () => {
    let d = newDrawing('perf', 'Perf', 'l1')
    const ids: string[] = []
    for (let i = 0; i < 1000; i++) {
      const s = newStroke(`s${i}`, 'l1', '#111111', 4, 1, [
        { x: (i % 100) * 11, y: Math.floor(i / 100) * 11, p: 0.4 },
        { x: (i % 100) * 11 + 6, y: Math.floor(i / 100) * 11 + 6, p: 1 }
      ])
      d = addObject(d, s)
      ids.push(s.id)
    }
    expect(d.objects).toHaveLength(1000)

    const t0 = performance.now()
    const all = lassoSelect(d.objects, [
      { x: -50, y: -50 },
      { x: 2000, y: -50 },
      { x: 2000, y: 2000 },
      { x: -50, y: 2000 }
    ])
    expect(all).toHaveLength(1000)

    let h = initHistory(d)
    for (let i = 0; i < 60; i++) h = commit(h, moveObjects(h.present, [ids[i]], { x: i, y: 0 }))
    expect(h.past.length).toBeLessThanOrEqual(HISTORY_LIMIT)
    const orig59 = d.objects.find((o) => o.id === ids[59])!
    const u = undo(h)
    expect(u.present.objects.find((o) => o.id === ids[59])).toEqual(orig59)
    const r = redo(u)
    expect(r.present.objects.find((o) => o.id === ids[59])).toEqual(h.present.objects.find((o) => o.id === ids[59]))

    const moved = moveObjects(h.present, ids, { x: 5, y: 5 })
    expect(moved.objects).toHaveLength(1000)
    const first = moved.objects.find((o) => o.id === ids[0])!
    const origFirst = h.present.objects.find((o) => o.id === ids[0])!
    if (first.kind === 'stroke' && origFirst.kind === 'stroke') {
      expect(first.points[0].x).toBeCloseTo(origFirst.points[0].x + 5, 6)
      expect(first.points[0].y).toBeCloseTo(origFirst.points[0].y + 5, 6)
    } else {
      throw new Error('attendu : objet de type trait')
    }

    const hit = d.objects.find((o) => hitItem({ id: 'x', kind: 'note', x: 0, y: 0, w: 1100, h: 1100, rotation: 0, locked: false, groupId: null, text: '', fontSize: 1, color: '', bg: '' } as BoardItem, { x: (0 % 100) * 11 + 3, y: 3 }))
    expect(hit).toBeTruthy()
    const elapsed = performance.now() - t0
    expect(elapsed).toBeLessThan(5000)
  })

  it('planche de 100 objets (30 images) : hit-test, alignement, distribution, z-order — exacts et rapides', () => {
    let b = newBoard('perf-b', 'Planche perf', 4000, 3000)
    const ids: string[] = []
    for (let i = 0; i < 100; i++) {
      const kind = i < 30 ? 'image' : i < 50 ? 'note' : i < 70 ? 'ref' : i < 85 ? 'swatch' : 'frame'
      const it = {
        id: `it${i}`,
        kind,
        x: (i % 10) * 380,
        y: Math.floor(i / 10) * 280,
        w: 300,
        h: 200,
        rotation: 0,
        locked: false,
        groupId: null,
        ...(kind === 'image' ? { mediaId: `m${i}` } : {}),
        ...(kind === 'note' ? { text: `note ${i}`, fontSize: 16, color: '#111', bg: '#fff' } : {}),
        ...(kind === 'ref' ? { title: `ref ${i}`, note: '', tags: [], url: '' } : {}),
        ...(kind === 'swatch' ? { colors: ['#000', '#fff'] } : {}),
        ...(kind === 'frame' ? { drawingId: `d${i}`, name: `Cadre ${i}` } : {})
      } as unknown as BoardItem
      b = addItem(b, it)
      ids.push(it.id)
    }
    expect(b.items).toHaveLength(100)

    const t0 = performance.now()
    let hits = 0
    for (let x = 0; x < 4000; x += 40) {
      for (let y = 0; y < 3000; y += 40) {
        if (topItemAt(b, { x, y })) hits++
      }
    }
    expect(hits).toBeGreaterThan(50)

    const aligned = alignItems(b, ids.slice(0, 10), 'left')
    const xs = new Set(aligned.items.slice(0, 10).map((i) => i.x))
    expect(xs.size).toBe(1)

    const dist = distributeItems(b, ids.slice(0, 10), 'h')
    const sorted = [...dist.items.slice(0, 10)].sort((a, c) => a.x - c.x)
    const gaps = sorted.slice(1).map((it, i) => it.x - (sorted[i].x + sorted[i].w))
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-6)

    const zTop = moveZ(b, [ids[0]], 'top')
    expect(zTop.items[zTop.items.length - 1].id).toBe(ids[0])
    const elapsed = performance.now() - t0
    expect(elapsed).toBeLessThan(5000)
  })
})
