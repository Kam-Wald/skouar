// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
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

const dayKeyOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

async function renderApp(view: 'review' | 'advice', seed?: (store: typeof import('../src/apps/cockpit/store')) => Promise<void>) {
  const store = await import('../src/apps/cockpit/store')
  await store.clearAllTables()
  await store.db.table('kv').clear()
  localStorage.clear()
  if (seed) await seed(store)
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const CockpitApp = (await import('../src/apps/cockpit/CockpitApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/cockpit'] }, React.createElement(CockpitApp)))
  })
  await flush(React, 200)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  await React.act(async () => {
    btn(view === 'review' ? 'Vue Revue' : 'Vue Conseils')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush(React, 120)
  return { React, root, div, store, btn }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const mkTask = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id,
  title,
  col: 'done',
  estMin: 30,
  urgent: false,
  important: false,
  color: '#64748b',
  value: 5,
  createdAt: 1,
  doneAt: Date.now(),
  actualMin: 0,
  due: null,
  tags: [],
  goalId: null,
  recur: null,
  ...over
})

async function unmount(React: typeof import('react'), root: { unmount: () => void }, div: HTMLElement): Promise<void> {
  await React.act(async () => {
    root.unmount()
  })
  div.remove()
}

describe('Cockpit — C5 Revue + Conseils (smoke jsdom, CDC §9/§10)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('Revue : barres 7 j, tendance, énergie/interruptions, heatmap 365 cases, pareto, bilan, copie Markdown', async () => {
    const today = new Date()
    const lastWeek = new Date()
    lastWeek.setDate(lastWeek.getDate() - 7)
    const { React, root, div, store, btn } = await renderApp('review', async (st) => {
      await st.addSession({ id: 's1', taskId: null, label: 'Focus 1', kind: 'focus', plannedSec: 1500, actualSec: 1500, at: today.getTime(), energy: 4 })
      await st.addSession({ id: 's2', taskId: null, label: 'Interruption', kind: 'interrupt', plannedSec: 0, actualSec: 0, at: today.getTime(), energy: null })
      await st.addSession({ id: 's3', taskId: null, label: 'Focus vieille', kind: 'focus', plannedSec: 1800, actualSec: 1800, at: lastWeek.getTime(), energy: 2 })
      await st.putTask(mkTask('a', 'Rapport', { value: 5 }))
      await st.putTask(mkTask('b', 'Courses', { value: 1 }))
    })
    expect(div.querySelectorAll('.ck-bar-col').length).toBe(7)
    expect(div.textContent).toContain('Focus sur 7 jours')
    expect(div.textContent).toContain('interruption')
    expect(div.querySelectorAll('.ck-heatmap .ck-heat').length).toBe(365)
    const lit = div.querySelectorAll('.ck-heatmap .ck-heat[data-l]:not([data-l="0"])')
    expect(lit.length).toBeGreaterThanOrEqual(2)
    expect(div.textContent).toContain('Pareto')
    expect(div.textContent).toContain('Rapport')
    expect(div.textContent).toContain('Bilan de la semaine')
    expect(div.textContent).toContain('min de focus sur 7 jours')
    expect(div.querySelector('.ck-trend')).toBeTruthy()
    expect(div.textContent).toContain('Focus 1')

    let captured = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => { captured = t } },
      configurable: true
    })
    await click(React, btn('Copier la revue en Markdown')!)
    await flush(React, 120)
    expect(captured).toContain('# Revue Cockpit — semaine du')
    expect(captured).toContain('Focus par jour')
    await unmount(React, root, div)
  }, 25000)

  it('Revue : navigation ‹ › entre semaines (recalculée) + retour semaine courante en un clic', async () => {
    const today = new Date()
    const lastWeek = new Date()
    lastWeek.setDate(lastWeek.getDate() - 7)
    const { React, root, div, btn } = await renderApp('review', async (st) => {
      await st.addSession({ id: 's3', taskId: null, label: 'Focus vieille', kind: 'focus', plannedSec: 1800, actualSec: 1800, at: lastWeek.getTime(), energy: null })
    })
    const weekNow = div.querySelector('.ck-review-week')?.textContent ?? ''
    expect(btn('Semaine suivante')!.disabled).toBe(true)
    expect(btn('Revenir à la semaine courante')).toBeFalsy()

    await click(React, btn('Semaine précédente')!)
    await flush(React, 120)
    const weekPrev = div.querySelector('.ck-review-week')?.textContent ?? ''
    expect(weekPrev).not.toBe(weekNow)
    expect(weekPrev).toContain('il y a 1 sem.')
    expect(btn('Revenir à la semaine courante')).toBeTruthy()
    const vals = Array.from(div.querySelectorAll('.ck-bar-val')).map((e) => e.textContent)
    expect(vals.some((v) => v === '30')).toBe(true)

    await click(React, btn('Revenir à la semaine courante')!)
    await flush(React, 120)
    expect(div.querySelector('.ck-review-week')?.textContent).toBe(weekNow)
    expect(btn('Semaine suivante')!.disabled).toBe(true)
    await unmount(React, root, div)
  }, 25000)

  it('Revue : édition et suppression (Annuler) d’une session', async () => {
    const today = new Date()
    const { React, root, div, store, btn } = await renderApp('review', async (st) => {
      await st.addSession({ id: 's1', taskId: null, label: 'Focus 1', kind: 'focus', plannedSec: 1500, actualSec: 1500, at: today.getTime(), energy: 4 })
    })
    await click(React, btn('Modifier la session Focus 1')!)
    await flush(React, 100)
    const pop = div.querySelector('[data-pop="ck-sess"]')
    expect(pop).toBeTruthy()
    const labelIn = pop!.querySelector('input[aria-label="Libellé de la session"]') as HTMLInputElement
    const minIn = pop!.querySelector('input[aria-label="Durée en minutes"]') as HTMLInputElement
    const eSel = pop!.querySelector('select[aria-label="Énergie de la session"]') as HTMLSelectElement
    await React.act(async () => {
      setInput(labelIn, 'Focus corrigé')
      setInput(minIn, '45')
      setSelect(eSel, '5')
    })
    await click(React, btn('Enregistrer la session')!)
    await flush(React, 150)
    let s = (await store.listSessions()).find((x) => x.id === 's1')!
    expect(s.label).toBe('Focus corrigé')
    expect(s.actualSec).toBe(2700)
    expect(s.energy).toBe(5)

    await click(React, btn('Modifier la session Focus corrigé')!)
    await flush(React, 100)
    await click(React, btn('Supprimer la session')!)
    await flush(React, 200)
    expect((await store.listSessions()).length).toBe(0)
    const toast = Array.from(div.querySelectorAll('.toast')).find((t) => t.textContent?.includes('Session supprimée'))
    expect(toast).toBeTruthy()
    const annuler = Array.from(toast!.querySelectorAll('button')).find((b) => b.textContent === 'Annuler') as HTMLButtonElement
    await click(React, annuler)
    await flush(React, 200)
    s = (await store.listSessions()).find((x) => x.id === 's1')!
    expect(s.label).toBe('Focus corrigé')
    await unmount(React, root, div)
  }, 25000)

  it('Conseils : adviceFor sur les données (WIP dépassé, grosse tâche), max 5, + conseils généraux', async () => {
    const { React, root, div } = await renderApp('advice', async (st) => {
      const mk = (id: string, col: string, estMin: number) => ({
        id, title: `Tâche ${id}`, col, estMin, urgent: false, important: false, color: '#64748b', value: 1,
        createdAt: 1, doneAt: null, actualMin: 0, due: null, tags: [], goalId: null, recur: null
      })
      await st.putTask(mk('big', 'todo', 300) as never)
      await st.putTask(mk('d1', 'doing', 30) as never)
      await st.putTask(mk('d2', 'doing', 30) as never)
      await st.putTask(mk('d3', 'doing', 30) as never)
      await st.putTask(mk('d4', 'doing', 30) as never)
    })
    const cards = div.querySelectorAll('.ck-advice-card')
    expect(cards.length).toBeGreaterThanOrEqual(2)
    expect(cards.length).toBeLessThanOrEqual(5)
    const text = div.textContent ?? ''
    expect(text).toContain('tâches en cours')
    expect(text).toContain('découpe-la')
    expect(text).toContain('Conseils généraux')
    expect(text).toContain('Règle des 2 minutes')
    expect(text).toContain('Mode avion pendant les blocs')
    expect(text).toContain('Une grenouille par jour')
    expect(div.querySelectorAll('.ck-tip').length).toBe(10)
    await unmount(React, root, div)
  }, 25000)
})
