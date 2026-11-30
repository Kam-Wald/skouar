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

const dayStr = (at: number): string => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('Suricate — SU4 (smoke jsdom, CDC §9)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/suricate/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('santé : événement médical + pièce jointe PDF + timeline par année + filtres, édition, suppression + Annuler ; rappel récurrent + « fait » régénère l’occurrence ; traitement + terminer', async () => {
    const { React, div, store, btn, btnStarts, go } = await renderApp(seedAnimal)
    await go('Vue Santé')
    expect(btn('Santé de Moustique')).toBeTruthy()

    await click(React, btn('Nouvel événement médical')!)
    await flush(React, 250)
    const next30 = dayStr(Date.now() + 30 * 86400000)
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Type d’événement"]') as HTMLSelectElement, 'vaccin')
      setInput(div.querySelector('input[aria-label="Motif de la visite"]') as HTMLInputElement, 'Consultation annuelle')
      setInput(div.querySelector('input[aria-label="Clinique ou soigneur"]') as HTMLInputElement, 'Clinique du Port')
      setInput(div.querySelector('input[aria-label="Diagnostic ou résultat"]') as HTMLInputElement, 'Bon état général')
      setInput(div.querySelector('input[aria-label="Prescription"]') as HTMLInputElement, 'Vermifuge à renouveler')
      setInput(div.querySelector('input[aria-label="Poids mesuré en kg"]') as HTMLInputElement, '4,8')
      setInput(div.querySelector('input[aria-label="Prochain rendez-vous (date)"]') as HTMLInputElement, next30)
      const f = new File(['%PDF-1.4 fake'], 'ordonnance.pdf', { type: 'application/pdf' })
      const inp = div.querySelector('input[aria-label="Ajouter une pièce jointe"]') as HTMLInputElement
      Object.defineProperty(inp, 'files', { value: [f], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 150)
    await click(React, btn('Créer l’événement')!)
    await settle(React)
    let events = await store.listAll<store.SrMedEvent>('medEvents')
    expect(events).toHaveLength(1)
    expect(events[0].kind).toBe('vaccin')
    expect(events[0].weightMeasured).toBe(4.8)
    expect(events[0].motive).toBe('Consultation annuelle')
    const files = await store.listAll<store.SrFile>('files')
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('ordonnance.pdf')
    expect(files[0].kind).toBe('pdf')
    expect(files[0].data.startsWith('data:application/pdf')).toBe(true)
    expect(files[0].medEventId).toBe(events[0].id)

    expect(div.textContent).toContain('Consultation annuelle')
    expect(div.textContent).toContain(String(new Date().getFullYear()))
    expect(div.textContent).toContain('Clinique du Port')
    expect(div.querySelector('a[download="ordonnance.pdf"]')).toBeTruthy()

    await click(React, btn('Filtrer : Visite')!)
    await flush(React, 150)
    expect(div.textContent).not.toContain('Consultation annuelle')
    await click(React, btn('Filtrer : Vaccin')!)
    await flush(React, 150)
    expect(div.textContent).toContain('Consultation annuelle')

    await click(React, btnStarts('Éditer l’événement')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Motif de la visite"]') as HTMLInputElement, 'Consultation de suivi')
    })
    await click(React, btn('Enregistrer les modifications')!)
    await settle(React)
    events = await store.listAll<store.SrMedEvent>('medEvents')
    expect(events[0].motive).toBe('Consultation de suivi')

    await click(React, btnStarts('Supprimer l’événement')!)
    await settle(React)
    expect((await store.listAll('medEvents')).length).toBe(0)
    expect((await store.listAll('files')).length).toBe(0)
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    expect((await store.listAll('medEvents')).length).toBe(1)
    expect((await store.listAll('files')).length).toBe(1)

    await click(React, btn('Nouveau rappel récurrent')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Libellé du rappel"]') as HTMLInputElement, 'Pesée hebdo')
      setSelect(div.querySelector('select[aria-label="Catégorie du rappel"]') as HTMLSelectElement, 'pesée')
      setSelect(div.querySelector('select[aria-label="Périodicité du rappel"]') as HTMLSelectElement, 'weekly')
    })
    await click(React, btn('Créer le rappel')!)
    await settle(React)
    let scheds = await store.listAll<store.SrSchedule>('schedules')
    expect(scheds).toHaveLength(1)
    expect(scheds[0].label).toBe('Pesée hebdo')
    const before = scheds[0].nextAt
    await click(React, btn('Marquer fait : Pesée hebdo')!)
    await settle(React)
    scheds = await store.listAll<store.SrSchedule>('schedules')
    expect(scheds[0].nextAt).toBeGreaterThan(before + 6 * 86400000)

    await click(React, btn('Nouveau traitement')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Nom du traitement"]') as HTMLInputElement, 'Vermifuge')
      setInput(div.querySelector('input[aria-label="Posologie du traitement"]') as HTMLInputElement, '1 comprimé / jour')
    })
    await click(React, btn('Créer le traitement')!)
    await settle(React)
    let trs = await store.listAll<store.SrTreatment>('treatments')
    expect(trs).toHaveLength(1)
    expect(trs[0].active).toBe(true)
    expect(div.textContent).toContain('en cours')
    await click(React, btn('Marquer terminé : Vermifuge')!)
    await settle(React)
    trs = await store.listAll<store.SrTreatment>('treatments')
    expect(trs[0].active).toBe(false)
    expect(trs[0].end).toBeTruthy()
    expect(div.textContent).toContain('terminé')
  })

  it('santé : signaux « quand appeler » accessibles depuis la sidebar, éditables et persistés, ajout + suppression avec Annuler', async () => {
    const { React, div, store, btn, go } = await renderApp(seedAnimal)
    await click(React, btn('Signaux d’alerte « quand appeler le soigneur »')!)
    await flush(React, 300)
    expect(div.querySelector('.sr-view-title')!.textContent).toContain('Santé')
    expect(div.querySelector('#sr-signaux')).toBeTruthy()
    expect(div.textContent).toContain('Perte de poids brutale')
    expect(div.textContent).toContain('L’appli signale, elle ne diagnostique pas')

    let alerts = await store.listAll<store.SrAlert>('alerts')
    expect(alerts.length).toBe(10)

    await click(React, btn('Éditer le signal Perte de poids brutale')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Texte du signal"]') as HTMLInputElement, 'Perte de poids brutale — URGENCE')
    })
    await click(React, btn('Enregistrer le signal')!)
    await settle(React)
    alerts = await store.listAll<store.SrAlert>('alerts')
    expect(alerts.some((a) => a.signal.includes('URGENCE'))).toBe(true)
    expect(div.textContent).toContain('URGENCE')

    await click(React, btn('Ajouter un signal d’alerte')!)
    await flush(React, 250)
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Texte du signal"]') as HTMLInputElement, 'Toux persistante')
      setInput(div.querySelector('input[aria-label="Délai d’action"]') as HTMLInputElement, 'Appeler sous 48 h')
      setInput(div.querySelector('input[aria-label="Signification du signal"]') as HTMLInputElement, 'Peut cacher un problème respiratoire')
    })
    await click(React, btn('Créer le signal')!)
    await settle(React)
    alerts = await store.listAll<store.SrAlert>('alerts')
    expect(alerts).toHaveLength(11)
    expect(div.textContent).toContain('Toux persistante')

    await click(React, btn('Supprimer le signal Toux persistante')!)
    await settle(React)
    alerts = await store.listAll<store.SrAlert>('alerts')
    expect(alerts).toHaveLength(10)
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    alerts = await store.listAll<store.SrAlert>('alerts')
    expect(alerts).toHaveLength(11)
  })
})
