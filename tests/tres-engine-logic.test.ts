import { describe, it, expect } from 'vitest'
import { newDrawing, newLayer } from '../src/apps/tres/model'
import {
  addObject,
  commit,
  hitTest,
  initHistory,
  lassoSelect,
  moveObjects,
  newShape,
  newStroke,
  newText,
  objectBounds,
  objectsBounds,
  recolorObjects,
  redo,
  removeObjects,
  resizeShape,
  setLayerFlag,
  moveLayer,
  smoothPoints,
  strokeWidthAt,
  undo,
  canUndo,
  canRedo,
  HISTORY_LIMIT
} from '../src/apps/tres/engine'

const mkDrawing = () => newDrawing('d1', 'Feuille', 'l1', 800, 600)

describe('Tres — moteur (pur)', () => {
  it('trait à pression : géométrie conservée, épaisseur variable restituée', () => {
    const pts = [{ x: 0, y: 0, p: 1 }, { x: 10, y: 0, p: 0.2 }, { x: 20, y: 5, p: 0.9 }]
    const s = newStroke('s1', 'l1', '#000', 10, 1, pts)
    expect(s.points.length).toBeGreaterThanOrEqual(3)
    expect(strokeWidthAt(s, 0)).toBeCloseTo(10)
    const minW = Math.min(...s.points.map((_, i) => strokeWidthAt(s, i)))
    expect(minW).toBeLessThan(6)
    expect(minW).toBeGreaterThan(3)
  })

  it('lissage conserve les extrémités', () => {
    const pts = [{ x: 0, y: 0, p: 1 }, { x: 5, y: 5, p: 1 }, { x: 10, y: 0, p: 1 }]
    const sm = smoothPoints(pts, 1)
    expect(sm[0]).toEqual(pts[0])
    expect(sm[sm.length - 1]).toEqual(pts[2])
    expect(sm.length).toBeGreaterThan(pts.length)
  })

  it('hit-test : trait, forme remplie, texte', () => {
    const stroke = newStroke('s', 'l1', '#000', 6, 1, [{ x: 0, y: 0, p: 1 }, { x: 100, y: 0, p: 1 }])
    expect(hitTest(stroke, { x: 50, y: 2 })).toBe(true)
    expect(hitTest(stroke, { x: 50, y: 30 })).toBe(false)
    const rect = newShape('r', 'l1', 'rect', 10, 10, 50, 50, '#f00', '#000', 2)
    expect(hitTest(rect, { x: 30, y: 30 })).toBe(true)
    expect(hitTest(rect, { x: 100, y: 100 })).toBe(false)
    const txt = newText('t', 'l1', 5, 5, 'hello', 20, '#000')
    expect(hitTest(txt, { x: 10, y: 0 })).toBe(true)
  })

  it('lasso : sélection multiple par zone', () => {
    const d = mkDrawing()
    const a = newShape('a', 'l1', 'rect', 0, 0, 10, 10, '#f00', null, 1)
    const b = newShape('b', 'l1', 'rect', 100, 100, 10, 10, '#f00', null, 1)
    const dd = addObject(addObject(d, a), b)
    const sel = lassoSelect(dd.objects, [{ x: -5, y: -5 }, { x: 50, y: -5 }, { x: 50, y: 50 }, { x: -5, y: 50 }])
    expect(sel.map((o) => o.id)).toEqual(['a'])
  })

  it('déplacer / recolorer / redimensionner / supprimer', () => {
    let d = mkDrawing()
    const s = newStroke('s', 'l1', '#000', 4, 1, [{ x: 0, y: 0, p: 1 }, { x: 10, y: 10, p: 1 }])
    d = addObject(d, s)
    d = moveObjects(d, ['s'], { x: 5, y: 7 })
    expect((d.objects[0] as typeof s).points[0]).toMatchObject({ x: 5, y: 7 })
    d = recolorObjects(d, ['s'], '#123456')
    expect((d.objects[0] as typeof s).color).toBe('#123456')
    const r = newShape('r', 'l1', 'rect', 0, 0, 10, 10, null, '#000', 2)
    d = addObject(d, r)
    d = resizeShape(d, 'r', 80, 40)
    expect((d.objects[1] as typeof r).w).toBe(80)
    d = removeObjects(d, ['s'])
    expect(d.objects.map((o) => o.id)).toEqual(['r'])
  })

  it('historique : une annulation retire un trait complet, redo restitué, borne à 50', () => {
    let h = initHistory(mkDrawing())
    for (let i = 0; i < 3; i++) {
      h = commit(h, addObject(h.present, newStroke(`s${i}`, 'l1', '#000', 4, 1, [{ x: i, y: i, p: 1 }])))
    }
    expect(h.present.objects).toHaveLength(3)
    expect(canUndo(h)).toBe(true)
    h = undo(h)
    expect(h.present.objects).toHaveLength(2)
    expect(canRedo(h)).toBe(true)
    h = redo(h)
    expect(h.present.objects).toHaveLength(3)
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) h = commit(h, addObject(h.present, newStroke(`x${i}`, 'l1', '#000', 1, 1, [{ x: 0, y: 0, p: 1 }])))
    expect(h.past.length).toBeLessThanOrEqual(HISTORY_LIMIT)
  })

  it('calques : renommer, verrouiller, masquer, réordonner', () => {
    let d = mkDrawing()
    d = addObject(d, newStroke('s', 'l1', '#000', 4, 1, [{ x: 0, y: 0, p: 1 }]))
    d = { ...d, layers: [...d.layers, newLayer('l2', 'Fond')] }
    d = moveLayer(d, 'l2', -1)
    expect(d.layers.map((l) => l.id)).toEqual(['l2', 'l1'])
    d = setLayerFlag(d, 'l1', { locked: true })
    expect(d.layers.find((l) => l.id === 'l1')?.locked).toBe(true)
    d = setLayerFlag(d, 'l1', { visible: false })
    expect(d.layers.find((l) => l.id === 'l1')?.visible).toBe(false)
  })

  it('limites : objets et sélection', () => {
    const d = mkDrawing()
    const objs = [newShape('a', 'l1', 'rect', 0, 0, 10, 10, null, '#000', 1), newText('b', 'l1', 50, 50, 'x', 20, '#000')]
    const b = objectsBounds(objs)
    expect(b).toBeTruthy()
    expect(b!.w).toBeGreaterThan(0)
    expect(objectBounds(objs[0]).w).toBe(10)
  })
})

