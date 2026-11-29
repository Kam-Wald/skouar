// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { APP_DB_MAP } from '../src/shared/db'
import { attachNodesToDefaultProject, db, DEFAULT_UI, ensureDefaultProject, getUi, kv, listNodes, listProjects, saveNode, saveProject, saveUi, type KodNode } from '../src/apps/kod/store'
import { highlight, langOf } from '../src/apps/kod/highlight'
import { HL_THEMES } from '../src/apps/kod/themes'
import { isCodeName, isImageName, safeFileName } from '../src/apps/kod/lib'

describe('kod — mise en place (CDC §1, 19, logique)', () => {
  it('APP_DB_MAP : kod = skouar-kod', () => {
    expect(APP_DB_MAP.kod).toBe('skouar-kod')
  })

  it('store : projet par défaut « Mon projet » créé une fois, CRUD projets/nœuds, ui, kv', async () => {
    await db.table('projects').clear()
    await db.table('nodes').clear()
    await db.table('ui').clear()
    const p1 = await ensureDefaultProject()
    expect(p1.name).toBe('Mon projet')
    const p2 = await ensureDefaultProject()
    expect(p2.id).toBe(p1.id)
    await saveProject({ id: 'p2', name: 'Site', createdAt: Date.now() + 1 })
    expect((await listProjects()).map((p) => p.name)).toEqual(['Mon projet', 'Site'])

    const dir: KodNode = { id: 'd1', parentId: null, projectId: p1.id, name: 'src', kind: 'dir', content: '', updatedAt: 0 }
    const f1: KodNode = { id: 'f1', parentId: 'd1', projectId: p1.id, name: 'app.ts', kind: 'file', content: 'const a = 1', updatedAt: 0 }
    const f2: KodNode = { id: 'f2', parentId: null, projectId: p1.id, name: 'README.md', kind: 'file', content: '# hi', updatedAt: 0 }
    await saveNode(f1)
    await saveNode(dir)
    await saveNode(f2)
    expect(f1.updatedAt).toBeGreaterThan(0)
    const nodes = await listNodes(p1.id)
    expect(nodes[0].kind).toBe('dir')
    expect(nodes.map((n) => n.id).sort()).toEqual(['d1', 'f1', 'f2'])
    const del: KodNode = { ...f2, deleted: true }
    await saveNode(del)
    expect((await listNodes(p1.id)).some((n) => n.id === 'f2')).toBe(false)
    expect((await listNodes(p1.id, true)).some((n) => n.id === 'f2')).toBe(true)

    const ui0 = await getUi()
    expect(ui0.fontSize).toBe(13)
    expect(ui0.tabSize).toBe(2)
    expect(ui0.hlTheme).toBe('default')
    await saveUi({ ...DEFAULT_UI(), fontSize: 15, hlTheme: 'dracula' })
    expect((await getUi()).fontSize).toBe(15)

    await kv.saveKV('keymap', { find: 'C-F' })
    expect(await kv.loadKV('keymap')).toEqual({ find: 'C-F' })
  })

  it('migration v1→v2 : nœuds sans projectId rattachés au projet par défaut (non destructive)', async () => {
    await db.table('projects').clear()
    await db.table('nodes').clear()
    await saveProject({ id: 'pdef', name: 'Mon projet', createdAt: 1 })
    const orphan = { id: 'o1', parentId: null, name: 'vieux.txt', kind: 'file', content: 'x', updatedAt: 1 } as unknown as KodNode
    await db.table<KodNode, string>('nodes').put(orphan)
    await db.transaction('rw', db.table('nodes'), db.table('projects'), (tx) => attachNodesToDefaultProject(tx))
    const back = (await db.table<KodNode, string>('nodes').get('o1'))!
    expect(back.projectId).toBe('pdef')
    expect(back.content).toBe('x')
    expect((await listProjects()).length).toBe(1)
  })

  it('langOf : ~40 extensions reconnues ; isCodeName / isImageName / safeFileName', () => {
    expect(langOf('a.ts')).toBe('typescript')
    expect(langOf('a.tsx')).toBe('typescript')
    expect(langOf('a.vue')).toBe('html')
    expect(langOf('a.svg')).toBe('xml')
    expect(langOf('a.yml')).toBe('yaml')
    expect(langOf('a.md')).toBe('markdown')
    expect(langOf('a.py')).toBe('python')
    expect(langOf('a.unknownext')).toBe('text')
    expect(isCodeName('Dockerfile')).toBe(true)
    expect(isCodeName('Makefile')).toBe(true)
    expect(isCodeName('.gitignore')).toBe(true)
    expect(isCodeName('photo.PNG')).toBe(true)
    expect(isImageName('x.webp')).toBe(true)
    expect(isCodeName('archive.zip')).toBe(false)
    expect(safeFileName('a/b:c*d?e"f<g>h|i')).toBe('a_b_c_d_e_f_g_h_i')
    expect(safeFileName('   ')).toBe('sans-nom')
  })

  it('highlight : tokens (commentaire, chaîne, mot-clé, nombre, fonction, tag HTML, extra markdown), échappement HTML', () => {
    const js = highlight('const x = 42 // note\nfoo("a")', 'javascript')
    expect(js).toContain('tok-k')
    expect(js).toContain('tok-n')
    expect(js).toContain('tok-c')
    expect(js).toContain('tok-s')
    expect(js).toContain('tok-f')
    const html = highlight('<div class="x">hi</div>', 'html')
    expect(html).toContain('tok-t')
    const md = highlight('# Titre', 'markdown')
    expect(md).toContain('tok-h')
    const esc = highlight('a < b && c > d', 'text')
    expect(esc).toContain('&lt;')
    expect(esc).not.toContain('<b')
    expect(highlight('plain', 'text')).toBe('plain')
  })

  it('HL_THEMES : 5 thèmes (défaut + 4)', () => {
    expect(HL_THEMES.map((t) => t.id)).toEqual(['default', 'dracula', 'nord', 'solarized', 'one-light'])
  })
})
