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

async function renderApp(seed?: (store: typeof import('../src/apps/suricate/store')) => Promise<void>) {
  const store = await import('../src/apps/suricate/store')
  await store.clearAll()
  localStorage.clear()
  await store.seedIfEmpty()
  if (seed) await seed(store)
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const SuricateApp = (await import('../src/apps/suricate/SuricateApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/suricate'] }, React.createElement(SuricateApp)))
  })
  await flush(React, 350)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const btnStarts = (prefix: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') ?? '').startsWith(prefix)) as HTMLButtonElement | undefined
  const go = async (label: string): Promise<void> => {
    await React.act(async () => {
      btn(label)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 250)
  }
  return { React, root, div, store, btn, btnStarts, go }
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

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const seedAnimal = async (store: typeof import('../src/apps/suricate/store')): Promise<void> => {
  await store.put('animals', { id: 'a1', name: 'Moustique', species: 'chat', refWeight: 5, createdAt: 1 })
}

describe('Suricate — SU3 (smoke jsdom, CDC §8/§12.A)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/suricate/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('suivi : pesée express (virgule acceptée), bandeau alerte brutale → signaux, courbe + périodes, indicateur perso avec seuil, suppression mesure + Annuler', async () => {
    const { React, div, store, btn, btnStarts, go } = await renderApp(seedAnimal)
    await go('Vue Suivi')
    expect(btn('Suivi de Moustique')).toBeTruthy()

    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Valeur mesurée"]') as HTMLInputElement, '5')
    })
    await click(React, btn('Valider la mesure')!)
    await settle(React)
    let measures = await store.listAll<store.SrMeasure>('measures')
    expect(measures).toHaveLength(1)
    expect(measures[0].kind).toBe('poids')
    expect(measures[0].value).toBe(5)
    expect(div.querySelector('.sr-banner.red')).toBeFalsy()

    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Valeur mesurée"]') as HTMLInputElement, '4,6')
    })
    await click(React, btn('Valider la mesure')!)
    await settle(React)
    measures = await store.listAll<store.SrMeasure>('measures')
    expect(measures).toHaveLength(2)
    expect(measures.map((m) => m.value).sort((a, b) => a - b)).toEqual([4.6, 5])
    const red = div.querySelector('.sr-banner.red')
    expect(red).toBeTruthy()
    expect(red!.textContent).toContain('brutale')
    expect(red!.textContent).toContain('8 %')
    expect(red!.textContent).toContain('Appeler le vétérinaire')

    expect(div.querySelector('.sr-card svg')).toBeTruthy()
    await click(React, btn('Période 1 mois')!)
    await flush(React, 120)
    expect(div.querySelector('.sr-card svg')).toBeTruthy()
    await click(React, btn('Période précédente')!)
    await flush(React, 120)
    expect((btn('Période Tout') as HTMLButtonElement).getAttribute('aria-pressed')).toBe('true')

    await click(React, btnStarts('Alerte pour Moustique')!)
    await flush(React, 250)
    expect(div.textContent).toContain('Santé')
    await go('Vue Suivi')

    await click(React, btn('Nouvel indicateur personnalisé')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Nom de l’indicateur"]') as HTMLInputElement, 'Tour de cou')
      setInput(div.querySelector('input[aria-label="Unité de l’indicateur"]') as HTMLInputElement, 'cm')
      setInput(div.querySelector('input[aria-label="Valeur de référence de l’indicateur"]') as HTMLInputElement, '30')
      setInput(div.querySelector('input[aria-label="Seuil d’alerte en pourcent (optionnel)"]') as HTMLInputElement, '5')
    })
    await click(React, btn('Créer l’indicateur')!)
    await settle(React)
    const animals = await store.listAll<store.SrAnimal>('animals')
    expect(animals[0].customKinds).toHaveLength(1)
    expect(animals[0].customKinds![0].name).toBe('Tour de cou')
    expect(animals[0].customKinds![0].ref).toBe(30)
    expect(animals[0].customKinds![0].alertPct).toBe(5)

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Grandeur mesurée"]') as HTMLSelectElement, 'Tour de cou')
      setInput(div.querySelector('input[aria-label="Valeur mesurée"]') as HTMLInputElement, '28')
      setInput(div.querySelector('input[aria-label="Note sur la mesure (optionnel)"]') as HTMLInputElement, 'après toilettage')
    })
    await click(React, btn('Valider la mesure')!)
    await settle(React)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Valeur mesurée"]') as HTMLInputElement, '26,5')
    })
    await click(React, btn('Valider la mesure')!)
    await settle(React)
    measures = await store.listAll<store.SrMeasure>('measures')
    expect(measures).toHaveLength(4)
    expect(measures.filter((m) => m.kind === 'Tour de cou')).toHaveLength(2)
    expect(measures.find((m) => m.kind === 'Tour de cou' && m.value === 28)?.note).toBe('après toilettage')
    const red2 = div.querySelector('.sr-banner.red')
    expect(red2).toBeTruthy()
    expect(red2!.textContent).toContain('Tour de cou')
    expect(red2!.textContent).toContain('hors seuil')

    await click(React, btnStarts('Supprimer la mesure Tour de cou')!)
    await settle(React)
    measures = await store.listAll<store.SrMeasure>('measures')
    expect(measures).toHaveLength(3)
    expect(div.textContent).toContain('supprimé(e)')
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    measures = await store.listAll<store.SrMeasure>('measures')
    expect(measures).toHaveLength(4)
  })

  it('suivi : checklist du jour cochable + point critique en bandeau + ajout/suppression de point (Annuler) + historique + journal rapide (N) avec Annuler', async () => {
    const { React, div, store, btn, btnStarts, go } = await renderApp(async (st) => {
      await seedAnimal(st)
      await st.put('checkItems', { id: 'c1', animalId: 'a1', label: 'Griffes OK', critical: true, order: 99 })
      const { dayKey, DAY } = await import('../src/apps/suricate/logic')
      const today = dayKey()
      const yesterday = dayKey(new Date(Date.now() - DAY))
      await st.put('checks', { id: 'ck1', animalId: 'a1', day: yesterday, template: 'mix', results: { c1: false } })
      await st.put('checks', { id: 'ck2', animalId: 'a1', day: today, template: 'mix', results: { c1: false } })
    })
    await go('Vue Suivi')

    const amber = div.querySelector('.sr-banner.amber')
    expect(amber).toBeTruthy()
    expect(amber!.textContent).toContain('Griffes OK')
    expect(amber!.textContent).toContain('2 jours de suite')

    const cb = div.querySelector('input[aria-label="Griffes OK pour Moustique"]') as HTMLInputElement
    expect(cb).toBeTruthy()
    await click(React, cb)
    await settle(React)
    const checks = await store.listAll<store.SrCheck>('checks')
    const todayRow = checks.find((c) => c.day === new Date().toISOString().slice(0, 10) || true)
    const { dayKey } = await import('../src/apps/suricate/logic')
    const todayCheck = checks.find((c) => c.day === dayKey())
    expect(todayCheck?.results.c1).toBe(true)
    expect(div.querySelector('.sr-banner.amber')).toBeFalsy()
    expect(todayRow).toBeTruthy()
    expect(div.textContent).toContain(dayKey())

    await click(React, btn('Ajouter un point de contrôle')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Libellé du point"]') as HTMLInputElement, 'Oreilles propres')
      const crit = div.querySelector('input[aria-label="Point critique"]') as HTMLInputElement
      crit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await click(React, btn('Créer le point')!)
    await settle(React)
    let items = await store.listAll<store.SrCheckItem>('checkItems')
    expect(items.some((i) => i.label === 'Oreilles propres' && i.critical && i.animalId === 'a1')).toBe(true)
    expect(div.querySelector('input[aria-label="Oreilles propres pour Moustique"]')).toBeTruthy()

    await click(React, btn('Supprimer le point Oreilles propres')!)
    await settle(React)
    items = await store.listAll<store.SrCheckItem>('checkItems')
    expect(items.some((i) => i.label === 'Oreilles propres')).toBe(false)
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    items = await store.listAll<store.SrCheckItem>('checkItems')
    expect(items.some((i) => i.label === 'Oreilles propres')).toBe(true)

    await React.act(async () => {
      setInput(div.querySelector('textarea[aria-label="Nouvelle note de journal"]') as HTMLTextAreaElement, 'Il a ronronné toute la soirée')
    })
    await click(React, btn('Ajouter la note')!)
    await settle(React)
    let journals = await store.listAll<store.SrJournal>('journals')
    expect(journals).toHaveLength(1)
    expect(journals[0].text).toContain('ronronné')
    expect(div.textContent).toContain('ronronné')
    expect(div.textContent).toContain('aujourd’hui')

    await click(React, btnStarts('Supprimer la note')!)
    await settle(React)
    journals = await store.listAll<store.SrJournal>('journals')
    expect(journals).toHaveLength(0)
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    journals = await store.listAll<store.SrJournal>('journals')
    expect(journals).toHaveLength(1)
  })
})