describe('Tres — moteur de planche (pur)', () => {
  it('alignement, distribution, z-order, groupe', async () => {
    const { addItem, alignItems, distributeItems, moveZ, groupItems, ungroupItems, moveItems, removeItems } = await import('../src/apps/tres/board')
    const { newBoard } = await import('../src/apps/tres/model')
    let b = newBoard('b1', 'P')
    const mk = (id: string, x: number, y: number, w = 100, h = 50) => ({ id, kind: 'note' as const, x, y, w, h, rotation: 0, locked: false, groupId: null, text: id, fontSize: 16, color: '#000', bg: 'transparent' })
    b = addItem(addItem(addItem(b, mk('a', 0, 0)), mk('b', 200, 10)), mk('c', 400, 20))
    b = distributeItems(b, ['a', 'b', 'c'], 'h')
    expect(b.items.find((i) => i.id === 'b')!.x).toBeGreaterThan(100)
    b = alignItems(b, ['a', 'b', 'c'], 'left')
    expect(b.items.every((it) => it.x === 0)).toBe(true)
    b = moveZ(b, ['a'], 'top')
    expect(b.items[b.items.length - 1].id).toBe('a')
    b = groupItems(b, ['a', 'b'], 'g1')
    b = moveItems(b, ['a'], { x: 10, y: 0 })
    expect(b.items.find((i) => i.id === 'b')!.x).toBe(10) // b était aligné à x=0, déplacé avec le groupe
    b = ungroupItems(b, ['a', 'b'])
    b = removeItems(b, ['c'])
    expect(b.items.map((i) => i.id).sort()).toEqual(['a', 'b'])
  })
})

