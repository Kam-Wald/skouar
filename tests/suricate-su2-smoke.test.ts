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
  const go = async (label: string): Promise<void> => {
    await React.act(async () => {
      btn(label)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 250)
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

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Suricate — SU2 (smoke jsdom, CDC §6/§7)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/suricate/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('animaux : création guidée (formulaire), carte, fiche (courbe SVG, sections), édition, suppression + Annuler', async () => {
    const { React, root, div, store, btn, go } = await renderApp()
    await click(React, btn('Créer le premier compagnon')!)
    await flush(React, 250)
    expect(div.querySelector('[role="dialog"][aria-label="Nouveau compagnon"]')).toBeTruthy()
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Nom du compagnon"]') as HTMLInputElement, 'Moustique')
      setSelect(div.querySelector('select[aria-label="Espèce"]') as HTMLSelectElement, 'chat')
      setInput(div.querySelector('input[aria-label="Race"]') as HTMLInputElement, 'Européen')
      setInput(div.querySelector('input[aria-label="Date de naissance"]') as HTMLInputElement, '2022-03-15')
      setInput(div.querySelector('input[aria-label="Poids de référence en kg"]') as HTMLInputElement, '4,2')
      setInput(div.querySelector('input[aria-label="Résumé des particularités"]') as HTMLInputElement, 'Allergique au poulet')
    })
    await click(React, btn('Créer le compagnon')!)
    await settle(React)
    let animals = await store.listAll<store.SrAnimal>('animals')
    expect(animals.length).toBe(1)
    expect(animals[0].name).toBe('Moustique')
    expect(animals[0].refWeight).toBe(4.2)
    expect(animals[0].alertConfig?.suddenLossPct).toBe(5)

    // la fiche s'ouvre (onSelect après création)
    expect(div.querySelector('.sr-fiche-head')).toBeTruthy()
    expect(div.textContent).toContain('Allergique au poulet')
    const { ageOf } = await import('../src/apps/suricate/logic')
    expect(div.textContent).toContain(ageOf('2022-03-15'))
    expect(div.querySelector('.blocs-main svg')).toBeFalsy() // pas encore de courbe (0 pesée) — la barre commune contient déjà des icônes SVG
    expect(div.textContent).toContain('pour tracer la courbe')

    // retour liste + édition
    await click(React, btn('Retour à la liste des animaux')!)
    await flush(React, 250)
    expect(div.querySelector('.sr-animal-card')).toBeTruthy()
    await click(React, btn('Fiche de Moustique')!)
    await flush(React, 250)
    await click(React, btn('Éditer Moustique')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Résumé des particularités"]') as HTMLInputElement, 'Gourmand')
    })
    await click(React, btn('Enregistrer les modifications')!)
    await settle(React)
    animals = await store.listAll<store.SrAnimal>('animals')
    expect(animals[0].summary).toBe('Gourmand')

    // suppression + annuler
    await click(React, btn('Supprimer Moustique')!)
    await settle(React)
    expect((await store.listAll<store.SrAnimal>('animals')).length).toBe(0)
    expect(div.textContent).toContain('supprimé')
    await click(React, btn('Annuler la suppression de Moustique')!)
    await settle(React)
    expect((await store.listAll<store.SrAnimal>('animals')).length).toBe(1)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    await store.clearAll()
  }, 30000)

  it('dashboard : bandeau rouge perte de poids, checklist cochable, échéancier, derniers événements, carte avec poids/tendance', async () => {
    const now = Date.now()
    const seed = async (store: typeof import('../src/apps/suricate/store')) => {
      await store.put<store.SrAnimal>('animals', { id: 'a1', name: 'Moustique', species: 'chat', refWeight: 5, createdAt: 1, alertConfig: { suddenLossPct: 5, cumulativeLossPct: 10 } })
      await store.put<store.SrMeasure>('measures', { id: 'm1', animalId: 'a1', at: now - 20 * 86400000, kind: 'poids', value: 5 })
      await store.put<store.SrMeasure>('measures', { id: 'm2', animalId: 'a1', at: now - 86400000, kind: 'poids', value: 4.6 })
      await store.put<store.SrJournal>('journals', { id: 'j1', animalId: 'a1', at: now - 3600000, text: 'Il a bien mangé ce matin' })
      await store.put<store.SrSchedule>('schedules', { id: 's1', animalId: 'a1', label: 'Vaccin annuel', every: 'yearly', nextAt: now + 3 * 86400000, kind: 'vaccin' })
      await store.put<store.SrCheck>('checks', { id: 'c1', animalId: 'a1', day: new Date(now - 86400000).toISOString().slice(0, 10).replace(/-/g, '-'), template: 'mix', results: {} })
    }
    const { React, root, div, store, btn, go } = await renderApp(seed)
    // vue par défaut = Aujourd'hui
    expect(div.querySelector('.sr-view-title')!.textContent).toContain('Aujourd’hui')
    // bandeau rouge alerte (4.6 vs 5 = -8% > seuil cumulé 10%? non, -8% < 10 ; sudden vs prev = -8% > 5% → sudden)
    const red = div.querySelector('.sr-banner.red')
    expect(red).toBeTruthy()
    expect(red!.textContent).toContain('Moustique')
    expect(red!.textContent).toContain('8 %')
    // carte animal : dernier poids en grand + tendance down + delta
    const card = div.querySelector('.sr-animal-card') as HTMLElement
    expect(card.textContent).toContain('4,6 kg')
    expect(card.querySelector('.sr-trend-down')).toBeTruthy()
    expect(card.textContent).toContain('-8 %')
    // échéancier
    expect(div.textContent).toContain('Vaccin annuel')
    expect(div.textContent).toContain('dans 3 j')
    // derniers événements
    expect(div.textContent).toContain('bien mangé ce matin')
    expect(div.textContent).toContain('aujourd’hui')
    // checklist cochable depuis le dashboard
    const cb = div.querySelector('input[aria-label="Appétit normal pour Moustique"]') as HTMLInputElement
    expect(cb).toBeTruthy()
    await click(React, cb)
    await settle(React)
    const checks = await store.listAll<store.SrCheck>('checks')
    const today = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
    const todayCheck = checks.find((c) => c.day === today)
    expect(todayCheck).toBeTruthy()
    const itemId = (await store.listAll<store.SrCheckItem>('checkItems')).find((i) => i.label === 'Appétit normal')!.id
    expect(todayCheck!.results[itemId]).toBe(true)
    // clic bandeau rouge → signaux « quand appeler » (CDC §6.A)
    await click(React, red!)
    await flush(React, 300)
    expect(div.querySelector('.sr-view-title')!.textContent).toContain('Santé')
    expect(div.textContent).toContain('Perte de poids brutale')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    await store.clearAll()
  }, 30000)
})
