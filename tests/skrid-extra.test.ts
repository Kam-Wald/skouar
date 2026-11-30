// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { ficheHtml, htmlToMarkdown, lastNDays, standaloneHtml, streakOf, stripHtml, todayKey, wordCount, wordHtml } from '../src/apps/skrid/extra'
import { createDoc, type SkridDoc } from '../src/apps/skrid/store'

describe('Skrid — extra.ts (logique pure, CDC 2.B)', () => {
  it('stripHtml / wordCount', () => {
    expect(stripHtml('<p>Bonjour <b>le</b> monde</p>').replace(/\s+/g, ' ').trim()).toBe('Bonjour le monde')
    expect(wordCount('<p>Bonjour le monde</p>')).toBe(3)
    expect(wordCount('')).toBe(0)
    expect(wordCount('<p>' + String.fromCharCode(160) + '</p>')).toBe(0)
    expect(wordCount('<h2>Titre</h2><p>un deux trois</p>')).toBe(4)
  })

  it('todayKey au format AAAA-MM-JJ', () => {
    expect(todayKey(new Date(2025, 5, 9))).toBe('2025-06-09')
    expect(todayKey(new Date(2025, 0, 31))).toBe('2025-01-31')
  })

  it('streakOf : série de jours consécutifs avec des mots', () => {
    const daily: Record<string, number> = {}
    const d = new Date()
    for (let i = 0; i < 3; i++) {
      const dd = new Date(d)
      dd.setDate(d.getDate() - i)
      daily[todayKey(dd)] = 100
    }
    expect(streakOf(daily)).toBe(3)
    expect(streakOf({})).toBe(0)
    const d2 = new Date()
    d2.setDate(d2.getDate() - 1)
    expect(streakOf({ [todayKey(d2)]: 50 })).toBe(1)
  })

  it('lastNDays : n jours glissants, clés + libellés', () => {
    const days = lastNDays({ [todayKey()]: 42 }, 14)
    expect(days.length).toBe(14)
    expect(days[13].key).toBe(todayKey())
    expect(days[13].words).toBe(42)
    expect(days[0].words).toBe(0)
    expect(days[13].full).toMatch(/^\p{L}+ \d{1,2} \p{L}+$/u)
  })

  it('htmlToMarkdown : titres, gras, listes, tableaux, liens, code', () => {
    const md = htmlToMarkdown('<h1>Titre</h1><p>Du <b>gras</b> et de l’<i>italique</i>.</p><ul><li>a</li><li class="task done">fait</li></ul><ol><li>un</li><li>deux</li></ol><pre>code()</pre><p><a href="https://x.fr">lien</a></p><table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>')
    expect(md).toContain('# Titre')
    expect(md).toContain('**gras**')
    expect(md).toContain('*italique*')
    expect(md).toContain('- a')
    expect(md).toContain('- [x] fait')
    expect(md).toContain('1. un')
    expect(md).toContain('2. deux')
    expect(md).toContain('```')
    expect(md).toContain('code()')
    expect(md).toContain('[lien](https://x.fr)')
    expect(md).toContain('| a | b |')
    expect(md).toContain('| --- | --- |')
  })

  it('standaloneHtml / wordHtml : échappement du titre, structure autonome', () => {
    const html = standaloneHtml('Chapitre <1>', 'Mon livre', '<p>contenu</p>')
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('Chapitre &lt;1&gt;')
    expect(html).toContain('Mon livre')
    expect(html).toContain('<p>contenu</p>')
    expect(html).not.toContain('Chapitre <1>')
    const w = wordHtml('Titre', '<p>x</p>')
    expect(w).toContain('xmlns:w="urn:schemas-microsoft-com:office:word"')
    expect(w).toContain('<p>x</p>')
  })

  it('ficheHtml : table des champs du type de fiche', () => {
    const d: SkridDoc = { ...createDoc('Aria'), kind: 'fiche', ficheType: 'perso', fields: { Nom: 'Aria', Rôle: 'Héroïne' } }
    const html = ficheHtml(d)
    expect(html).toContain('🧍 Aria')
    expect(html).toContain('<em>Personnage</em>')
    expect(html).toContain('Aria')
    expect(html).toContain('<th>Rôle</th><td>Héroïne</td>')
    expect(html).toContain('<th>Âge</th>')
  })
})
