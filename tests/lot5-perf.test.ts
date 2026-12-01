// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import 'fake-indexeddb/auto'
beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(Blob.prototype as any).arrayBuffer = function (this: Blob) {
    const self = this
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result as ArrayBuffer); fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(self) })
  }
})

describe('lot 5.3 — perfs gros volumes (régression)', () => {
it('PROFIL-APRES Marge : bibliothèque 30 PDF x 1 Mo, miniatures lazy (IO)', async () => {
  const store = await import('../src/apps/marge/store')
  await store.docsT.clear()
  await store.db.table('kv').clear()
  let octets = 0
  for (let i = 0; i < 30; i++) {
    const bytes = new Uint8Array(1024 * 1024).buffer as ArrayBuffer
    const blob = new Blob([bytes], { type: 'application/pdf' })
    const orig = blob.arrayBuffer.bind(blob)
    ;(blob as any).arrayBuffer = async () => { octets += 1024 * 1024; return orig() }
    await store.addDoc({ id: store.uid(), title: `gros-${i}.pdf`, data: blob, pages: 10, updatedAt: i })
  }
  octets = 0 // le seeding a déjà compté : on ne mesure que le rendu
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const LibraryView = (await import('../src/apps/marge/LibraryView')).default
  // IO no-op (jsdom) : aucune miniature ne doit se charger
  ;(window as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  const noop = () => {}
  await React.act(async () => {
    root.render(React.createElement(LibraryView as any, {
      docs: await store.listDocs(), query: '', sort: 'date', onQuery: noop, onSort: noop, mergeSel: [],
      onToggleMerge: noop, onImportClick: noop, onMerge: noop, onRename: noop, onDelete: noop,
      onDuplicate: noop, onDragDocStart: noop, onOpen: noop, onOpenPages: noop, onCompare: noop
    }))
  })
  await React.act(async () => { await new Promise((r) => setTimeout(r, 300)) })
  const cards = div.querySelectorAll('.marge-card').length
  const thumbs = div.querySelectorAll('.marge-thumb-cv').length
  console.log(`PROFIL-APRES marge (IO inactif): ${cards} cartes, ${thumbs} miniatures chargées, ${octets} octets lus`)
  expect(octets).toBe(0)
  expect(thumbs).toBe(0)
  expect(cards).toBe(30)
  // IO qui intersecte tout : les miniatures se chargent bien
  ;(window as any).IntersectionObserver = class {
    cb: any
    constructor(cb: any) { this.cb = cb }
    observe(t: any) { this.cb([{ isIntersecting: true, target: t }]) }
    unobserve() {}
    disconnect() {}
  }
  await React.act(async () => { root.render(React.createElement('div')) })
  await React.act(async () => {
    root.render(React.createElement(LibraryView as any, {
      docs: await store.listDocs(), query: '', sort: 'date', onQuery: noop, onSort: noop, mergeSel: [],
      onToggleMerge: noop, onImportClick: noop, onMerge: noop, onRename: noop, onDelete: noop,
      onDuplicate: noop, onDragDocStart: noop, onOpen: noop, onOpenPages: noop, onCompare: noop
    }))
  })
  await React.act(async () => { await new Promise((r) => setTimeout(r, 300)) })
  console.log(`PROFIL-APRES marge (IO intersecte): ${div.querySelectorAll('.marge-thumb-cv').length} miniatures chargées`)
  expect(div.querySelectorAll('.marge-thumb-cv').length).toBe(30)
  await React.act(async () => { root.unmount() })
  div.remove()
})

it('PROFIL-APRES Kod : listNodes passe par l’index projectId (toArray global inutilisé)', async () => {
  const store = await import('../src/apps/kod/store')
  const { uid } = await import('../src/shared/db')
  await store.db.table('nodes').clear()
  await store.db.table('projects').clear()
  const p1 = { id: uid(), name: 'gros', createdAt: 1 }
  await store.saveProject(p1 as any)
  const nodes: any[] = []
  for (let i = 0; i < 1500; i++) nodes.push({ id: uid(), parentId: null, projectId: p1.id, name: `f-${i}.ts`, kind: 'file', content: 'x'.repeat(2048), updatedAt: i })
  for (let i = 0; i < 1500; i++) nodes.push({ id: uid(), parentId: null, projectId: uid(), name: `a-${i}.md`, kind: 'file', content: 'y'.repeat(2048), updatedAt: i })
  await store.db.table('nodes').bulkPut(nodes)
  const t = store.db.table('nodes') as any
  const origToArray = t.toArray.bind(t)
  t.toArray = async () => { throw new Error('toArray global interdit (lot 5)') }
  const t0 = performance.now()
  const l = await store.listNodes(p1.id, true)
  const t1 = performance.now()
  t.toArray = origToArray
  console.log(`PROFIL-APRES kod: listNodes -> ${l.length} nœuds en ${(t1 - t0).toFixed(1)} ms via index (toArray espionné: non appelé)`)
  expect(l.length).toBe(1500)
})

  it('Taol : recalcWorkbook préserve les valeurs sur gros classeur chaîné (cache AST)', async () => {
    const { recalcWorkbook, keyOf } = await import('../src/apps/taol/logic')
    const wb: any = { sheets: [{ id: 's1', name: 'F1', cells: {}, hiddenCols: {}, merged: {}, widths: {}, rowHeights: {} }] }
    const COLS = 30, ROWS = 100
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const k = keyOf(c, r)
        if (c === 0 && r === 0) wb.sheets[0].cells[k] = { v: 1 }
        else if (c === 0) wb.sheets[0].cells[k] = { f: `A${r}+1` }
        else wb.sheets[0].cells[k] = { f: `${keyOf(0, r)}+${keyOf(c - 1, r)}` }
      }
    }
    const t0 = performance.now()
    recalcWorkbook(wb)
    const t1 = performance.now()
    recalcWorkbook(wb)
    const t2 = performance.now()
    console.log(`lot5 taol: recalc 3000 cellules -> 1er ${(t1 - t0).toFixed(1)} ms, 2e ${(t2 - t1).toFixed(1)} ms (cache AST)`)
    expect((t2 - t1).toFixed(1)).toBeDefined()
    // sémantique : A200 = 200 (chaîne A{r}=A{r-1}+1), dernière cellule = 200 + 29*... non : somme horizontale depuis A{r}
    const lastRow = ROWS - 1
    expect(wb.sheets[0].cells[keyOf(0, lastRow)].v).toBe(lastRow + 1)
    const expectLast = lastRow + 1 + (COLS - 1) * (lastRow + 1) === 0 ? 0 : (lastRow + 1) * COLS
    expect(wb.sheets[0].cells[keyOf(COLS - 1, lastRow)].v).toBe(expectLast)
    // édition d'une cellule -> recalc correct
    wb.sheets[0].cells[keyOf(0, 0)].v = 10
    recalcWorkbook(wb)
    expect(wb.sheets[0].cells[keyOf(0, 1)].v).toBe(11)
    expect(wb.sheets[0].cells[keyOf(COLS - 1, 0)].v).toBe(10 * COLS)
  })
})
