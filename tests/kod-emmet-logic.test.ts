// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

describe('Kod — Emmet (logique pure, CDC §6.G)', () => {
  it('expandEmmet html : tag, #id, .class, [attr], {texte}, >, +, ^, *n, $ numéroté', async () => {
    const { expandEmmet, EMMET_CURSOR } = await import('../src/apps/kod/emmet')
    expect(expandEmmet('div#app.cls1.cls2', 'html')).toBe('<div id="app" class="cls1 cls2"></div>')
    expect(expandEmmet('ul>li*3', 'html')).toBe('<ul>\n  <li></li>\n  <li></li>\n  <li></li>\n</ul>')
    expect(expandEmmet('ul>li{item $}*2', 'html')).toBe('<ul>\n  <li>item 1</li>\n  <li>item 2</li>\n</ul>')
    expect(expandEmmet('div>p+a', 'html')).toBe('<div>\n  <p></p>\n</div>\n<a></a>')
    expect(expandEmmet('div>span^b', 'html')).toBe('<div>\n  <span></span>\n</div>\n<b></b>')
    expect(expandEmmet('input[type=text][disabled]', 'html')).toBe('<input type=text disabled></input>')
    expect(expandEmmet('p{Hello}', 'html')).toBe('<p>Hello</p>')
    expect(EMMET_CURSOR).toBe(String.fromCharCode(1))
  })

  it('! = boilerplate HTML5 en français avec curseur dans <title>', async () => {
    const { expandEmmet, EMMET_CURSOR } = await import('../src/apps/kod/emmet')
    const r = expandEmmet('!', 'html')!
    expect(r).toContain('<!doctype html>')
    expect(r).toContain('<html lang="fr">')
    expect(r).toContain(`<title>${EMMET_CURSOR}</title>`)
    expect(r.split(EMMET_CURSOR).join('')).toContain('<title></title>')
  })

  it('css : abbr → bloc avec curseur ; entrée invalide → null', async () => {
    const { expandEmmet, EMMET_CURSOR } = await import('../src/apps/kod/emmet')
    expect(expandEmmet('m-10', 'css')).toBe(`m-10 {\n${EMMET_CURSOR}\n}`)
    expect(expandEmmet('color:red;', 'css')).toBe(null)
    expect(expandEmmet('div>p', 'css')).toBe(null)
  })

  it('langages non supportés → null ; emmetLangOf via extension', async () => {
    const { expandEmmet, emmetLangOf } = await import('../src/apps/kod/emmet')
    expect(expandEmmet('div>p', 'javascript')).toBe(null)
    expect(expandEmmet('div>p', 'markdown')).toBe(null)
    expect(emmetLangOf('a.html')).toBe('html')
    expect(emmetLangOf('a.vue')).toBe('html')
    expect(emmetLangOf('a.svelte')).toBe('html')
    expect(emmetLangOf('a.xml')).toBe('xml')
    expect(emmetLangOf('a.css')).toBe('css')
    expect(emmetLangOf('a.scss')).toBe('css')
    expect(emmetLangOf('a.ts')).toBe(null)
    expect(emmetLangOf('a.md')).toBe(null)
  })

  it('emmetPrefix : extrait le préfixe de la ligne courante jusqu’au curseur', async () => {
    const { emmetPrefix } = await import('../src/apps/kod/emmet')
    expect(emmetPrefix('xx div>p yy', 8)).toBe('xx div>p')
    expect(emmetPrefix('abc\n  ul>li', 11)).toBe('  ul>li')
  })
})
