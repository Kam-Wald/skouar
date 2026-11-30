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

async function renderApp(seed?: (store: typeof import('../src/apps/cockpit/store')) => Promise<void>) {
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
    btn('Vue Kanban')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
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

const typeEnter = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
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

const mkTask = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id,
  title,
  col: 'todo',
  estMin: 30,
  urgent: false,
  important: false,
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

const cardOf = (div: HTMLElement, title: string): HTMLElement =>
  Array.from(div.querySelectorAll('.ck-card-task')).find((c) => c.textContent?.includes(title)) as HTMLElement

const colOf = (div: HTMLElement, label: string): HTMLElement =>
  div.querySelector(`section[aria-label="Colonne ${label}"]`) as HTMLElement

async function unmount(React: typeof import('react'), root: { unmount: () => void }, div: HTMLElement): Promise<void> {
  await React.act(async () => {
    root.unmount()
  })
  div.remove()
}

describe('Cockpit — C3 Kanban (smoke jsdom, CDC §7)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('ajout de cartes par colonne, WIP 3 → bandeau, drag inter-colonnes', async () => {
    const { React, root, div, store, btn } = await renderApp()
    const input = div.querySelector('input[aria-label="Nouvelle tâche dans À faire"]') as HTMLInputElement
    await React.act(async () => {
      setInput(input, 'Acheter du pain')
    })
    await typeEnter(React, input)
    await flush(React, 150)
    expect(cardOf(div, 'Acheter du pain')).toBeTruthy()
    expect((await store.listTasks()).length).toBe(1)

    for (const t of ['T2', 'T3', 'T4']) {
      await React.act(async () => {
        setInput(input, t)
      })
      await click(React, btn('Ajouter dans À faire')!)
      await flush(React, 100)
    }
    expect((await store.listTasks()).length).toBe(4)

    await dnd(React, cardOf(div, 'Acheter du pain'), colOf(div, 'En cours'))
    let tasks = await store.listTasks()
    expect(tasks.find((t) => t.title === 'Acheter du pain')?.col).toBe('doing')

    await dnd(React, cardOf(div, 'T2'), colOf(div, 'En cours'))
    await dnd(React, cardOf(div, 'T3'), colOf(div, 'En cours'))
    await dnd(React, cardOf(div, 'T4'), colOf(div, 'En cours'))
    tasks = await store.listTasks()
    expect(tasks.filter((t) => t.col === 'doing').length).toBe(4)
    expect(div.querySelector('.ck-banner.warn')?.textContent).toContain('4 tâches en cours')

    await dnd(React, cardOf(div, 'T2'), colOf(div, 'Terminé'))
    tasks = await store.listTasks()
    const t2 = tasks.find((t) => t.title === 'T2')!
    expect(t2.col).toBe('done')
    expect(t2.doneAt).toBeTruthy()
    expect(div.querySelector('.ck-banner.warn')).toBeFalsy()
    await unmount(React, root, div)
  }, 30000)

  it('drag intra-colonne persisté (Mon ordre) + tri par valeur', async () => {
    const { React, root, div, store } = await renderApp(async (st) => {
      await st.putTask(mkTask('a', 'Alpha', { order: 1024, createdAt: 1 }))
      await st.putTask(mkTask('b', 'Beta', { order: 2048, createdAt: 2 }))
      await st.putTask(mkTask('c', 'Gamma', { order: 3072, createdAt: 3 }))
    })
    await flush(React, 150)
    expect(Array.from(div.querySelectorAll('.ck-card-task')).map((c) => c.textContent)).toEqual([
      expect.stringContaining('Alpha'),
      expect.stringContaining('Beta'),
      expect.stringContaining('Gamma')
    ])
    await dnd(React, cardOf(div, 'Gamma'), cardOf(div, 'Alpha'))
    let tasks = await store.listTasks()
    expect(tasks.find((t) => t.id === 'c')?.order).toBe(1024)
    expect(tasks.find((t) => t.id === 'a')?.order).toBe(2048)
    const order = Array.from(div.querySelectorAll('.ck-card-task .ck-task-title')).map((e) => e.textContent)
    expect(order).toEqual(['Gamma', 'Alpha', 'Beta'])

    const sortSel = div.querySelector('select[aria-label="Trier les tâches"]') as HTMLSelectElement
    await React.act(async () => {
      setSelect(sortSel, 'value')
    })
    await flush(React, 80)
    await React.act(async () => {
      setSelect(sortSel, 'order')
    })
    await flush(React, 80)
    expect(Array.from(div.querySelectorAll('.ck-card-task .ck-task-title')).map((e) => e.textContent)).toEqual(['Gamma', 'Alpha', 'Beta'])
    await unmount(React, root, div)
  }, 30000)

  it('édition de carte : titre, estimation, valeur, échéance naturelle « demain », tags, récurrent, sous-tâches, enregistrer', async () => {
    const { React, root, div, store, btn } = await renderApp(async (st) => {
      await st.putTask(mkTask('a', 'Rapport annuel', { value: 5 }))
    })
    await flush(React, 150)
    await click(React, cardOf(div, 'Rapport annuel'))
    await flush(React, 100)
    const pop = div.querySelector('[data-pop="ck-task"]')
    expect(pop).toBeTruthy()

    const titleIn = pop!.querySelector('input[aria-label="Titre de la tâche"]') as HTMLInputElement
    const estIn = pop!.querySelector('input[aria-label="Estimation en minutes"]') as HTMLInputElement
    const valSel = pop!.querySelector('select[aria-label="Valeur en étoiles"]') as HTMLSelectElement
    const dueIn = pop!.querySelector('input[aria-label="Échéance en date naturelle"]') as HTMLInputElement
    const tagsIn = pop!.querySelector('input[aria-label="Tags"]') as HTMLInputElement
    const recurSel = pop!.querySelector('select[aria-label="Récurrence"]') as HTMLSelectElement
    await React.act(async () => {
      setInput(titleIn, 'Rapport annuel Q3')
      setInput(estIn, '90')
      setSelect(valSel, '5')
      setInput(dueIn, 'demain')
      setInput(tagsIn, '#pro, urgent')
      setSelect(recurSel, 'daily')
    })
    await flush(React, 60)
    const hint = pop!.querySelector('.ck-due-hint')
    expect(hint?.textContent).toContain('→')
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const tmr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`
    expect(hint?.textContent).toContain(tmr)

    const subIn = pop!.querySelector('input[aria-label="Nouvelle sous-tâche"]') as HTMLInputElement
    await React.act(async () => {
      setInput(subIn, 'Relire le chapitre 2')
    })
    await click(React, btn('Ajouter la sous-tâche')!)
    await flush(React, 120)
    expect((await store.listSubtasks()).map((s) => s.label)).toContain('Relire le chapitre 2')

    await click(React, btn('Enregistrer la tâche')!)
    await flush(React, 150)
    const t = (await store.listTasks()).find((x) => x.id === 'a')!
    expect(t.title).toBe('Rapport annuel Q3')
    expect(t.estMin).toBe(90)
    expect(t.value).toBe(5)
    expect(t.due).toBe(tmr)
    expect(t.tags).toEqual(['pro', 'urgent'])
    expect(t.recur).toBe('daily')
    expect(div.querySelector('[data-pop="ck-task"]')).toBeFalsy()
    const card = cardOf(div, 'Rapport annuel Q3')
    expect(card.textContent).toContain('#pro')
    expect(card.textContent).toContain('🔄')
    expect(card.textContent).toContain('🗓️')
    await unmount(React, root, div)
  }, 30000)

  it('suppression avec toast « Annuler » : la tâche revient en base', async () => {
    const { React, root, div, store, btn } = await renderApp(async (st) => {
      await st.putTask(mkTask('a', 'Tâche à supprimer'))
    })
    await flush(React, 150)
    await click(React, cardOf(div, 'Tâche à supprimer'))
    await flush(React, 100)
    await click(React, btn('Supprimer la tâche')!)
    await flush(React, 200)
    expect((await store.listTasks()).length).toBe(0)
    const toast = Array.from(div.querySelectorAll('.toast')).find((t) => t.textContent?.includes('supprimée'))
    expect(toast).toBeTruthy()
    const annuler = Array.from(toast!.querySelectorAll('button')).find((b) => b.textContent === 'Annuler') as HTMLButtonElement
    await click(React, annuler)
    await flush(React, 200)
    const tasks = await store.listTasks()
    expect(tasks.length).toBe(1)
    expect(tasks[0].title).toBe('Tâche à supprimer')
    expect(cardOf(div, 'Tâche à supprimer')).toBeTruthy()
    await unmount(React, root, div)
  }, 30000)

  it('import de liste (puces nettoyées), recherche, filtre par tag, grenouille 🐸 depuis le kanban', async () => {
    const { React, root, div, store, btn } = await renderApp(async (st) => {
      await st.putTask(mkTask('a', 'Tâche taguée', { tags: ['pro'] }))
    })
    await flush(React, 150)
    await click(React, btn('Importer une liste de tâches')!)
    await flush(React, 80)
    const ta = div.querySelector('textarea[aria-label="Liste de tâches à importer"]') as HTMLTextAreaElement
    await React.act(async () => {
      setInput(ta, '- Rappeler le plombier\nPréparer la présentation\n• Lire 20 pages\n')
    })
    await click(React, btn('Importer dans À faire')!)
    await flush(React, 250)
    const titles = (await store.listTasks()).map((t) => t.title)
    expect(titles).toEqual(expect.arrayContaining(['Rappeler le plombier', 'Préparer la présentation', 'Lire 20 pages', 'Tâche taguée']))

    const search = div.querySelector('input[aria-label="Rechercher une tâche"]') as HTMLInputElement
    await React.act(async () => {
      setInput(search, 'plombier')
    })
    await flush(React, 80)
    expect(div.querySelectorAll('.ck-card-task').length).toBe(1)
    await React.act(async () => {
      setInput(search, '')
    })
    await flush(React, 80)

    const tagChip = Array.from(div.querySelectorAll('.ck-tag-filters .ck-chip')).find((b) => b.textContent === '#pro') as HTMLButtonElement
    await click(React, tagChip)
    await flush(React, 80)
    expect(div.querySelectorAll('.ck-card-task').length).toBe(1)
    expect(cardOf(div, 'Tâche taguée')).toBeTruthy()
    await click(React, tagChip)
    await flush(React, 80)

    await click(React, btn('Grenouille du jour : Tâche taguée')!)
    await flush(React, 150)
    expect(await store.loadKV('todayTask')).toBe('a')
    await unmount(React, root, div)
  }, 30000)
})
