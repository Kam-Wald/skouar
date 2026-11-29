// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import {
  commentTokenFor,
  duplicateLine,
  enterIndent,
  foldAll,
  foldAt,
  foldableLines,
  foldEnd,
  indentSelection,
  lnColOf,
  moveLine,
  plainInsert,
  pushHist,
  redoStep,
  toggleComment,
  typeChar,
  undoStep,
  unfoldAll,
  unfoldAt,
  wordCount,
  HISTORY_CAP,
  type Sel
} from '../src/apps/kod/edit'

const S = (content: string, selStart = 0, selEnd = selStart): Sel => ({ content, selStart, selEnd })

describe('kod — édition (logique pure, CDC §6.B/6.C/6.F)', () => {
  it('undo/redo : pile multi-niveaux, cap, redo propre après nouvelle frappe', () => {
    let hist: Sel[] = []
    let future: Sel[] = []
    let cur = S('a')
    hist = pushHist(hist, cur)
    cur = S('ab')
    hist = pushHist(hist, cur)
    cur = S('abc')
    expect(hist.length).toBe(2)
    let r = undoStep(hist, future, cur)!
    hist = r.hist
    future = r.future
    cur = r.cur
    expect(cur.content).toBe('ab')
    r = undoStep(hist, future, cur)!
    hist = r.hist
    future = r.future
    cur = r.cur
    expect(cur.content).toBe('a')
    expect(undoStep(hist, future, cur)).toBeNull()
    r = redoStep(hist, future, cur)!
    expect(r.cur.content).toBe('ab')
    hist = [...hist, cur]
    future = r.future
    cur = r.cur
    hist = pushHist(hist, cur)
    future = []
    cur = S('xyz')
    expect(redoStep(hist, future, cur)).toBeNull()
    const big: Sel[] = []
    for (let i = 0; i < HISTORY_CAP + 50; i++) big.push(S(String(i)))
    expect(pushHist(big, S('x')).length).toBe(HISTORY_CAP)
  })

  it('typeChar : paires auto-fermantes, wrap de sélection, skip de fermeture, quote après mot', () => {
    expect(typeChar(S('ab', 2), '(')).toEqual(S('ab()', 3))
    expect(typeChar(S('xy', 0, 2), '{')).toEqual(S('{xy}', 1, 3))
    expect(typeChar(S(')', 0), '(')).toEqual(S(')', 1))
    expect(typeChar(S('()', 1), ')')).toBeNull()
    expect(typeChar(S('mot', 3), '"')).toEqual(S('mot"', 4))
    expect(typeChar(S('', 0), '"')).toEqual(S('""', 1))
    expect(typeChar(S('a', 1), 'z')).toBeNull()
  })

  it('plainInsert / enterIndent : insertion + indentation auto après accolade', () => {
    expect(plainInsert(S('ab', 1), 'X')).toEqual(S('aXb', 2))
    expect(enterIndent(S('function f() {', 14), 2)).toEqual(S('function f() {\n  ', 17))
    expect(enterIndent(S('  const a = 1', 13), 2)).toEqual(S('  const a = 1\n  ', 16))
    expect(enterIndent(S('ligne', 5), 2)).toBeNull()
  })

  it('indentSelection : Tab insère, sélection multi-lignes indente/déindente, Shift+Tab retire', () => {
    expect(indentSelection(S('ab', 1), 2, false)).toEqual(S('a  b', 3))
    expect(indentSelection(S('a\nb', 0, 3), 2, false)).toEqual(S('  a\n  b', 0, 7))
    expect(indentSelection(S('  a\n    b', 0, 9), 2, true)).toEqual(S('a\n  b', 0, 5))
    expect(indentSelection(S('    x', 4), 2, true)).toEqual(S('  x', 2))
    expect(indentSelection(S('x', 1), 2, true)).toEqual(S('x', 1))
  })

  it('commentTokenFor + toggleComment : //, #, <!-- -->, md non commentable, toggle', () => {
    expect(commentTokenFor('app.ts')).toEqual({ tok: '//' })
    expect(commentTokenFor('x.py')).toEqual({ tok: '#' })
    expect(commentTokenFor('x.html')).toEqual({ tok: '<!--', close: '-->' })
    expect(commentTokenFor('README.md')).toBeNull()
    const s = S('const a = 1\nconst b = 2', 0, 23)
    const c = toggleComment(s, '//')
    expect(c.content).toBe('// const a = 1\n// const b = 2')
    const back = toggleComment(c, '//')
    expect(back.content).toBe('const a = 1\nconst b = 2')
    const h = toggleComment(S('<div>x</div>', 0, 11), '<!--', '-->')
    expect(h.content).toBe('<!-- <div>x</div> -->')
    expect(toggleComment(h, '<!--', '-->').content).toBe('<div>x</div>')
  })

  it('duplicateLine / moveLine : ligne courante ou sélection, limites haut/bas', () => {
    expect(duplicateLine(S('a\nb\nc', 3)).content).toBe('a\nb\nb\nc')
    expect(duplicateLine(S('ab', 0, 2)).content).toBe('abab')
    expect(moveLine(S('a\nb\nc', 0), 1)!.content).toBe('b\na\nc')
    expect(moveLine(S('a\nb\nc', 4), -1)!.content).toBe('a\nc\nb')
    expect(moveLine(S('a\nb', 0), -1)).toBeNull()
    expect(moveLine(S('a\nb', 2), 1)).toBeNull()
  })

  it('lnColOf / wordCount : statut Ln/Col 1-based, mots', () => {
    expect(lnColOf('ab\ncde', 5)).toEqual({ ln: 2, col: 3 })
    expect(lnColOf('ab\ncde', 0)).toEqual({ ln: 1, col: 1 })
    expect(wordCount('un deux  trois\nquatre')).toBe(4)
    expect(wordCount('')).toBe(0)
  })

  it('folds : foldEnd/foldable/foldAt/unfoldAt en aller-retour exact, foldAll/unfoldAll', () => {
    const code = 'function f() {\n  a()\n  b()\n}\ntail'
    const lines = code.split('\n')
    expect(foldEnd(lines, 0)).toBe(3)
    expect([...foldableLines(lines)]).toEqual([0])
    const f = foldAt(code, 0, [])!
    expect(f.content).toBe('function f() {\n⋯ 3 lignes\ntail')
    expect(f.folds.length).toBe(1)
    const back = unfoldAt(f.content, 0, f.folds)!
    expect(back.content).toBe(code)
    expect(back.folds).toEqual([])
    expect(foldAt(code, 4, [])).toBeNull()
    const all = foldAll(code, [])
    expect(all.content).toBe(f.content)
    expect(unfoldAll(all.content, all.folds).content).toBe(code)
    const multi = 'if (a) {\n x\n}\nif (b) {\n y\n}'
    const mAll = foldAll(multi, [])
    expect(mAll.folds.length).toBe(2)
    expect(unfoldAll(mAll.content, mAll.folds).content).toBe(multi)
  })
})
