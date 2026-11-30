// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { cleanHtml, findRe, fmtClock, markFindings, replaceMarks, unmarkFindings } from '../src/apps/skrid/editor'

describe('Skrid — editor.ts (recherche/remplacement, nettoyage)', () => {
  it('cleanHtml : retire scripts et contenteditable', () => {
    expect(cleanHtml('<p>a</p><script>alert(1)</script>')).not.toContain('script')
    expect(cleanHtml('<div contenteditable="true">x</div>')).not.toContain('contenteditable')
    expect(cleanHtml('<p>a</p>')).toContain('<p>a</p>')
  })

  it('findRe : casse, mot entier', () => {
    expect(findRe('le', {}).test('le chat')).toBe(true)
    expect(findRe('Le', { caseSensitive: true }).test('le chat')).toBe(false)
    expect(findRe('le', { caseSensitive: false }).test('Le chat')).toBe(true)
    expect(findRe('l', { wholeWord: true }).test('le chat')).toBe(false)
    expect(findRe('le', { wholeWord: true }).test('un le chat')).toBe(true)
    expect(findRe('chat', { wholeWord: true }).test('chats')).toBe(false)
    expect(findRe('a.b', {}).test('a.b axb')).toBe(true)
    expect(findRe('a.b', {}).test('axb')).toBe(false)
  })

  it('markFindings / unmarkFindings / replaceMarks sur un élément', () => {
    const el = document.createElement('div')
    el.innerHTML = '<p>le chat et le chien</p>'
    const marks = markFindings(el, 'le', {})
    expect(marks.length).toBe(2)
    expect(el.querySelectorAll('mark.skrid-find').length).toBe(2)
    expect(markFindings(el, 'l', { wholeWord: true }).length).toBe(0)
    expect(markFindings(el, 'le', {}).length).toBe(2)
    expect(replaceMarks(el, 'LE', true, 0)).toBe(2)
    expect(el.textContent).toBe('LE chat et LE chien')
    unmarkFindings(el)
    expect(el.querySelectorAll('mark').length).toBe(0)
    expect(el.textContent).toBe('LE chat et LE chien')
    el.innerHTML = '<p>Abc abc ABC</p>'
    expect(markFindings(el, 'abc', { caseSensitive: true }).length).toBe(1)
    expect(markFindings(el, 'abc', {}).length).toBe(3)
  })

  it('remplacer une seule occurrence (courante)', () => {
    const el = document.createElement('div')
    el.innerHTML = '<p>un deux un</p>'
    markFindings(el, 'un', {})
    expect(replaceMarks(el, 'trois', false, 0)).toBe(1)
    expect(el.textContent).toBe('trois deux un')
  })

  it('fmtClock au format HH:MM', () => {
    expect(fmtClock(new Date(2025, 5, 9, 8, 5).getTime())).toBe('08:05')
  })
})
