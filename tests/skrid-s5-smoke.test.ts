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

async function renderApp() {
  const store = await import('../src/apps/skrid/store')
  await store.clearAll()
  localStorage.clear()
  localStorage.setItem('skouar:skrid:mode', 'roman')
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

const btnText = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined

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

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const setEditorHtml = async (React: typeof import('react'), div: HTMLElement, html: string): Promise<void> => {
  const ed = div.querySelector('.skrid-editor') as HTMLElement
  await React.act(async () => {
    ed.innerHTML = html
    ed.dispatchEvent(new Event('input', { bubbles: true }))
  })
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

const caretAt = (div: HTMLElement, offset: number): void => {
  const ed = div.querySelector('.skrid-editor') as HTMLElement
  const p = ed.querySelector('p')!
  const tn = p.firstChild as Text
  const r = document.createRange()
  r.setStart(tn, offset)
  r.collapse(true)
  const sel = window.getSelection()!
  sel.removeAllRanges()
  sel.addRange(r)
}

const state = async (store: typeof import('../src/apps/skrid/store')) => (await store.db.kv.get('state'))!.value as import('../src/apps/skrid/store').SkridState

describe('Skrid — S5 (smoke jsdom, CDC §5.B/§6.B/§6.H/§7)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('onglets : ouvrir/épingler/réordonner/fermer/réouvrir + pastille « modifié »', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    await go('Nouvelle page')
    await go('Nouvelle page')
    await flush(React, 300)
    let tabs = Array.from(div.querySelectorAll('.skrid-tab')) as HTMLElement[]
    expect(tabs.length).toBe(3)
    expect(div.querySelector('.skrid-tab.active .skrid-tab-title')!.textContent).toBe('Page 2')

    await click(React, btn('Épingler l\'onglet Page 1')!)
    await flush(React, 200)
    tabs = Array.from(div.querySelectorAll('.skrid-tab')) as HTMLElement[]
    expect(tabs[0].classList.contains('pinned')).toBe(true)
    expect(tabs[0].querySelector('.skrid-tab-title')!.textContent).toBe('Page 1')

    const before = tabs.map((t) => t.querySelector('.skrid-tab-title')!.textContent)
    await React.act(async () => {
      tabs[2].dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
    })
    await React.act(async () => {
      tabs[1].dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    })
    await flush(React, 300)
    const after = Array.from(div.querySelectorAll('.skrid-tab')).map((t) => t.querySelector('.skrid-tab-title')!.textContent)
    expect(after).not.toEqual(before)

    await click(React, btn('Fermer l\'onglet Chapitre 1')!)
    await flush(React, 300)
    expect(Array.from(div.querySelectorAll('.skrid-tab')).length).toBe(2)
    const reopen = btn('Réouvrir un onglet fermé')!
    expect(reopen).toBeTruthy()
    await click(React, reopen)
    await flush(React, 200)
    await click(React, btn('Réouvrir Chapitre 1')!)
    await flush(React, 300)
    expect(Array.from(div.querySelectorAll('.skrid-tab')).length).toBe(3)

    await setEditorHtml(React, div, '<p>texte modifié</p>')
    await flush(React, 120)
    expect(div.querySelector('.skrid-tab.active .skrid-tab-dot')).toBeTruthy()
    await settle(React)
    expect(div.querySelector('.skrid-tab.active .skrid-tab-dot')).toBeFalsy()
    const st = await state(store)
    expect(st.tabs!.open.length).toBe(3)
    expect(st.tabs!.closed.length).toBe(0)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('recherche « Tout le livre » : résultats groupés par page, clic ouvre, « Tout remplacer » global', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    await setEditorHtml(React, div, '<p>mot un mot</p>')
    await settle(React)
    await go('Nouvelle page')
    await setEditorHtml(React, div, '<p>mot deux</p>')
    await settle(React)

    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    await flush(React, 300)
    expect(div.querySelector('.skrid-find')).toBeTruthy()
    const scopeSel = div.querySelector('select[aria-label="Étendue de la recherche"]') as HTMLSelectElement
    await React.act(async () => {
      setSelect(scopeSel, 'book')
    })
    await flush(React, 150)
    const q = div.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement
    await React.act(async () => {
      setInput(q, 'mot')
    })
    await flush(React, 400)
    const hits = Array.from(div.querySelectorAll('.skrid-find-hit')) as HTMLButtonElement[]
    expect(hits.length).toBe(2)
    expect(hits[0].getAttribute('aria-label')).toContain('2 occurrence')
    await click(React, hits[0])
    await flush(React, 400)
    const st0 = await state(store)
    expect(st0.docs.find((d) => d.id === st0.currentId)!.content).toContain('mot un mot')

    const repl = div.querySelector('input[aria-label="Remplacer par"]') as HTMLInputElement
    await React.act(async () => {
      setInput(repl, 'ITEM')
    })
    await click(React, btnText(div, 'Tout remplacer')!)
    await settle(React)
    const st1 = await state(store)
    const pages = st1.docs.filter((d) => !d.kind)
    expect(pages.every((d) => !d.content.includes('mot') && d.content.includes('ITEM'))).toBe(true)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('commentaire en marge (sélection → 💬 → popover → supprimer) + @mention insérée et cliquable', async () => {
    const { React, root, div, store, btn, go, tab } = await renderApp()
    await go('Vue Écrivain')
    await go('Nouvelle fiche')
    await flush(React, 300)
    await go('Ouvrir la page Chapitre 1')
    await flush(React, 300)
    await setEditorHtml(React, div, '<p>bonjour le monde</p>')
    await flush(React, 300)
    selectEditorText(div, 11, 16)
    await tab('Insertion')
    await click(React, btn('Ajouter un commentaire sur la sélection (💬)')!)
    await flush(React, 250)
    const comIn = div.querySelector('input[aria-label="Texte du commentaire"]') as HTMLInputElement
    expect(comIn).toBeTruthy()
    await React.act(async () => {
      setInput(comIn, 'note perso')
    })
    await click(React, btn('Confirmer le commentaire')!)
    await settle(React)
    let st = await state(store)
    const doc = st.docs.find((d) => d.id === st.currentId)!
    expect(doc.content).toContain('skrid-comment')
    expect(Object.values(doc.comments ?? {}).map((c) => c.text)).toContain('note perso')

    const mark = div.querySelector('mark.skrid-comment') as HTMLElement
    await click(React, mark)
    await flush(React, 250)
    expect(div.querySelector('.skrid-com-pop')!.textContent).toContain('note perso')
    await click(React, btn('Supprimer le commentaire')!)
    await settle(React)
    st = await state(store)
    expect(Object.keys(st.docs.find((d) => d.id === st.currentId)!.comments ?? {}).length).toBe(0)

    await setEditorHtml(React, div, '<p>test @</p>')
    await flush(React, 200)
    caretAt(div, 6)
    await React.act(async () => {
      const ed = div.querySelector('.skrid-editor') as HTMLElement
      ed.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush(React, 300)
    expect(div.querySelector('.skrid-men-pop')).toBeTruthy()
    await click(React, btn('Mentionner Nouvelle fiche')!)
    await settle(React)
    st = await state(store)
    const doc2 = st.docs.find((d) => d.id === st.currentId)!
    expect(doc2.content).toContain('skrid-mention')
    const ficheId = st.docs.find((d) => d.kind === 'fiche')!.id
    expect(doc2.content).toContain(`data-doc="${ficheId}"`)
    const span = div.querySelector('span.skrid-mention') as HTMLElement
    await click(React, span)
    await flush(React, 400)
    st = await state(store)
    expect(st.currentId).toBe(ficheId)
    expect(div.querySelector('.skrid-fiche-form')).toBeTruthy()
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)

  it('modes : focus (classe), lecture A+/A− + Échap, machine à écrire, panneau « ? »', async () => {
    const { React, root, div, btn, tab } = await renderApp()
    await tab('Écriture')
    await click(React, btn('Mode focus 🎯 (chrome masqué)')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-doc')!.classList.contains('skrid-mode-focus')).toBe(true)
    await click(React, btn('Mode focus 🎯 (chrome masqué)')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-doc')!.classList.contains('skrid-mode-focus')).toBe(false)

    await click(React, btn('Mode lecture 📖 (A−/A+, Échap quitte)')!)
    await flush(React, 250)
    const docEl = div.querySelector('.skrid-doc')!
    expect(docEl.classList.contains('skrid-mode-read')).toBe(true)
    const ed = div.querySelector('.skrid-editor') as HTMLElement
    expect(ed.style.fontSize).toBe('18px')
    await click(React, btn('Augmenter la taille en lecture')!)
    await flush(React, 200)
    expect(ed.style.fontSize).toBe('20px')
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(React, 200)
    expect(div.querySelector('.skrid-doc')!.classList.contains('skrid-mode-read')).toBe(false)

    await click(React, btn('Mode machine à écrire ⌨️ (curseur fixe)')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-doc')!.classList.contains('skrid-tw')).toBe(true)

    await click(React, btn('Aide-mémoire des raccourcis (?)') ?? btn('Aide-mémoire des raccourcis')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-help-pop')!.textContent).toContain('Ctrl+B')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 30000)
})
