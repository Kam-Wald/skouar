// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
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

import { zipFiles, unzipFiles, entryText } from '../src/shared/zip'
import { buildZipEntries, planZipImport, filesToNodes } from '../src/apps/kod/zipio'
import { mergeSnippets, parseSnippets, serializeSnippets, snippetStops, snippetsForLang, type KodSnippet } from '../src/apps/kod/snippets'
import { expandTemplate, KOD_TEMPLATES, templateGroups } from '../src/apps/kod/templates'
import type { KodNode } from '../src/apps/kod/store'

const N = (id: string, parentId: string | null, name: string, kind: 'file' | 'dir', content = '', extra: Partial<KodNode> = {}): KodNode => ({
  id, parentId, projectId: 'p1', name, kind, content, updatedAt: 1, ...extra
})

describe('kod — ZIP projet (logique pure, CDC §13)', () => {
  it('buildZipEntries : chemins projet/…, corbeille exclue, dossiers implicites', () => {
    const nodes = [N('d1', null, 'src', 'dir'), N('f1', 'd1', 'app.ts', 'file', 'a'), N('f2', null, 'README.md', 'file', 'b'), N('f3', null, 'old.ts', 'file', 'c', { deleted: true })]
    const e = buildZipEntries('Mon projet', nodes)
    expect(e.map((x) => x.name).sort()).toEqual(['Mon projet/README.md', 'Mon projet/src/app.ts'])
    expect(e.find((x) => x.name.endsWith('app.ts'))?.data).toBe('a')
  })

  it('zip round-trip : zipFiles → unzipFiles → entryText identique', async () => {
    const entries = [
      { name: 'p/src/app.ts', data: 'const a = 1\n// éèê\n' },
      { name: 'p/README.md', data: '# hello\n' }
    ]
    const blob = await zipFiles(entries)
    const back = await unzipFiles(blob)
    expect(back.map((e) => e.name).sort()).toEqual(['p/README.md', 'p/src/app.ts'])
    expect(entryText(back.find((e) => e.name.endsWith('app.ts'))!)).toBe('const a = 1\n// éèê\n')
  })

  it('planZipImport : nouveau nom de projet dédupliqué, segments assainis, doublons internes suffixés', () => {
    const plan = planZipImport(
      [
        { name: 'Mon projet/src/app.ts', text: 'a' },
        { name: 'Mon projet/src/app.ts', text: 'a2' },
        { name: 'Mon projet/we/ird?.txt', text: 'w' },
        { name: 'Mon projet/', text: '' }
      ],
      ['Mon projet']
    )
    expect(plan.projectName).toBe('Mon projet (2)')
    expect(plan.files.map((f) => f.path).sort()).toEqual(['src/app (2).ts', 'src/app.ts', 'we/ird_.txt'])
    expect(plan.files.find((f) => f.path === 'src/app.ts')?.content).toBe('a')
  })

  it('filesToNodes : arborescence recréée (dirs chaînés, parentId)', () => {
    const plan = planZipImport([{ name: 'p/a/b/c.ts', text: 'x' }, { name: 'p/top.md', text: 'y' }], [])
    let ctr = 0
    const { nodes } = filesToNodes(plan, 'pnew', () => `id${ctr++}`, 1)
    const dirA = nodes.find((n) => n.name === 'a' && n.kind === 'dir')
    const dirB = nodes.find((n) => n.name === 'b' && n.kind === 'dir')
    const c = nodes.find((n) => n.name === 'c.ts')
    expect(dirA?.parentId).toBeNull()
    expect(dirB?.parentId).toBe(dirA?.id)
    expect(c?.parentId).toBe(dirB?.id)
    expect(c?.content).toBe('x')
  })
})

describe('kod — extraits + modèles (logique pure, CDC §14/§15)', () => {
  it('parseSnippets : valide + erreurs françaises (JSON illisible, champ manquant, version, entrée invalide)', () => {
    const ok = parseSnippets(JSON.stringify({ version: 1, snippets: [{ lang: 'ts', label: 'log', body: 'console.log($1)$0' }] }))
    expect(ok.length).toBe(1)
    expect(ok[0].body).toBe('console.log($1)$0')
    expect(() => parseSnippets('nope')).toThrow('JSON illisible')
    expect(() => parseSnippets('{}')).toThrow('snippets')
    expect(() => parseSnippets(JSON.stringify({ version: 99, snippets: [] }))).toThrow('Version')
    expect(() => parseSnippets(JSON.stringify({ version: 1, snippets: [{ lang: 'ts' }] }))).toThrow('invalide')
    expect(serializeSnippets(ok)).toContain('"version": 1')
  })

  it('mergeSnippets : fusion non destructive (doublon lang+label ignoré, nouveaux id)', () => {
    const existing: KodSnippet[] = [{ id: 'e1', lang: 'ts', label: 'log', body: 'a' }]
    const r = mergeSnippets(existing, [
      { id: 'x', lang: 'ts', label: 'log', body: 'b' },
      { id: 'y', lang: 'ts', label: 'cl', body: 'c' }
    ])
    expect(r.added).toBe(1)
    expect(r.skipped).toBe(1)
    expect(r.merged.length).toBe(2)
    expect(r.merged[0].body).toBe('a')
    expect(r.merged[1].id).not.toBe('y')
  })

  it('snippetStops : $1..$n + $0, positions dans le texte nettoyé, triées', () => {
    const { clean, stops } = snippetStops('log($1, $2)$0')
    expect(clean).toBe('log(, )')
    expect(stops).toEqual([
      { pos: 4, end: 4 },
      { pos: 6, end: 6 },
      { pos: 7, end: 7 }
    ])
    expect(snippetStops('sans stop').stops).toEqual([])
    expect(snippetStops('fn(${1:nom}) $0').clean).toBe('fn(nom) ')
  })

  it('snippetsForLang : filtre par langage + jokers *', () => {
    const list: KodSnippet[] = [
      { id: '1', lang: 'typescript', label: 'a', body: '' },
      { id: '2', lang: '*', label: 'b', body: '' }
    ]
    expect(snippetsForLang(list, 'app.ts').map((s) => s.label).sort()).toEqual(['a', 'b'])
    expect(snippetsForLang(list, 'x.py').map((s) => s.label)).toEqual(['b'])
  })

  it('templates : 35 modèles, 5 groupes, expandTemplate remplace {{titre}} et garde les inconnues', () => {
    expect(KOD_TEMPLATES.length).toBe(35)
    expect(templateGroups().length).toBe(5)
    expect(expandTemplate('<title>{{titre}}</title> {{x}}', { titre: 'Hello' })).toBe('<title>Hello</title> {{x}}')
  })
})
