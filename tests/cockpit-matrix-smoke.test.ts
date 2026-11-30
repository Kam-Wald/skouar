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

const mkTask = (id: string, title: string, urgent: boolean, important: boolean, over: Record<string, unknown> = {}) => ({
  id,
  title,
  col: 'todo',
  estMin: 30,
  urgent,
  important,
  color: '#64748b',
  value: 3,
  createdAt: 1,
  doneAt: null,
  actualMin: 0,
  due: null,
  tags: [],
  goalId: null,
  recur: null,
  ...over
})

async function renderMatrix(seed?: (store: typeof import('../src/apps/cockpit/store')) => Promise<void>) {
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
    btn('Vue Matrice')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush(React, 120)
  return { React, root, div, store, btn }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const dnd = async (React: typeof import('react'), from: HTMLElement, to: HTMLElement): Promise<void> => {
  await React.act(async () => {
    from.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
  })
  await React.act(async () => {
    to.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
  })
  await flush(React, 120)
}

const quadOf = (div: HTMLElement, label: string): HTMLElement => div.querySelector(`section[aria-label="Quadrant ${label}"]`) as HTMLElement
const cardOf = (div: HTMLElement, title: string): HTMLElement =>
  Array.from(div.querySelectorAll('.ck-card-task')).find((c) => c.textContent?.includes(title)) as HTMLElement

describe('Cockpit — C4 Matrice Eisenhower (smoke jsdom, CDC §8)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('4 quadrants avec conseils, tâches classées via quadOf, compteurs ; tâches « done » exclues', async () => {
    const { React, root, div } = await renderMatrix(async (st) => {
      await st.putTask(mkTask('a', 'Urgent+important', true, true))
      await st.putTask(mkTask('b', 'Important seul', false, true))
      await st.putTask(mkTask('c', 'Urgent seul', true, false))
      await st.putTask(mkTask('d', 'Ni l’un ni l’autre', false, false))
      await st.putTask(mkTask('e', 'Déjà faite', true, true, { col: 'done', doneAt: 5 }))
    })
    expect(quadOf(div, 'Faire maintenant').textContent).toContain('Urgent+important')
    expect(quadOf(div, 'Faire maintenant').textContent).toContain('Bloque du temps maintenant')
    expect(quadOf(div, 'Planifier').textContent).toContain('Important seul')
    expect(quadOf(div, 'Planifier').textContent).toContain('Mets un créneau')
    expect(quadOf(div, 'Déléguer').textContent).toContain('Urgent seul')
    expect(quadOf(div, 'Supprimer').textContent).toContain('Ni l’un ni l’autre')
    expect(quadOf(div, 'Faire maintenant').querySelector('.ck-col-count')?.textContent).toBe('1')
    expect(div.textContent).not.toContain('Déjà faite')
    expect(div.querySelectorAll('.ck-quad').length).toBe(4)
    expect(div.querySelectorAll('.ck-quad-dot').length).toBe(4)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)

  it('drag & drop entre quadrants : urgent/important mis à jour en base ; clic carte → éditeur', async () => {
    const { React, root, div, store, btn } = await renderMatrix(async (st) => {
      await st.putTask(mkTask('a', 'Rapport', true, true))
      await st.putTask(mkTask('b', 'Courses', false, false))
    })
    await dnd(React, cardOf(div, 'Rapport'), quadOf(div, 'Supprimer'))
    let t = (await store.listTasks()).find((x) => x.id === 'a')!
    expect(t.urgent).toBe(false)
    expect(t.important).toBe(false)
    expect(quadOf(div, 'Supprimer').textContent).toContain('Rapport')

    await dnd(React, cardOf(div, 'Courses'), quadOf(div, 'Faire maintenant'))
    t = (await store.listTasks()).find((x) => x.id === 'b')!
    expect(t.urgent).toBe(true)
    expect(t.important).toBe(true)
    expect(quadOf(div, 'Faire maintenant').querySelector('.ck-col-count')?.textContent).toBe('1')

    await dnd(React, cardOf(div, 'Courses'), quadOf(div, 'Faire maintenant'))
    t = (await store.listTasks()).find((x) => x.id === 'b')!
    expect(t.urgent).toBe(true)

    await click(React, cardOf(div, 'Courses'))
    await flush(React, 100)
    expect(div.querySelector('[data-pop="ck-task"]')).toBeTruthy()
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(React, 60)
    expect(div.querySelector('[data-pop="ck-task"]')).toBeFalsy()
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  }, 25000)
})
