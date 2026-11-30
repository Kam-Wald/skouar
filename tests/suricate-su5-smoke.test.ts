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

const seedAnimals = async (store: typeof import('../src/apps/suricate/store')): Promise<void> => {
  await store.put('animals', { id: 'a1', name: 'Moustique', species: 'chat', refWeight: 5, createdAt: 1 })
  await store.put('animals', { id: 'a2', name: 'Rex', species: 'chien', createdAt: 2 })
}

describe('Suricate — SU5 (smoke jsdom, CDC §10/§11)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/suricate/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('alimentation : essais alimentaires + filtre par animal, règles avec sévérité couleur, édition + Annuler', async () => {
    const { React, div, store, btn, go } = await renderApp(seedAnimals)
    await go('Vue Alimentation')

    await click(React, btn('Nouvel essai alimentaire')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Nom de l’aliment"]') as HTMLInputElement, 'Croquettes au saumon')
      setInput(div.querySelector('input[aria-label="Quantité ou fréquence"]') as HTMLInputElement, '2 cuillères / jour')
      setInput(div.querySelector('input[aria-label="Effet observé"]') as HTMLInputElement, 'Transit normal, appétit bon')
    })
    await click(React, btn('Créer l’essai')!)
    await settle(React)
    let foods = await store.listAll<store.SrFood>('foods')
    expect(foods).toHaveLength(1)
    expect(foods[0].food).toBe('Croquettes au saumon')
    expect(foods[0].animalId).toBe('a1')
    expect(div.textContent).toContain('Croquettes au saumon')

    await click(React, btn('Alimentation de Rex')!)
    await flush(React, 250)
    expect(div.textContent).not.toContain('Croquettes au saumon')
    await click(React, btn('Nouvel essai alimentaire')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Nom de l’aliment"]') as HTMLInputElement, 'Pâtée au poulet')
    })
    await click(React, btn('Créer l’essai')!)
    await settle(React)
    foods = await store.listAll<store.SrFood>('foods')
    expect(foods).toHaveLength(2)
    await click(React, btn('Tous les compagnons')!)
    await flush(React, 250)
    expect(div.textContent).toContain('Croquettes au saumon')
    expect(div.textContent).toContain('Pâtée au poulet')

    await click(React, btn('Nouvelle précaution ou interdit')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Texte de la règle"]') as HTMLInputElement, 'Pas de chocolat')
      setSelect(div.querySelector('select[aria-label="Sévérité de la règle"]') as HTMLSelectElement, 'interdit')
    })
    await click(React, btn('Créer la règle')!)
    await settle(React)
    let rules = await store.listAll<store.SrFoodRule>('foodRules')
    expect(rules).toHaveLength(1)
    expect(rules[0].severity).toBe('interdit')
    expect(div.querySelector('.sr-sev-interdit')).toBeTruthy()
    expect(div.textContent).toContain('Pas de chocolat')

    await click(React, btn('Éditer la règle Pas de chocolat')!)
    await flush(React, 250)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Sévérité de la règle"]') as HTMLSelectElement, 'précaution')
    })
    await click(React, btn('Enregistrer la règle')!)
    await settle(React)
    rules = await store.listAll<store.SrFoodRule>('foodRules')
    expect(rules[0].severity).toBe('précaution')
    expect(div.querySelector('.sr-sev-précaution')).toBeTruthy()

    await click(React, btn('Supprimer la règle Pas de chocolat')!)
    await settle(React)
    rules = await store.listAll<store.SrFoodRule>('foodRules')
    expect(rules).toHaveLength(0)
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    rules = await store.listAll<store.SrFoodRule>('foodRules')
    expect(rules).toHaveLength(1)
  })

  it('soigneurs & garde : urgences en tête + tel: + copie, étapes de garde par section, export PDF du document de garde', async () => {
    let captured: Blob | null = null
    ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn((b: Blob) => {
      captured = b
      return 'blob:fake'
    })
    ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    const { React, div, store, btn, go } = await renderApp(async (st) => {
      await seedAnimals(st)
      await st.put('contacts', { id: 'c2', name: 'Vétérinaire du Port', usage: 'routine', phone: '0200000001', priority: 1 })
      await st.put('contacts', { id: 'c1', name: 'Clinique Urgence 24/7', usage: 'urgence', phone: '0600000002', address: '1 rue des Lilas', priority: 0 })
      await st.put('foodRules', { id: 'r1', text: 'Pas de chocolat', severity: 'interdit' })
    })
    await go('Vue Soigneurs & garde')

    const items = Array.from(div.querySelectorAll('.sr-contact strong'))
    expect(items[0].textContent).toBe('Clinique Urgence 24/7')
    expect(items[1].textContent).toBe('Vétérinaire du Port')
    expect(div.querySelector('a[href="tel:0600000002"]')).toBeTruthy()

    await click(React, btn('Copier le numéro de Clinique Urgence 24/7')!)
    await flush(React, 150)
    expect(writeText).toHaveBeenCalledWith('0600000002')

    await click(React, btn('Nouvelle étape de garde')!)
    await flush(React, 250)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Moment de la journée"]') as HTMLSelectElement, 'matin')
      setSelect(div.querySelector('select[aria-label="Compagnon concerné par l’étape"]') as HTMLSelectElement, 'a2')
      setInput(div.querySelector('input[aria-label="Texte de l’étape de garde"]') as HTMLInputElement, 'Donner le vermifuge de Rex')
    })
    await click(React, btn('Créer l’étape de garde')!)
    await settle(React)
    const garde = await store.listAll<store.SrGardeItem>('gardeItems')
    expect(garde).toHaveLength(1)
    expect(garde[0].section).toBe('matin')
    expect(garde[0].animalId).toBe('a2')
    expect(div.textContent).toContain('Donner le vermifuge de Rex')
    expect(div.textContent).toContain('Matin')

    await click(React, btn('Exporter le document de garde (PDF)')!)
    await settle(React)
    expect(captured).toBeTruthy()
    expect(captured!.type).toBe('application/pdf')
    const text = await new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.onerror = () => rej(r.error)
      r.readAsText(captured as Blob)
    })
    expect(text.startsWith('%PDF')).toBe(true)
    expect(text.length).toBeGreaterThan(500)
  })
})
