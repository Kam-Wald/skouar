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
  await flush(React, 250)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const tab = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('.skrid-ribbon-tab')).find((b) => b.textContent === label) as HTMLButtonElement | undefined
  return { React, root, div, store, btn, tab }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const pressKey = async (React: typeof import('react'), init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setEditorHtml = async (React: typeof import('react'), div: HTMLElement, html: string): Promise<void> => {
  const ed = div.querySelector('.skrid-editor') as HTMLDivElement
  await React.act(async () => {
    ed.innerHTML = html
    ed.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const state = async (store: typeof import('../src/apps/skrid/store')) => (await store.db.kv.get('state'))!.value as import('../src/apps/skrid/store').SkridState

describe('Skrid — S2 éditeur (smoke jsdom, CDC §5/§6)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
    // jsdom n'implémente pas execCommand : on le stubbe en espion
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('feuille A4 + règles + ruban 5 onglets repliable ; frappe → autosave « sauvegardé à HH:MM » + kv + compteur ; daily incrémenté', async () => {
    const { React, root, div, store, btn, tab } = await renderApp()
    expect(div.querySelector('.skrid-sheet')).toBeTruthy()
    expect(div.querySelectorAll('.skrid-tick-h').length).toBe(22)
    expect(div.querySelectorAll('.skrid-tick-v').length).toBe(30)
    expect(div.querySelector('.skrid-editor')?.getAttribute('contenteditable')).toBe('true')
    for (const t of ['Accueil', 'Insertion', 'Styles', 'Écriture', 'Export']) expect(tab(t)).toBeTruthy()

    await click(React, btn('Replier le ruban')!)
    await flush(React, 60)
    expect(div.querySelector('.skrid-ribbon')).toBeFalsy()
    await click(React, btn('Déplier le ruban')!)
    await flush(React, 60)
    expect(div.querySelector('.skrid-ribbon')).toBeTruthy()

    await setEditorHtml(React, div, '<p>' + Array.from({ length: 30 }, (_, i) => 'mot' + i).join(' ') + '</p>')
    await flush(React, 500)
    const st = await state(store)
    expect(st.docs[0].content).toContain('mot29')
    expect(div.querySelector('.skrid-statusbar')?.textContent).toContain('30 mots')
    expect(div.querySelector('.skrid-saved')?.textContent).toMatch(/sauvegardé à \d{2}:\d{2}/)
    const k = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
    expect((st.daily?.[k] ?? 0)).toBeGreaterThan(0)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('ruban : gras via execCommand ; onglet Insertion → tableau 2×2 inséré (insertHTML) ; onglet Écriture → objectif persisté', async () => {
    const { React, root, div, store, btn, tab } = await renderApp()
    const exec = (document as unknown as { execCommand: ReturnType<typeof vi.fn> }).execCommand
    await click(React, btn('Gras (Ctrl+B)')!)
    await flush(React, 200)
    expect(exec).toHaveBeenCalledWith('bold', false, undefined)

    await click(React, tab('Insertion')!)
    await flush(React, 60)
    await click(React, btn('Insérer un tableau')!)
    await flush(React, 60)
    const rows = div.querySelector('input[aria-label="Nombre de lignes du tableau"]') as HTMLInputElement
    const cols = div.querySelector('input[aria-label="Nombre de colonnes du tableau"]') as HTMLInputElement
    await React.act(async () => {
      setInput(rows, '2')
      setInput(cols, '2')
    })
    const inserer = Array.from(div.querySelectorAll('.skrid-pop .skrid-btn')).find((b) => b.textContent === 'Insérer') as HTMLButtonElement
    await click(React, inserer)
    await flush(React, 200)
    const call = exec.mock.calls.find((c) => c[0] === 'insertHTML')
    expect(call).toBeTruthy()
    expect(String(call![2])).toContain('<table')
    expect(String(call![2])).toContain('</table>')

    await click(React, tab('Écriture')!)
    await flush(React, 60)
    const target = div.querySelector('input[aria-label="Objectif de mots de la page"]') as HTMLInputElement
    await React.act(async () => {
      setInput(target, '500')
    })
    await flush(React, 400)
    const st = await state(store)
    expect(st.docs[0].wordTarget).toBe(500)
    expect(div.querySelector('.skrid-statusbar')?.textContent).toContain('/ 500')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('Ctrl+F : recherche avec compteur, options Aa / mot entier, remplacer courant + tout, fermeture nettoie les marks', async () => {
    const { React, root, div, store, btn } = await renderApp()
    await setEditorHtml(React, div, '<p>le chat le chien un le</p>')
    await flush(React, 400)
    await pressKey(React, { key: 'f', ctrlKey: true })
    await flush(React, 100)
    const panel = div.querySelector('.skrid-find')
    expect(panel).toBeTruthy()
    const q = panel!.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement
    await React.act(async () => {
      setInput(q, 'le')
    })
    await flush(React, 300)
    expect(panel!.querySelector('.skrid-find-count')?.textContent).toBe('1/3')
    expect(div.querySelectorAll('.skrid-editor mark.skrid-find').length).toBe(3)

    const aa = panel!.querySelector('input[aria-label="Respecter la casse"]') as HTMLInputElement
    await React.act(async () => {
      aa.click()
    })
    await flush(React, 60)
    await React.act(async () => {
      setInput(q, 'Le')
    })
    await flush(React, 300)
    expect(panel!.querySelector('.skrid-find-count')?.textContent).toBe('0')
    const w = panel!.querySelector('input[aria-label="Mot entier"]') as HTMLInputElement
    await React.act(async () => {
      setInput(q, 'l')
    })
    await flush(React, 60)
    await React.act(async () => {
      w.click()
    })
    await flush(React, 300)
    expect(panel!.querySelector('.skrid-find-count')?.textContent).toBe('0')
    await React.act(async () => {
      w.click()
    })
    await flush(React, 60)
    await React.act(async () => {
      aa.click()
    })
    await flush(React, 60)
    await React.act(async () => {
      setInput(q, 'le')
    })
    await flush(React, 300)
    expect(panel!.querySelector('.skrid-find-count')?.textContent).toBe('1/3')

    const r = panel!.querySelector('input[aria-label="Remplacer par"]') as HTMLInputElement
    await React.act(async () => {
      setInput(r, 'LE')
    })
    const toutBtn = Array.from(panel!.querySelectorAll('.skrid-btn')).find((b) => b.textContent === 'Tout remplacer') as HTMLButtonElement
    await click(React, toutBtn)
    await flush(React, 400)
    const st = await state(store)
    expect(st.docs[0].content).toContain('LE chat LE chien un LE')
    expect(panel!.querySelector('.skrid-find-count')?.textContent).toBe('1/3')

    await click(React, btn('Fermer la recherche')!)
    await flush(React, 300)
    expect(div.querySelector('.skrid-find')).toBeFalsy()
    const st2 = await state(store)
    expect(st2.docs[0].content).not.toContain('<mark')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('undo/redo persistés : frappe → annuler revient en arrière (kv), rétablir réapplique ; navigation ‹ › entre pages ; export Markdown capturé', async () => {
    const { React, root, div, store, btn } = await renderApp()
    await setEditorHtml(React, div, '<p>version deux</p>')
    await flush(React, 900)
    await click(React, btn('Annuler (Ctrl+Z)')!)
    await flush(React, 400)
    let st = await state(store)
    expect(st.docs[0].content).toContain('Commence à écrire')
    await click(React, btn('Rétablir (Ctrl+Y)')!)
    await flush(React, 400)
    st = await state(store)
    expect(st.docs[0].content).toContain('version deux')
    const hist = await store.db.kv.get('hist:past')
    expect(Array.isArray(hist?.value)).toBe(true)

    await click(React, btn('Nouvelle page')!)
    await flush(React, 300)
    st = await state(store)
    expect(st.docs.length).toBe(2)
    await click(React, btn('Page précédente')!)
    await flush(React, 300)
    st = await state(store)
    expect(st.currentId).toBe(st.docs[0].id)

    let captured = ''
    const urls: string[] = []
    ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = (b: Blob) => {
      urls.push('blob:x')
      void new Promise<string>((res) => {
        const fr = new FileReader()
        fr.onload = () => res(String(fr.result))
        fr.readAsText(b)
      }).then((t) => {
        captured = t
      })
      return 'blob:x'
    }
    const tab = (label: string): HTMLButtonElement | undefined =>
      Array.from(div.querySelectorAll('.skrid-ribbon-tab')).find((b) => b.textContent === label) as HTMLButtonElement | undefined
    await click(React, tab('Export')!)
    await flush(React, 60)
    await click(React, btn('Exporter la page en Markdown')!)
    await flush(React, 300)
    expect(captured).toContain('version deux')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
