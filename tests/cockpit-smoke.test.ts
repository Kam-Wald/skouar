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

async function renderApp() {
  const store = await import('../src/apps/cockpit/store')
  await store.clearAllTables()
  await store.db.table('kv').clear()
  localStorage.clear()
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
  await flush(React, 150)
  return { React, root, div, store }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement, init: MouseEventInit = {}): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const readBlob = (b: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(String(fr.result))
    fr.onerror = () => rej(fr.error)
    fr.readAsText(b)
  })

const unmount = async (React: typeof import('react'), root: { unmount: () => void }, div: HTMLElement): Promise<void> => {
  await React.act(async () => {
    root.unmount()
  })
  div.remove()
}

describe('Cockpit — coquille C1 (smoke jsdom, CDC §1/§4/§11.A/§13)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('rend la sidebar (stats du jour, nav 5 vues) et navigue entre les vues avec état vide', async () => {
    const { React, root, div } = await renderApp()
    const html = div.innerHTML
    for (const needle of ['blocs-app', 'Cockpit', 'ck-nav', 'min de focus aujourd’hui', 'tâches en cours', '0/3']) {
      expect(html).toContain(needle)
    }
    for (const label of ['Vue Aujourd’hui', 'Vue Kanban', 'Vue Matrice', 'Vue Revue', 'Vue Conseils']) {
      expect(btn(div, label)).toBeTruthy()
    }
    const today = btn(div, 'Vue Aujourd’hui')!
    expect(today.classList.contains('active')).toBe(true)
    expect(today.getAttribute('aria-current')).toBe('page')
    const h1 = div.querySelector('.ck-view-title')
    expect(h1?.textContent).toContain('Aujourd’hui')
    expect(div.querySelector('.ck-view-sub')?.textContent).toContain('Minuteurs')
    expect(div.querySelector('.ck-timer-card')).toBeTruthy()
    expect(div.querySelector('.ck-empty')).toBeFalsy()

    const expected: [string, string, string][] = [
      ['Vue Kanban', 'Kanban', ''],
      ['Vue Matrice', 'Matrice', ''],
      ['Vue Revue', 'Revue', ''],
      ['Vue Conseils', 'Conseils', ''],
      ['Vue Aujourd’hui', 'Aujourd’hui', '']
    ]
    for (const [label, title, emptyTitle] of expected) {
      await click(React, btn(div, label)!)
      await flush(React, 40)
      expect(div.querySelector('.ck-view-title')?.textContent).toContain(title)
      const active = btn(div, label)!
      expect(active.classList.contains('active')).toBe(true)
      expect(active.getAttribute('aria-current')).toBe('page')
      expect(btn(div, 'Vue Aujourd’hui')!.getAttribute('aria-current')).toBe(label === 'Vue Aujourd’hui' ? 'page' : null)
      if (label === 'Vue Kanban') {
        expect(div.querySelector('.ck-kanban')).toBeTruthy()
      } else if (label === 'Vue Matrice') {
        expect(div.querySelector('.ck-matrix')).toBeTruthy()
      } else if (label === 'Vue Revue') {
        expect(div.querySelector('.ck-review')).toBeTruthy()
      } else if (label === 'Vue Conseils') {
        expect(div.querySelector('.ck-advice')).toBeTruthy()
      } else if (emptyTitle) {
        expect(div.querySelector('.ck-empty-title')?.textContent).toContain(emptyTitle)
      } else {
        expect(div.querySelector('.ck-timer-card')).toBeTruthy()
      }
    }
    await unmount(React, root, div)
  }, 25000)

  it('tâche rapide (N) : popover, saisie, clic Créer → persistée en base ; Échap ferme', async () => {
    const { React, root, div, store } = await renderApp()
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))
    })
    await flush(React, 40)
    const pop = div.querySelector('[data-pop="ck-quick"]')
    expect(pop).toBeTruthy()
    const input = div.querySelector('input[aria-label="Titre de la tâche"]') as HTMLInputElement
    expect(input).toBeTruthy()
    await React.act(async () => {
      setInput(input, 'Acheter du pain')
    })
    await click(React, btn(div, 'Créer la tâche')!)
    await flush(React, 120)
    const tasks = await store.listTasks()
    expect(tasks.length).toBe(1)
    expect(tasks[0].title).toBe('Acheter du pain')
    expect(tasks[0].col).toBe('todo')
    expect(div.querySelector('[data-pop="ck-quick"]')).toBeFalsy()

    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))
    })
    await flush(React, 40)
    expect(div.querySelector('[data-pop="ck-quick"]')).toBeTruthy()
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(React, 40)
    expect(div.querySelector('[data-pop="ck-quick"]')).toBeFalsy()

    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))
    })
    await flush(React, 40)
    const input2 = div.querySelector('input[aria-label="Titre de la tâche"]') as HTMLInputElement
    await React.act(async () => {
      setInput(input2, 'Appeler le médecin')
      input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await flush(React, 120)
    const tasks2 = await store.listTasks()
    expect(tasks2.length).toBe(2)
    expect(tasks2.map((t) => t.title)).toContain('Appeler le médecin')
    await unmount(React, root, div)
  }, 25000)

  it('export JSON capturé (app=skouar-cockpit) puis import valide : remplace + snapshot preImport + export de sécurité ; import invalide → toast, rien perdu', async () => {
    const { React, root, div, store } = await renderApp()
    await store.putTask({
      id: 't1',
      title: 'Tâche locale',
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
      recur: null
    })
    await flush(React, 60)

    const captured: Blob[] = []
    const names: string[] = []
    const origUrl = URL.createObjectURL
    const origClick = HTMLAnchorElement.prototype.click
    URL.createObjectURL = ((b: Blob) => {
      captured.push(b)
      return 'blob:test'
    }) as typeof URL.createObjectURL
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      names.push(this.download)
    }

    await click(React, btn(div, 'Exporter les données (JSON)')!)
    await flush(React, 120)
    expect(captured.length).toBe(1)
    expect(names[0]).toMatch(/^cockpit-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/)
    const parsed = JSON.parse(await readBlob(captured[0]))
    expect(parsed.app).toBe('skouar-cockpit')
    expect(parsed.tasks.length).toBe(1)
    expect(parsed.tasks[0].title).toBe('Tâche locale')

    const importPayload = JSON.stringify({
      app: 'skouar-cockpit',
      at: 42,
      sessions: [],
      tasks: [
        {
          id: 'x1',
          title: 'Tâche importée',
          col: 'doing',
          estMin: 15,
          urgent: true,
          important: true,
          color: '#ea580c',
          value: 5,
          createdAt: 2,
          doneAt: null,
          actualMin: 0,
          due: null,
          tags: ['pro'],
          goalId: null,
          recur: null
        }
      ],
      subtasks: [],
      routines: [],
      dayChecks: [],
      dayItems: [],
      shutdowns: [],
      goals: [],
      reminders: []
    })
    const inp = div.querySelector('input[aria-label="Fichier de sauvegarde JSON à importer"]') as HTMLInputElement
    expect(inp).toBeTruthy()
    const file = new File([importPayload], 'sauvegarde.json', { type: 'application/json' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [file], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 400)
    const tasks = await store.listTasks()
    expect(tasks.length).toBe(1)
    expect(tasks[0].id).toBe('x1')
    expect(tasks[0].title).toBe('Tâche importée')
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
    expect(captured.length).toBe(2)
    expect(names[1]).toMatch(/^cockpit-sauvegarde-avant-import-\d{4}-\d{2}-\d{2}\.json$/)
    const safety = JSON.parse(await readBlob(captured[1]))
    expect(safety.tasks[0].title).toBe('Tâche locale')

    const bad = new File(['{"app":"autre-chose"}'], 'bad.json', { type: 'application/json' })
    await React.act(async () => {
      Object.defineProperty(inp, 'files', { value: [bad], configurable: true })
      inp.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 300)
    expect(div.querySelector('.toast')?.textContent).toContain('Import impossible')
    expect((await store.listTasks()).length).toBe(1)
    expect((await store.listTasks())[0].id).toBe('x1')

    URL.createObjectURL = origUrl
    HTMLAnchorElement.prototype.click = origClick
    await unmount(React, root, div)
  }, 25000)

  it('popover « ? » raccourcis : ouvre, liste les gestes, Échap ferme', async () => {
    const { React, root, div } = await renderApp()
    await click(React, btn(div, 'Aide')!)
    await flush(React, 40)
    const pop = div.querySelector('[role="dialog"][aria-label="Aide — Cockpit"]')
    expect(pop).toBeTruthy()
    const text = pop!.textContent ?? ''
    for (const needle of ['N', 'Espace', 'Ctrl K', 'Échap']) {
      expect(text).toContain(needle)
    }
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(React, 40)
    expect(div.querySelector('[role="dialog"][aria-label="Aide — Cockpit"]')).toBeFalsy()
    await unmount(React, root, div)
  }, 25000)

  it('le registry expose cockpit avec composant (tuile cliquable)', async () => {
    const { apps } = await import('../src/apps/registry')
    const ck = apps.find((a) => a.id === 'cockpit')
    expect(ck).toBeTruthy()
    expect(ck?.soon).toBeFalsy()
    expect(ck?.component).toBeTruthy()
    expect(ck?.name).toBe('Cockpit')
  })
})