describe('Tres — TR3 pistes et calques d’étude (pur)', () => {
  it('média partagé : une piste conserve le média même si l’élément est retiré de la planche', async () => {
    const { newBoard } = await import('../src/apps/tres/model')
    const { mediaInUse, createPisteData, pisteRefs, newPisteDrawing } = await import('../src/apps/tres/pistes')
    const b = newBoard('b1', 'P')
    const img = { id: 'i1', kind: 'image' as const, x: 0, y: 0, w: 10, h: 10, rotation: 0, locked: false, groupId: null, mediaId: 'm1' }
    const b2 = { ...b, items: [img] }
    const p = createPisteData('Piste 1', 'd1', b2, ['i1'], 'note')
    expect(mediaInUse(b2, [p], 'm1')).toBe(true)
    const bSansItem = { ...b, items: [] as typeof b.items }
    expect(mediaInUse(bSansItem, [p], 'm1')).toBe(true) // piste la référence encore
    expect(mediaInUse(bSansItem, [], 'm1')).toBe(false)
    const d = newPisteDrawing('Piste 1')
    expect(d.layers).toHaveLength(1)
    const refs = pisteRefs(b2, p)
    expect(refs).toEqual([{ id: 'i1', label: 'Image', mediaId: 'm1' }])
  })

  it('calque d’étude : setStudyLayer pose le média et l’opacité', async () => {
    const { setStudyLayer, addLayer } = await import('../src/apps/tres/engine')
    const { newDrawing } = await import('../src/apps/tres/model')
    let d = newDrawing('d', 'F', 'l1')
    d = addLayer(d, 'l2', 'Étude')
    d = setStudyLayer(d, 'l2', 'm9', 0.4)
    const l2 = d.layers.find((l) => l.id === 'l2')!
    expect(l2.study).toBe(true)
    expect(l2.studyMediaId).toBe('m9')
    expect(l2.studyOpacity).toBe(0.4)
    d = setStudyLayer(d, 'l2', null)
    expect(d.layers.find((l) => l.id === 'l2')!.study).toBe(false)
  })
})

describe('Tres — TR4 exports et paquet projet (pur)', () => {
  it('SVG : géométries vectorielles, trait à pression en contour (path), texte avec accents', async () => {
    const { drawingToSvg } = await import('../src/apps/tres/export')
    const { newDrawing } = await import('../src/apps/tres/model')
    const { addObject, newStroke, newShape, newText } = await import('../src/apps/tres/engine')
    let d = newDrawing('d', 'F', 'l1')
    d = addObject(d, newStroke('s', 'l1', '#ff0000', 8, 1, [{ x: 0, y: 0, p: 1 }, { x: 50, y: 10, p: 0.3 }]))
    d = addObject(d, newShape('r', 'l1', 'rect', 10, 10, 40, 20, '#00ff00', '#000000', 2))
    d = addObject(d, newText('t', 'l1', 5, 60, 'Héllo & <monde>', 18, '#123456'))
    const svg = drawingToSvg(d)
    expect(svg).toContain('<svg')
    expect(svg).toContain('fill="#ff0000"')
    expect(svg).toContain('<path')
    expect(svg).toContain('<rect')
    expect(svg).toContain('Héllo &amp; &lt;monde&gt;')
    expect(svg).toContain('<text')
  })

  it('paquet : export → validation → remap en nouveau projet, et paquet invalide refusé sans écriture', async () => {
    const { exportProjectPackage, validateProjectPackage, remapPackage, PackageError, PACKAGE_LIMITS } = await import('../src/apps/tres/export')
    const { newBoard, newDrawing } = await import('../src/apps/tres/model')
    const { zipFiles } = await import('../src/shared/zip')
    const d = newDrawing('d1', 'Cadre', 'l1')
    const b = newBoard('b1', 'Planche')
    const mediaBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
    const pkgBlob = await exportProjectPackage({ id: 'p1', kind: 'board', name: 'P', drawingIds: ['b1'], createdAt: 1, updatedAt: 2 }, b, [d], [], [{ id: 'm1', name: 'a.png', mime: 'image/png', blob: mediaBlob }])
    const pkg = await validateProjectPackage(pkgBlob)
    expect(pkg.project.name).toBe('P')
    expect(pkg.mediaBlobs.get('m1')?.size).toBe(3)
    const r = remapPackage(pkg)
    expect(r.projectId).not.toBe('p1')
    expect(r.drawings[0].id).not.toBe('d1')
    expect(r.media[0].id).not.toBe('m1')
    // invalide : pas un zip
    await expect(validateProjectPackage(new Blob(['pas un zip']))).rejects.toBeInstanceOf(PackageError)
    // invalide : manifeste sans médias requis
    const bad = await zipFiles([{ name: 'manifest.json', data: JSON.stringify({ format: 'skouar-tres-projet', version: 1, project: { id: 'x', kind: 'sketch', name: 'x', drawingIds: [], createdAt: 0, updatedAt: 0 }, drawings: [], pistes: [], media: [{ id: 'm9', name: 'x.png', mime: 'image/png', file: 'media/m9' }] }) }])
    await expect(validateProjectPackage(bad)).rejects.toThrow('Média manquant')
    expect(PACKAGE_LIMITS.maxEntries).toBe(200)
  })
})
