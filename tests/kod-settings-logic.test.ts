// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { comboOf, DEFAULT_KEYMAP, KEYMAP_ACTIONS, keymapToText, kmOf, parseKeymapText } from '../src/apps/kod/keymap'
import { previewKindOf, renderMd, renderPreview } from '../src/apps/kod/preview'
import { projectStats } from '../src/apps/kod/stats'
import type { KodNode } from '../src/apps/kod/store'

describe('kod — keymap (logique pure, CDC §16)', () => {
  it('14 actions avec défauts, comboOf normalise', () => {
    expect(KEYMAP_ACTIONS.length).toBe(15)
    expect(DEFAULT_KEYMAP.save).toBe('C-S')
    expect(DEFAULT_KEYMAP.gotoDef).toBe('C-F12')
    expect(comboOf({ ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, key: 'F' })).toBe('C-S-F')
    expect(comboOf({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: true, key: 'ArrowUp' })).toBe('A-ArrowUp')
    expect(comboOf({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, key: 'Enter' })).toBe('Enter')
  })

  it('parseKeymapText : « find: C-F » accepté, invalide ignoré, id inconnu ignoré', () => {
    const parsed = parseKeymapText('find: C-J\nsave = c-s\nfoo: C-X\nbad combo: C-!!!\ncomment: C-/')
    expect(parsed.find).toBe('C-J')
    expect(parsed.save).toBe('C-S')
    expect(parsed.comment).toBe('C-/')
    expect(parsed.foo).toBeUndefined()
    expect(parsed.bad).toBeUndefined()
    expect(Object.keys(parseKeymapText('')).length).toBe(0)
  })

  it('kmOf fusionne défauts + perso ; keymapToText round-trip', () => {
    const km = kmOf({ find: 'C-J' })
    expect(km.find).toBe('C-J')
    expect(km.save).toBe('C-S')
    const text = keymapToText(km)
    expect(parseKeymapText(text).find).toBe('C-J')
  })
})

describe('kod — aperçu (logique pure, CDC §7.B)', () => {
  it('renderMd : titres, listes, code, gras/italique/barré, lien, blockquote, hr — échappement HTML', () => {
    const html = renderMd('# Titre\n\n- a\n- b\n\n```js\n<b>x</b>\n```\n\n**gras** *it* ~~barré~~ [lien](https://x) <script>\n\n> quote\n\n---\n')
    expect(html).toContain('<h1>Titre</h1>')
    expect(html).toContain('<ul>')
    expect(html).toContain('<li>a</li>')
    expect(html).toContain('<pre><code>')
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
    expect(html).toContain('<strong>gras</strong>')
    expect(html).toContain('<em>it</em>')
    expect(html).toContain('<del>barré</del>')
    expect(html).toContain('<a href="https://x"')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('<blockquote>quote</blockquote>')
    expect(html).toContain('<hr/>')
  })

  it('previewKindOf : md/html/svg/img(data-URL)/null', () => {
    expect(previewKindOf('a.md', '')).toBe('md')
    expect(previewKindOf('a.html', '')).toBe('html')
    expect(previewKindOf('a.svg', '')).toBe('svg')
    expect(previewKindOf('a.png', 'data:image/png;base64,x')).toBe('img')
    expect(previewKindOf('a.png', 'pas une data-url')).toBeNull()
    expect(previewKindOf('a.ts', '')).toBeNull()
    expect(renderPreview('<svg/>', 'svg')).toContain('data:image/svg+xml')
  })
})

describe('kod — stats (logique pure, CDC §7.D)', () => {
  it('projectStats : fichiers/dossiers/lignes/caractères + répartition par langage', () => {
    const nodes: KodNode[] = [
      { id: 'd', parentId: null, projectId: 'p', name: 'src', kind: 'dir', content: '', updatedAt: 1 },
      { id: 'a', parentId: 'd', projectId: 'p', name: 'a.ts', kind: 'file', content: 'x\ny', updatedAt: 1 },
      { id: 'b', parentId: null, projectId: 'p', name: 'b.py', kind: 'file', content: 'z', updatedAt: 1 },
      { id: 'c', parentId: null, projectId: 'p', name: 'old.md', kind: 'file', content: 'gone', updatedAt: 1, deleted: true }
    ]
    const st = projectStats(nodes, (id) => nodes.find((n) => n.id === id)?.content ?? '')
    expect(st.files).toBe(2)
    expect(st.dirs).toBe(1)
    expect(st.lines).toBe(3)
    expect(st.chars).toBe(4)
    expect(st.byLang).toEqual({ typescript: 1, python: 1 })
  })
})
