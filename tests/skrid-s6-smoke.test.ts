// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const settle = async (React: typeof import('react')): Promise<void> => {
  await flush(React, 350)
  await flush(React, 700)
}

async function renderApp(seed?: (store: typeof import('../src/apps/skrid/store')) => Promise<void>) {
  const store = await import('../src/apps/skrid/store')
  await store.clearAll()
  localStorage.clear()
  localStorage.setItem('skouar:skrid:mode', 'roman')
  if (seed) await seed(store)
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const SkridApp = (await import('../src/apps/skrid/SkridApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/skrid'] }, React.createElement(SkridApp)))
  })
  await flush(React, 300)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const go = async (label: string): Promise<void> => {
    await React.act(async () => {
      btn(label)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 250)
  }
  const tab = async (label: string): Promise<void> => {
    const t = Array.from(div.querySelectorAll('.skrid-ribbon-tab')).find((b) => b.textContent === label) as HTMLButtonElement | undefined
    await React.act(async () => {
      t!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 150)
  }
  return { React, root, div, store, btn, go, tab }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setEditorHtml = async (React: typeof import('react'), div: HTMLElement, html: string): Promise<void> => {
  const ed = div.querySelector('.skrid-editor') as HTMLElement
  await React.act(async () => {
    ed.innerHTML = html
    ed.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const caretAtEnd = (div: HTMLElement): void => {
  const ed = div.querySelector('.skrid-editor') as HTMLElement
  const p = ed.querySelector('p') ?? ed
  const tn = p.firstChild && p.firstChild.nodeType === Node.TEXT_NODE ? (p.firstChild as Text) : p.appendChild(document.createTextNode(''))
  const r = document.createRange()
  r.setStart(tn, tn.length)
  r.collapse(true)
  const sel = window.getSelection()!
  sel.removeAllRanges()
  sel.addRange(r)
}

const selectEditorText = (div: HTMLElement, start: number, end: number): void => {
  const ed = div.querySelector('.skrid-editor') as HTMLElement
  const p = ed.querySelector('p')!
  const tn = p.firstChild as Text
  const r = document.createRange()
  r.setStart(tn, start)
  r.setEnd(tn, end)
  const sel = window.getSelection()!
  sel.removeAllRanges()
  sel.addRange(r)
}

const state = async (store: typeof import('../src/apps/skrid/store')) => (await store.db.kv.get('state'))!.value as import('../src/apps/skrid/store').SkridState

describe('Skrid — S6 (smoke jsdom, CDC §5.A/§6.A/§6.C/§6.D/§6.F/§6.G/§8.C/§8.D)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('aperçu paginé multi-pages + en-tête/pied de page avec jetons, zoom Ctrl+molette persisté', async () => {
    const { React, root, div, store, btn } = await renderApp()
    const long = Array.from({ length: 120 }, (_, i) => `<p>Paragraphe ${i} avec du texte pour remplir la page A4 et provoquer la coupure.</p>`).join('')
    await setEditorHtml(React, div, `<h1>Mon chapitre</h1>${long}`)
    await settle(React)
    await click(React, btn('En-tête et pied de page')!)
    await flush(React, 250)
    const head = div.querySelector('input[aria-label="En-tête de page"]') as HTMLInputElement
    const foot = div.querySelector('input[aria-label="Pied de page"]') as HTMLInputElement
    await React.act(async () => {
      setInput(head, '{titre}')
      setInput(foot, 'p. {page}')
    })
    await settle(React)
    let st = await state(store)
    expect(st.pageHeader).toBe('{titre}')
    expect(st.pageFooter).toBe('p. {page}')

    await click(React, btn('Aperçu paginé (pages A4)')!)
    await flush(React, 400)
    const pages = Array.from(div.querySelectorAll('.skrid-page')) as HTMLElement[]
    expect(pages.length).toBeGreaterThan(1)
    expect(pages[0].querySelector('.skrid-page-head')!.textContent).toContain('Chapitre 1')
    expect(pages[1].querySelector('.skrid-page-foot')!.textContent).toContain('p. 2')
    expect(pages[0].querySelector('.skrid-page-foot')!.textContent).toContain(`1 / ${pages.length}`)

    const col = div.querySelector('.skrid-sheet-col') as HTMLElement
    await React.act(async () => {
      col.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100 }))
    })
    await settle(React)
    st = await state(store)
    expect(st.zoom).toBeGreaterThan(1)
    await click(React, btn('Aperçu paginé (pages A4)')!)
    await flush(React, 300)
    expect(div.querySelector('.skrid-editor')).toBeTruthy()
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('note de bas de page ¹ + zone Notes + sommaire ☰ inséré et cliquable', async () => {
    const { React, root, div, store, btn, tab } = await renderApp()
    await setEditorHtml(React, div, '<h1>Titre A</h1><p>un texte ici</p>')
    await flush(React, 300)
    caretAtEnd(div)
    await tab('Insertion')
    await click(React, btn('Note de bas de page (¹)')!)
    await flush(React, 250)
    const fnIn = div.querySelector('input[aria-label="Texte de la note de bas de page"]') as HTMLInputElement
    expect(fnIn).toBeTruthy()
    await React.act(async () => {
      setInput(fnIn, 'source importante')
    })
    await click(React, btn('Confirmer la note de bas de page')!)
    await settle(React)
    let st = await state(store)
    const doc = st.docs.find((d) => d.id === st.currentId)!
    expect(doc.content).toContain('skrid-fn')
    expect(Object.values(doc.footnotes ?? {})).toContain('source importante')
    expect(div.querySelector('.skrid-fn-zone')!.textContent).toContain('source importante')

    caretAtEnd(div)
    await click(React, btn('Insérer un sommaire (☰)')!)
    await settle(React)
    st = await state(store)
    expect(st.docs.find((d) => d.id === st.currentId)!.content).toContain('skrid-toc')
    await flush(React, 300)
    const tocBar = div.querySelector('.skrid-toc-bar')
    expect(tocBar).toBeTruthy()
    expect(tocBar!.textContent).toContain('Titre A')
    await click(React, Array.from(tocBar!.querySelectorAll('.skrid-toc-link'))[0])
    await flush(React, 200)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('graphique inséré puis modifié + émoji + caractère spécial + Maj+F3 + alinéa', async () => {
    const { React, root, div, store, btn, tab } = await renderApp()
    await setEditorHtml(React, div, '<p>bonjour</p>')
    await flush(React, 300)
    caretAtEnd(div)
    await tab('Insertion')
    await click(React, btn('Insérer un graphique (📊)')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-chart-pop')).toBeTruthy()
    await click(React, btn('Insérer le graphique')!)
    await settle(React)
    let st = await state(store)
    let doc = st.docs.find((d) => d.id === st.currentId)!
    expect(doc.content).toContain('skrid-chart')
    const chartEl = div.querySelector('.skrid-editor .skrid-chart') as HTMLElement
    expect(chartEl).toBeTruthy()
    await click(React, chartEl)
    await flush(React, 300)
    const csv = div.querySelector('textarea[aria-label="Données du graphique (CSV)"]') as HTMLTextAreaElement
    expect(csv).toBeTruthy()
    await React.act(async () => {
      setInput(csv, 'Catégorie;A\nX;9\nY;1')
    })
    await click(React, btn('Mettre à jour le graphique')!)
    await settle(React)
    st = await state(store)
    doc = st.docs.find((d) => d.id === st.currentId)!
    expect(decodeURIComponent(doc.content.match(/data-chart="([^"]+)"/)![1])).toContain('"values":[9,1]')

    caretAtEnd(div)
    await click(React, btn('Insérer un émoji (🙂)')!)
    await flush(React, 250)
    const emojiBtn = div.querySelector('.skrid-emoji-btn') as HTMLButtonElement
    const emoji = emojiBtn.textContent!
    await click(React, emojiBtn)
    await settle(React)
    st = await state(store)
    expect(st.docs.find((d) => d.id === st.currentId)!.content).toContain(emoji)

    caretAtEnd(div)
    await click(React, btn('Caractères spéciaux français (Ω)')!)
    await flush(React, 250)
    const cq = div.querySelector('input[aria-label="Rechercher un caractère spécial"]') as HTMLInputElement
    await React.act(async () => {
      setInput(cq, 'guillemet')
    })
    await flush(React, 200)
    await click(React, btn('Insérer guillemet ouvrant «')!)
    await settle(React)
    st = await state(store)
    expect(st.docs.find((d) => d.id === st.currentId)!.content).toContain('«')

    await setEditorHtml(React, div, '<p>bonjour le monde</p>')
    await flush(React, 200)
    selectEditorText(div, 0, 7)
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', shiftKey: true, bubbles: true, cancelable: true }))
    })
    await settle(React)
    st = await state(store)
    expect(st.docs.find((d) => d.id === st.currentId)!.content).toContain('BONJOUR')

    await tab('Accueil')
    caretAtEnd(div)
    await click(React, btn('Alinéa (retrait de première ligne)')!)
    await flush(React, 300)
    const p = div.querySelector('.skrid-editor p') as HTMLElement
    expect(p.style.textIndent).toBe('2em')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('Écrivain : chronologie des événements triée + carte des relations (graphe SVG cliquable)', async () => {
    const seed = async (store: typeof import('../src/apps/skrid/store')) => {
      const st = await store.loadSkrid()
      await store.saveSkrid({
        ...st,
        docs: [
          ...st.docs,
          { id: 'e2', title: 'Bataille', content: '', updatedAt: 5, kind: 'fiche', ficheType: 'event', fields: { Nom: 'Bataille', Date: '12/05/1944' } },
          { id: 'e1', title: 'Départ', content: '', updatedAt: 9, kind: 'fiche', ficheType: 'event', fields: { Nom: 'Départ', Date: '03/01/1940' } },
          { id: 'p1', title: 'Fiche Aria', content: '', updatedAt: 1, kind: 'fiche', ficheType: 'perso', fields: { Nom: 'Aria', Relations: 'Lior : ami' } },
          { id: 'p2', title: 'Fiche Lior', content: '', updatedAt: 2, kind: 'fiche', ficheType: 'perso', fields: { Nom: 'Lior', Relations: 'Aria : ennemi' } }
        ]
      })
    }
    const { React, root, div, store, btn, go } = await renderApp(seed)
    await go('Fiches et mémos')
    await click(React, btn('Afficher la chronologie des événements')!)
    await flush(React, 300)
    const items = Array.from(div.querySelectorAll('.skrid-tl-list .skrid-ver-row')) as HTMLButtonElement[]
    expect(items.length).toBe(2)
    expect(items[0].textContent).toContain('Départ')
    expect(items[1].textContent).toContain('Bataille')
    await click(React, items[0])
    await flush(React, 300)
    let st = await state(store)
    expect(st.currentId).toBe('e1')

    await go('Fiches et mémos')
    await click(React, btn('Afficher la carte des relations')!)
    await flush(React, 400)
    const svg = div.querySelector('svg.skrid-graph') as SVGElement
    expect(svg).toBeTruthy()
    expect(svg.querySelectorAll('.skrid-graph-node').length).toBe(2)
    expect(svg.querySelectorAll('.skrid-graph-edge').length).toBe(2)
    expect(svg.textContent).toContain('ami')
    await click(React, svg.querySelector('.skrid-graph-node') as unknown as HTMLElement)
    await flush(React, 300)
    st = await state(store)
    expect(['p1', 'p2']).toContain(st.currentId)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)
})
