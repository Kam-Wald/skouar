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

const pad2 = (n: number): string => String(n).padStart(2, '0')

const seedAnimal = async (store: typeof import('../src/apps/suricate/store')): Promise<void> => {
  const now = Date.now()
  await store.put('animals', { id: 'a1', name: 'Moustique', species: 'chat', refWeight: 5, createdAt: 1 })
  await store.put('medEvents', { id: 'e1', animalId: 'a1', at: now - 86400000, kind: 'visite', motive: 'Contrôle annuel', clinic: 'Clinique du Port', prescription: 'Vermifuge mensuel', weightMeasured: 4.6 })
  await store.put('measures', { id: 'm1', animalId: 'a1', at: now - 2 * 86400000, kind: 'poids', value: 5 })
  await store.put('measures', { id: 'm2', animalId: 'a1', at: now - 86400000, kind: 'poids', value: 4.6 })
  await store.put('treatments', { id: 't1', animalId: 'a1', name: 'Vermifuge', active: true, dosage: '1 comprimé/jour', start: now - 86400000 })
  await store.put('journals', { id: 'j1', animalId: 'a1', at: now - 3600000, text: 'Il a vomi ce matin' })
  await store.put('files', { id: 'f1', animalId: 'a1', medEventId: 'e1', name: 'ordonnance.pdf', kind: 'pdf', data: 'data:application/pdf;base64,JVBERi0xLjQ=', at: now - 86400000 })
}

describe('Suricate — SU6 (smoke jsdom, CDC §12.B–E)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/suricate/store')
    await store.clearAll()
    localStorage.clear()
    ;(document as unknown as { execCommand: unknown }).execCommand = vi.fn(() => true)
  })

  it('consultation ⭐ : depuis la fiche animal, aperçu éditable (période, note, PJ) puis export PDF', async () => {
    let captured: Blob | null = null
    ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn((b: Blob) => {
      captured = b
      return 'blob:fake'
    })
    ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
    const { React, div, btn, go } = await renderApp(seedAnimal)
    await go('Vue Animaux')
    await flush(React, 250)
    // la fiche du compagnon courant s'ouvre directement
    await click(React, btn('Préparer la consultation pour Moustique')!)
    await flush(React, 300)

    const pop = div.querySelector('[data-pop="srconsult"]')
    expect(pop).toBeTruthy()
    expect(pop!.textContent).toContain('Moustique')
    expect(pop!.textContent).toContain('Période couverte')
    expect(pop!.textContent).toContain('ordonnance.pdf')

    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Période couverte par la consultation"]') as HTMLSelectElement, '90')
      setInput(div.querySelector('textarea[aria-label="Note de contexte pour le soigneur"]') as HTMLTextAreaElement, 'Toux le matin depuis 3 jours')
      const cb = div.querySelector('input[aria-label="Inclure la pièce jointe ordonnance.pdf"]') as HTMLInputElement
      cb.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(React, 200)
    const preview = div.querySelector('.sr-consult-preview')
    expect(preview).toBeTruthy()
    expect(preview!.textContent).toContain('Toux le matin depuis 3 jours')
    expect(preview!.textContent).toContain('Contrôle annuel')
    expect(preview!.textContent).toContain('Vermifuge')
    expect(preview!.textContent).toContain('Il a vomi ce matin')

    await click(React, btn('Exporter la consultation de Moustique (PDF)')!)
    await settle(React)
    expect(captured).toBeTruthy()
    expect((captured as unknown as Blob).type).toBe('application/pdf')
    const text = await new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.onerror = () => rej(r.error)
      r.readAsText(captured as unknown as Blob)
    })
    expect(text.startsWith('%PDF')).toBe(true)
  })

  it('rappels programmés (R / bouton +) avec permission demandée poliment + notification locale au tick ; recherche globale groupée avec extrait surligné et navigation', async () => {
    const instances: { title: string; body?: string }[] = []
    class FakeNotif {
      static permission = 'default'
      static requestPermission = vi.fn(async () => {
        FakeNotif.permission = 'granted'
        return 'granted'
      })
      constructor(title: string, opts?: { body?: string }) {
        instances.push({ title, body: opts?.body })
      }
    }
    Object.defineProperty(window, 'Notification', { value: FakeNotif, configurable: true })

    const { React, div, store, btn, btnStarts } = await renderApp(seedAnimal)

    // recherche globale : "vermifuge" → hit Événement médical avec <mark>
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Rechercher dans tout l’historique"]') as HTMLInputElement, 'vermifuge')
    })
    await flush(React, 250)
    const hit = btnStarts('Événement médical :')
    expect(hit).toBeTruthy()
    expect(hit!.querySelector('mark')).toBeTruthy()
    expect(hit!.querySelector('mark')!.textContent?.toLowerCase()).toBe('vermifuge')
    await click(React, hit!)
    await flush(React, 300)
    expect(div.querySelector('.sr-view-title')!.textContent).toContain('Santé')

    // recherche "vomi" → Journal → clic mène à Suivi
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Rechercher dans tout l’historique"]') as HTMLInputElement, 'vomi')
    })
    await flush(React, 250)
    const hitJ = btnStarts('Journal :')
    expect(hitJ).toBeTruthy()
    await click(React, hitJ!)
    await flush(React, 300)
    expect(div.querySelector('.sr-view-title')!.textContent).toContain('Suivi')

    // nouveau rappel via le FAB +
    await click(React, btn('Action rapide (+)')!)
    await flush(React, 200)
    await click(React, btn('Nouveau rappel')!)
    await flush(React, 300)
    const d = new Date(Date.now() - 10000)
    const remAt = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Date et heure du rappel"]') as HTMLInputElement, remAt)
      setInput(div.querySelector('input[aria-label="Message du rappel"]') as HTMLInputElement, 'Peser Moustique')
    })
    await click(React, btn('Créer le rappel')!)
    await settle(React)
    const rems = await store.listAll<store.SrReminder>('reminders')
    expect(rems).toHaveLength(1)
    expect(rems[0].message).toBe('Peser Moustique')
    expect(rems[0].animalId).toBe('a1')
    // permission demandée poliment à la première utilisation
    expect(FakeNotif.requestPermission).toHaveBeenCalledTimes(1)

    // tick : le rappel échu déclenche une notification locale
    const { tickReminders } = await import('../src/apps/suricate/reminders')
    const notified = new Set<string>()
    const n = await tickReminders(notified)
    expect(n).toBe(1)
    expect(instances).toHaveLength(1)
    expect(instances[0].body).toContain('Peser Moustique')
    // un second tick ne re-notifie pas
    const n2 = await tickReminders(notified)
    expect(n2).toBe(0)
    expect(instances).toHaveLength(1)
  })
})
