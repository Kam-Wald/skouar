// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { searchInHtml, replaceInHtml, searchBook } from '../src/apps/skrid/editor'
import { emptyTabs, openTab, closeTab, togglePinTab, reorderTab, reopenTab, nextAfterClose } from '../src/apps/skrid/tabs'

describe('skrid editor — recherche/remplacement HTML (CDC 6.B livre)', () => {
  it('searchInHtml : compte les occurrences dans le texte uniquement', () => {
    expect(searchInHtml('<p>chat et chat</p><p>chien</p>', 'chat')).toBe(2)
    expect(searchInHtml('<p>Chat</p>', 'chat')).toBe(1)
    expect(searchInHtml('<p>Chat</p>', 'chat', { caseSensitive: true })).toBe(0)
    expect(searchInHtml('<p>chats</p>', 'chat', { wholeWord: true })).toBe(0)
    expect(searchInHtml('<p>chats</p>', 'chat')).toBe(1)
    expect(searchInHtml('<a title="chat">x</a>', 'chat')).toBe(0)
    expect(searchInHtml('', 'chat')).toBe(0)
  })

  it('replaceInHtml : remplace dans les nœuds texte, jamais dans les attributs, conserve le HTML', () => {
    const r = replaceInHtml('<p>chat <b>chat</b></p><a title="chat" href="#">lien</a>', 'chat', 'félin')
    expect(r.count).toBe(2)
    expect(r.html).toContain('<p>félin <b>félin</b></p>')
    expect(r.html).toContain('title="chat"')
    const r2 = replaceInHtml('<p>Chat</p>', 'chat', 'x', { caseSensitive: true })
    expect(r2.count).toBe(0)
    expect(r2.html).toBe('<p>Chat</p>')
    const r3 = replaceInHtml('<p>a$b</p>', 'a$b', '$&x')
    expect(r3.html).toBe('<p>$&amp;x</p>')
  })

  it('searchBook : résultats groupés par page, filtrés à count > 0', () => {
    const docs = [
      { id: 'a', title: 'Chapitre 1', content: '<p>mot ici</p>' },
      { id: 'b', title: 'Chapitre 2', content: '<p>mot et mot</p>' },
      { id: 'c', title: 'Chapitre 3', content: '<p>rien</p>' }
    ]
    const hits = searchBook(docs, 'mot')
    expect(hits.map((h) => h.id)).toEqual(['a', 'b'])
    expect(hits[1].count).toBe(2)
    expect(searchBook(docs, '')).toEqual([])
  })
})

describe('skrid tabs (pur, CDC 5.B)', () => {
  it('open/close/pin/reorder/reopen', () => {
    let t = emptyTabs()
    t = openTab(t, 'a')
    t = openTab(t, 'b')
    t = openTab(t, 'a')
    expect(t.open).toEqual(['a', 'b'])
    t = togglePinTab(t, 'a')
    expect(t.pinned).toEqual(['a'])
    t = closeTab(t, 'a')
    expect(t.open).toEqual(['b'])
    expect(t.closed).toEqual(['a'])
    expect(t.pinned).toEqual(['a'])
    t = reopenTab(t, 'a')
    expect(t.open).toEqual(['b', 'a'])
    expect(t.closed).toEqual([])
    t = reorderTab(t, 'a', 'b')
    expect(t.open).toEqual(['a', 'b'])
    t = togglePinTab(t, 'a')
    expect(t.pinned).toEqual([])
  })

  it('nextAfterClose : voisin le plus proche, jamais null si des onglets restent', () => {
    const t = { open: ['a', 'b', 'c'], pinned: [], closed: [] }
    expect(nextAfterClose(t, 'b', 'b')).toBe('c')
    expect(nextAfterClose(t, 'c', 'c')).toBe('b')
    expect(nextAfterClose(t, 'a', null)).toBe('b')
    expect(nextAfterClose({ open: ['x'], pinned: [], closed: [] }, 'x', 'x')).toBeNull()
  })
})
