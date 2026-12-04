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

async function renderApp(seedDaily = false) {
  const store = await import('../src/apps/skrid/store')
  await store.clearAll()
  localStorage.clear()
  localStorage.setItem('skouar:skrid:mode', 'roman')
  if (seedDaily) {
    const st = await store.loadSkrid()
    const d = new Date()
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const d2 = new Date()
    d2.setDate(d2.getDate() - 1)
    const k2 = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`
    await store.saveSkrid({ ...st, daily: { [k]: 120, [k2]: 80 } })
  }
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
  const go = async (label: string): Promise<void> => {
    await React.act(async () => {
      btn(label)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 350)
  }
  return { React, root, div, store, btn, go }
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

const dnd = async (React: typeof import('react'), from: HTMLElement, to: HTMLElement): Promise<void> => {
  await React.act(async () => {
    from.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
  })
  await React.act(async () => {
    to.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
  })
  await flush(React, 250)
}

const state = async (store: typeof import('../src/apps/skrid/store')) => (await store.db.kv.get('state'))!.value as import('../src/apps/skrid/store').SkridState
const rowOf = (div: HTMLElement, title: string): HTMLElement =>
  Array.from(div.querySelectorAll('.skrid-plan-row')).find((r) => r.textContent?.includes(title)) as HTMLElement

describe('Skrid — S3 Écrivain + Stats + templates (smoke jsdom, CDC §8/§9/§10)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skrid/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('plan : nouveau chapitre, objectif 🎯 persisté, ↑↓ réordonne, drag & drop, promotion page→chapitre, suppression confirmée', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    await go('Vue Écrivain')
    expect(rowOf(div, 'Chapitre 1')).toBeTruthy()

    await go('Nouveau chapitre')
    await go('Nouveau chapitre')
    let st = await state(store)
    const chapters = st.docs.filter((d) => d.kind === 'chapter')
    expect(chapters.length).toBe(2)

    const row = rowOf(div, 'Nouveau chapitre')
    const targetIn = row.querySelector('input[aria-label^="Objectif de mots"]') as HTMLInputElement
    await React.act(async () => {
      setInput(targetIn, '1500')
    })
    await flush(React, 400)
    st = await state(store)
    expect(st.docs.find((d) => d.kind === 'chapter' && d.wordTarget === 1500)).toBeTruthy()

    const [first, ...rest] = st.docs.filter((d) => d.kind === 'chapter')
    await click(React, btn(`Descendre ${first.title}`)!)
    await flush(React, 400)
    st = await state(store)
    expect(st.docs.filter((d) => d.kind === 'chapter')[0].id).toBe(rest[0].id)

    const rows = Array.from(div.querySelectorAll('.skrid-plan-row'))
    const planBefore = store.orderedDocs(st.docs.filter((d) => d.kind !== 'fiche' && d.kind !== 'memo')).map((d) => d.id)
    const draggedId = planBefore[2]
    await dnd(React, rows[2], rows[0])
    st = await state(store)
    const planAfter = store.orderedDocs(st.docs.filter((d) => d.kind !== 'fiche' && d.kind !== 'memo')).map((d) => d.id)
    expect(planAfter[0]).toBe(draggedId)
    expect(planAfter).not.toEqual(planBefore)

    await click(React, btn('Promouvoir Chapitre 1 en chapitre')!)
    await flush(React, 400)
    st = await state(store)
    expect(st.docs.find((d) => d.title === 'Chapitre 1')?.kind).toBe('chapter')

    await click(React, btn('Supprimer Nouveau chapitre')!)
    await flush(React, 100)
    await click(React, btn('Confirmer la suppression de Nouveau chapitre')!)
    await flush(React, 400)
    st = await state(store)
    expect(st.docs.filter((d) => d.kind === 'chapter').length).toBe(2)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('fiches & mémos : création, formulaire Personnage (champs + Relations), épinglage, mémo ; galerie templates 31 → nouvelle page pré-remplie', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    await go('Vue Écrivain')
    await go('Nouvelle fiche')
    await go('Nouveau mémo')
    let st = await state(store)
    expect(st.docs.some((d) => d.kind === 'fiche' && d.ficheType === 'perso')).toBe(true)
    expect(st.docs.some((d) => d.kind === 'memo')).toBe(true)

    await click(React, btn('Ouvrir la fiche Nouvelle fiche')!)
    await flush(React, 250)
    expect(div.querySelector('.skrid-fiche-form')).toBeTruthy()
    const nom = div.querySelector('input[aria-label="Champ Nom"]') as HTMLInputElement
    const rel = div.querySelector('textarea[aria-label="Champ Relations"]') as HTMLTextAreaElement
    await React.act(async () => {
      setInput(nom, 'Aria')
      setInput(rel, 'Lior : ami')
    })
    await flush(React, 400)
    st = await state(store)
    const fiche = st.docs.find((d) => d.kind === 'fiche')!
    expect(fiche.fields?.Nom).toBe('Aria')
    expect(fiche.fields?.Relations).toBe('Lior : ami')
    await click(React, btn('Épingler')!)
    await flush(React, 400)
    st = await state(store)
    expect(st.docs.find((d) => d.kind === 'fiche')?.pinned).toBe(true)

    await go('Vue Écrivain')
    await go('Ouvrir la galerie de templates')
    expect(div.querySelectorAll('.skrid-tpl-card').length).toBe(31)
    await click(React, btn('Créer depuis le template Lettre de motivation')!)
    await flush(React, 400)
    st = await state(store)
    const tpl = st.docs.find((d) => d.title === 'Lettre de motivation')!
    expect(tpl.content).toContain('candidature')
    expect(st.currentId).toBe(tpl.id)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('stats : barres par page, total, graphe 14 jours, streak 🔥 2', async () => {
    const { React, root, div, store, go } = await renderApp(true)
    await go('Vue Stats')
    expect(div.querySelectorAll('.skrid-bar-row').length).toBe(1)
    expect(div.textContent).toContain('mots')
    expect(div.querySelectorAll('.skrid-day-col').length).toBe(14)
    expect(div.textContent).toContain('🔥 2 jours')
    const st = await state(store)
    expect(st.daily && Object.keys(st.daily).length).toBe(2)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
