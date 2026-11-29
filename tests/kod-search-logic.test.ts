// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { applyRepl, findAll, fuzzyMatch, fuzzyRank, replaceIn, symbolIndex } from '../src/apps/kod/search'
import { cmdCase, cmdSortLines, cmdTabsSpaces, cmdUniqLines, type Sel } from '../src/apps/kod/edit'

const S = (content: string, selStart = 0, selEnd = selStart): Sel => ({ content, selStart, selEnd })
const P = { regex: false, caseSensitive: false }
const CS = { regex: false, caseSensitive: true }
const RE = { regex: true, caseSensitive: false }

describe('kod — recherche (logique pure, CDC §8.A/8.B/8.C)', () => {
  it('findAll : occurrences + lignes, casse, regex', () => {
    const c = 'foo bar\nFOO baz\nfoo'
    expect(findAll(c, 'foo', P).map((m) => m.line)).toEqual([0, 1, 2])
    expect(findAll(c, 'foo', CS).map((m) => m.line)).toEqual([0, 2])
    expect(findAll(c, 'f.o', RE).length).toBe(3)
    expect(findAll(c, '(', RE)).toEqual([])
    expect(findAll(c, '', P)).toEqual([])
    expect(findAll('abc', 'b', P)).toEqual([{ start: 1, end: 2, line: 0 }])
  })

  it('replaceIn : compte, casse, backrefs $1 en regex', () => {
    expect(replaceIn('a b a', 'a', 'x', P)).toEqual({ content: 'x b x', count: 2 })
    expect(replaceIn('A a', 'a', 'x', CS)).toEqual({ content: 'A x', count: 1 })
    const r = replaceIn('foo(1) foo(2)', 'foo\\((\\d)\\)', 'n=$1', RE)
    expect(r).toEqual({ content: 'n=1 n=2', count: 2 })
    expect(replaceIn('abc', '(', 'x', RE).count).toBe(0)
  })

  it('applyRepl : backrefs sur le texte matché', () => {
    expect(applyRepl('<$1>', 'abc', '(\\w+)', true)).toBe('<abc>')
    expect(applyRepl('x', 'abc', '(\\w+)', true)).toBe('x')
    expect(applyRepl('y', 'abc', 'zz', false)).toBe('y')
  })

  it('fuzzy : « kdlgc » trouve kod-logic.test.ts, ranking', () => {
    expect(fuzzyMatch('kdlgc', 'kod-logic.test.ts')).toBe(true)
    expect(fuzzyMatch('kdlgc', 'zebra')).toBe(false)
    expect(fuzzyMatch('app', 'app.ts')).toBe(true)
    const ranked = fuzzyRank('kod', ['zebra.ts', 'kod.ts', 'src/kod/x.ts'], (x) => x)
    expect(ranked[0]).toBe('kod.ts')
  })

  it('symbolIndex : fonctions/const/class TS, def/class Python, id HTML', () => {
    const ts = symbolIndex('const a = 1\nfunction f() {}\nclass C {}\ninterface I {}\n', 'typescript')
    expect(ts.map((s) => s.name)).toEqual(['a', 'f', 'C', 'I'])
    expect(ts.map((s) => s.line)).toEqual([0, 1, 2, 3])
    const py = symbolIndex('def ma_fonction():\n    pass\nclass Truc:\n', 'python')
    expect(py.map((s) => s.name)).toEqual(['ma_fonction', 'Truc'])
    const html = symbolIndex('<div id="hero">x</div>\n', 'html')
    expect(html).toEqual([{ name: 'hero', line: 0, kind: 'id' }])
  })
})

describe('kod — commandes de texte (logique pure, CDC §6.K)', () => {
  it('cmdSortLines : tri A→Z / Z→A sur sélection ou document', () => {
    expect(cmdSortLines(S('b\na\nc', 0, 5), 1).content).toBe('a\nb\nc')
    expect(cmdSortLines(S('b\na\nc', 0, 5), -1).content).toBe('c\nb\na')
    expect(cmdSortLines(S('x\nb\na', 2, 5), 1).content).toBe('x\na\nb')
  })

  it('cmdUniqLines : supprime les doublons', () => {
    expect(cmdUniqLines(S('a\nb\na\nc\nb', 0, 9)).content).toBe('a\nb\nc')
  })

  it('cmdTabsSpaces : tab ↔ espaces (tabSize)', () => {
    expect(cmdTabsSpaces(S('\ta\n  b'), 2, false).content).toBe('  a\n  b')
    expect(cmdTabsSpaces(S('  a\n    b'), 2, true).content).toBe('\ta\n\t  b')
  })

  it('cmdCase : MAJ / min / capitale, sur sélection ou document', () => {
    expect(cmdCase(S('hello world'), 'upper').content).toBe('HELLO WORLD')
    expect(cmdCase(S('HELLO'), 'lower').content).toBe('hello')
    expect(cmdCase(S('bonjour le monde'), 'capitalize').content).toBe('Bonjour Le Monde')
    expect(cmdCase(S('ab HELLO cd', 3, 8), 'lower').content).toBe('ab hello cd')
  })
})
