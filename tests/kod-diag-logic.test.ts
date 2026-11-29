// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { staticIssues, syntaxIssues } from '../src/apps/kod/diagnostics'
import { buildIndex, findDef, importSpecAtOffset, resolveImport, wordAtOffset, type DefFile } from '../src/apps/kod/definitions'
import { langOf } from '../src/apps/kod/highlight'

describe('kod — diagnostics (logique pure, CDC §9)', () => {
  it('staticIssues : TODO/FIXME/HACK/XXX, ligne > 120, espace en fin de ligne', () => {
    const c = 'const a = 1 // TODO finir\n' + 'x'.repeat(130) + '\nok \n'
    const issues = staticIssues(c)
    expect(issues.some((i) => i.line === 1 && i.msg.startsWith('TODO'))).toBe(true)
    expect(issues.some((i) => i.line === 2 && i.msg.includes('ligne longue'))).toBe(true)
    expect(issues.some((i) => i.line === 3 && i.msg.includes('fin de ligne'))).toBe(true)
    expect(staticIssues('rien\n')).toEqual([])
  })

  it('syntaxIssues : TS valide → rien, TS invalide → Ln/Col (babel dynamique), JSON invalide → position, YAML tab', async () => {
    expect(await syntaxIssues('const a: number = 1\n', 'typescript')).toEqual([])
    const bad = await syntaxIssues('const a = 1\nconst = 2\n', 'typescript')
    expect(bad.length).toBe(1)
    expect(bad[0].line).toBe(2)
    expect(bad[0].msg.length).toBeGreaterThan(3)
    const js = await syntaxIssues('function f( {\n', 'javascript')
    expect(js.length).toBe(1)
    const json = await syntaxIssues('{\n  "a": 1,\n}\n', 'json')
    expect(json.length).toBe(1)
    expect(json[0].line).toBe(3)
    expect(await syntaxIssues('{"a":1}', 'json')).toEqual([])
    expect(await syntaxIssues('a: 1\n\tb: 2\n', 'yaml')).toEqual([{ line: 2, col: 1, msg: 'tabulation en début de ligne (YAML exige des espaces)' }])
    expect(await syntaxIssues('a: 1\n', 'yaml')).toEqual([])
  })
})

describe('kod — définitions (logique pure, CDC §10)', () => {
  const files: DefFile[] = [
    { id: 'app', path: 'src/app.ts', content: "import { helper } from './lib'\nhelper()\n" },
    { id: 'lib', path: 'src/lib.ts', content: 'export function helper() {\n  return 1\n}\n' },
    { id: 'idx', path: 'src/util/index.ts', content: 'export const x = 1\n' },
    { id: 'other', path: 'other.ts', content: 'export class Store {}\n' }
  ]

  it('wordAtOffset / importSpecAtOffset', () => {
    expect(wordAtOffset('foo bar_baz qux', 5)).toEqual({ s: 4, e: 11, w: 'bar_baz' })
    expect(wordAtOffset('ab', 1).w).toBe('ab')
    const c = files[0].content
    expect(importSpecAtOffset(c, c.indexOf('./lib') + 3)).toBe('./lib')
    expect(importSpecAtOffset(c, 2)).toBeNull()
  })

  it('buildIndex + findDef : priorité au fichier courant, sinon premier hit', () => {
    const idx = buildIndex(files, langOf, (p) => p.split('/').pop() ?? p)
    const h = findDef(idx, 'helper', 'app')
    expect(h).toEqual({ id: 'lib', line: 1, col: 1 })
    const cur = buildIndex([{ id: 'a', path: 'a.ts', content: 'function f() {}\n' }, { id: 'b', path: 'b.ts', content: 'function f() {}\n' }], langOf, (p) => p)
    expect(findDef(cur, 'f', 'b')?.id).toBe('b')
    expect(findDef(idx, 'Store', 'app')?.id).toBe('other')
    expect(findDef(idx, 'inexistant', 'app')).toBeNull()
  })

  it('resolveImport : ./lib → src/lib.ts, ./util → index, ../, non relatif → null, inconnu → null', () => {
    expect(resolveImport('./lib', 'src/app.ts', files)?.id).toBe('lib')
    expect(resolveImport('./util', 'src/app.ts', files)?.id).toBe('idx')
    expect(resolveImport('../other', 'src/app.ts', files)?.id).toBe('other')
    expect(resolveImport('react', 'src/app.ts', files)).toBeNull()
    expect(resolveImport('./nope', 'src/app.ts', files)).toBeNull()
    expect(resolveImport('./lib', 'app.ts', files)?.id).toBe('lib')
  })
})
