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
  return { React, root, div, store }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const pressKey = async (React: typeof import('react'), init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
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

const todayKey = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const mkTask = (over: Record<string, unknown> = {}) => ({
  id: 'tk1',
  title: 'Rapport annuel',
  col: 'todo',
  estMin: 60,
  urgent: false,
  important: true,
  color: '#ea580c',
  value: 5,
  createdAt: 1,
  doneAt: null,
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

describe('Cockpit — C2 Aujourd’hui & minuteurs (smoke jsdom, CDC §6)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    localStorage.clear()
  })

  it('Pomodoro 25/5 : démarrage, titre d’onglet, pastilles, Espace stop, Passer → session focus + énergie + temps cumulé sur la tâche liée', async () => {
    const { React, root, div, store } = await renderApp(async (st) => {
      await st.putTask(mkTask())
    })

    const tech = Array.from(div.querySelectorAll('.ck-tech')).find((b) => b.textContent?.includes('Pomodoro 25/5')) as HTMLButtonElement
    expect(tech).toBeTruthy()
    const sel = div.querySelector('select[aria-label="Tâche liée au minuteur"]') as HTMLSelectElement
    await React.act(async () => {
      setSelect(sel, 'tk1')
    })
    await click(React, tech)
    await flush(React, 400)
    expect(div.querySelector('.ck-time')?.textContent).toBe('25:00')
    expect(document.title).toContain('25:00')
    const pills = div.querySelectorAll('.ck-pill')
    expect(pills.length).toBe(8)
    expect(pills[0].classList.contains('cur')).toBe(true)

    await pressKey(React, { code: 'Space', key: ' ' })
    await flush(React, 300)
    expect(document.title).toBe('Cockpit · Skouar')

    await click(React, tech)
    await flush(React, 400)
    expect(document.title).toContain('25:00')
    await click(React, btn(div, 'Passer au segment suivant')!)
    await flush(React, 1900)
    const sessions = await store.listSessions()
    expect(sessions.length).toBe(1)
    expect(sessions[0].kind).toBe('focus')
    expect(sessions[0].plannedSec).toBe(1500)
    expect(sessions[0].taskId).toBe('tk1')
    expect(div.querySelector('.ck-energy')).toBeTruthy()
    await click(React, btn(div, 'Énergie 4 sur 5')!)
    await flush(React, 200)
    const sessions2 = await store.listSessions()
    expect(sessions2[0].energy).toBe(4)
    const tasks = await store.listTasks()
    expect(tasks.find((t) => t.id === 'tk1')?.actualMin).toBe(25)
    await unmount(React, root, div)
  }, 30000)

  it('chrono : démarrer, attendre, Espace → session « custom » enregistrée ; 😵 interruption pendant un focus', async () => {
    const { React, root, div, store } = await renderApp()
    const chronoChip = Array.from(div.querySelectorAll('.ck-chip')).find((b) => b.textContent?.includes('Chrono')) as HTMLButtonElement
    await click(React, chronoChip)
    await flush(React, 60)
    await click(React, btn(div, 'Démarrer le minuteur')!)
    await flush(React, 1200)
    expect(div.querySelector('.ck-time')?.textContent).toBe('00:01')
    await pressKey(React, { code: 'Space', key: ' ' })
    await flush(React, 300)
    const sessions = await store.listSessions()
    expect(sessions.length).toBe(1)
    expect(sessions[0].kind).toBe('custom')
    expect(sessions[0].label).toBe('Chrono libre')
    expect(sessions[0].actualSec).toBeGreaterThanOrEqual(1)

    const tech = Array.from(div.querySelectorAll('.ck-tech')).find((b) => b.textContent?.includes('52/17')) as HTMLButtonElement
    await click(React, tech)
    await flush(React, 400)
    await click(React, btn(div, 'Noter une interruption')!)
    await flush(React, 200)
    const sessions2 = await store.listSessions()
    expect(sessions2.filter((s) => s.kind === 'interrupt').length).toBe(1)
    expect(btn(div, 'Noter une interruption')?.textContent).toContain('(1)')
    await unmount(React, root, div)
  }, 30000)

  it('reprise de minuteur persistée : bannière Reprendre (12:34) puis persistance kv ; Abandonner efface', async () => {
    const store = await import('../src/apps/cockpit/store')
    await store.clearAllTables()
    await store.db.table('kv').clear()
    await store.saveKV('ck:timer', {
      mode: 'countdown',
      running: true,
      label: 'Compte à rebours',
      endAt: Date.now() + 754_000,
      totalSec: 1500,
      plan: [],
      segIdx: 0,
      cycles: 0,
      phaseIdx: 0,
      taskId: '',
      chronoStart: 0
    })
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
    await flush(React, 250)
    const resume = div.querySelector('.ck-resume')
    expect(resume).toBeTruthy()
    expect(resume?.textContent).toContain('12:34')
    const reprendre = Array.from(div.querySelectorAll('.ck-resume button')).find((b) => b.textContent?.includes('Reprendre')) as HTMLButtonElement
    await click(React, reprendre)
    await flush(React, 400)
    expect(div.querySelector('.ck-resume')).toBeFalsy()
    expect(div.querySelector('.ck-time')?.textContent).toMatch(/^12:3[34]$/)
    expect(document.title).toContain('12:3')
    await flush(React, 900)
    const snap = await store.loadKV('ck:timer')
    expect(snap && (snap as { running: boolean }).running).toBe(true)
    await unmount(React, root, div)

    await store.saveKV('ck:timer', {
      mode: 'countdown',
      running: true,
      label: 'Compte à rebours',
      endAt: Date.now() + 60_000,
      totalSec: 1500,
      plan: [],
      segIdx: 0,
      cycles: 0,
      phaseIdx: 0,
      taskId: '',
      chronoStart: 0
    })
    const div2 = document.createElement('div')
    document.body.appendChild(div2)
    const root2 = createRoot(div2)
    await React.act(async () => {
      root2.render(React.createElement(MemoryRouter, { initialEntries: ['/app/cockpit'] }, React.createElement(CockpitApp)))
    })
    await flush(React, 250)
    const abandonner = Array.from(div2.querySelectorAll('.ck-resume button')).find((b) => b.textContent?.includes('Abandonner')) as HTMLButtonElement
    await click(React, abandonner)
    await flush(React, 900)
    expect(div2.querySelector('.ck-resume')).toBeFalsy()
    expect(await store.loadKV('ck:timer')).toBeNull()
    await unmount(React, root2, div2)
  }, 30000)

  it('grenouille 🐸 : suggestion, choix persisté (kv todayTask), Focus grenouille lance le Pomodoro lié', async () => {
    const { React, root, div, store } = await renderApp(async (st) => {
      await st.putTask(mkTask())
    })
    const suggest = div.querySelector('.ck-suggest')
    expect(suggest?.textContent).toContain('Rapport annuel')
    const choisir = suggest!.querySelector('button') as HTMLButtonElement
    await click(React, choisir)
    await flush(React, 200)
    expect(await store.loadKV('todayTask')).toBe('tk1')
    expect(div.querySelector('.ck-today-task')?.textContent).toContain('Rapport annuel')
    await click(React, btn(div, 'Focus grenouille — lancer un Pomodoro dessus')!)
    await flush(React, 400)
    expect(div.querySelector('.ck-time')?.textContent).toBe('25:00')
    expect((div.querySelector('select[aria-label="Tâche liée au minuteur"]') as HTMLSelectElement).value).toBe('tk1')
    await unmount(React, root, div)
  }, 30000)

  it('checklist du jour : compteurs −/+, case à cocher, CRUD routine et item, 🧹 tout effacer laisse 2 cases', async () => {
    const { React, root, div, store } = await renderApp()
    expect(div.textContent).toContain('Verres d’eau')
    await click(React, btn(div, 'Augmenter Verres d’eau')!)
    await flush(React, 150)
    expect(div.textContent).toContain('1/8')
    let checks = await store.listChecks(todayKey())
    expect(checks.find((c) => c.count === 1)?.done).toBe(false)

    const pauseRow = Array.from(div.querySelectorAll('.ck-check-row')).find((li) => li.textContent?.includes('Pause yeux')) as HTMLElement
    const cb = pauseRow.querySelector('input[type="checkbox"]') as HTMLInputElement
    await React.act(async () => {
      cb.click()
    })
    await flush(React, 150)
    checks = await store.listChecks(todayKey())
    expect(checks.some((c) => c.done)).toBe(true)

    const newItem = div.querySelector('input[aria-label="Nouvel item du jour"]') as HTMLInputElement
    await React.act(async () => {
      setInput(newItem, 'Lire 10 pages')
    })
    await typeEnter(React, newItem)
    await flush(React, 150)
    expect((await store.listDayItems(todayKey())).map((i) => i.label)).toContain('Lire 10 pages')

    await click(React, btn(div, 'Modifier l’item Lire 10 pages')!)
    await flush(React, 60)
    const editIn = div.querySelector('input[aria-label="Modifier l’item Lire 10 pages"]') as HTMLInputElement
    await React.act(async () => {
      setInput(editIn, 'Lire 20 pages')
    })
    await typeEnter(React, editIn)
    await flush(React, 150)
    expect((await store.listDayItems(todayKey())).map((i) => i.label)).toContain('Lire 20 pages')
    await click(React, btn(div, 'Supprimer l’item Lire 20 pages')!)
    await flush(React, 150)
    expect((await store.listDayItems(todayKey())).length).toBe(0)

    const newRoutine = div.querySelector('input[aria-label="Nouvelle routine"]') as HTMLInputElement
    const targetIn = div.querySelector('input[aria-label="Objectif compteur de la routine (0 = case à cocher)"]') as HTMLInputElement
    await React.act(async () => {
      setInput(newRoutine, 'Méditation')
      setInput(targetIn, '3')
    })
    await click(React, btn(div, 'Ajouter la routine')!)
    await flush(React, 200)
    const routines = await store.listRoutines()
    const med = routines.find((r) => r.label === 'Méditation')
    expect(med?.target).toBe(3)
    expect(div.textContent).toContain('0/3')
    await click(React, btn(div, 'Modifier la routine Méditation')!)
    await flush(React, 60)
    const editR = div.querySelector('input[aria-label="Renommer la routine Méditation"]') as HTMLInputElement
    await React.act(async () => {
      setInput(editR, 'Méditation 5 min')
    })
    await typeEnter(React, editR)
    await flush(React, 200)
    expect((await store.listRoutines()).some((r) => r.label === 'Méditation 5 min')).toBe(true)
    await click(React, btn(div, 'Supprimer la routine Méditation 5 min')!)
    await flush(React, 150)
    expect((await store.listRoutines()).some((r) => r.label === 'Méditation 5 min')).toBe(false)

    expect(div.querySelector('.ck-mood')).toBeTruthy()
    await click(React, btn(div, 'Énergie du jour 4 sur 4 — très en forme')!)
    await flush(React, 200)
    expect(await store.loadKV(`ck:mood:${todayKey()}`)).toBe(4)
    expect(btn(div, 'Énergie du jour 4 sur 4 — très en forme')!.classList.contains('active')).toBe(true)
    await click(React, btn(div, 'Énergie du jour 4 sur 4 — très en forme')!)
    await flush(React, 200)
    expect(await store.loadKV(`ck:mood:${todayKey()}`)).toBeNull()
    await click(React, btn(div, 'Énergie du jour 3 sur 4 — en forme')!)
    await flush(React, 200)
    expect(await store.loadKV(`ck:mood:${todayKey()}`)).toBe(3)

    await click(React, btn(div, 'Nouvelle journée')!)
    await flush(React, 250)
    expect((await store.listChecks(todayKey())).every((c) => !c.done && c.count === 0)).toBe(true)
    expect((await store.listDayItems(todayKey())).length).toBe(0)
    expect(div.querySelectorAll('input.ck-blank').length).toBe(2)
    expect(await store.loadKV(`ck:mood:${todayKey()}`)).toBeNull()
    expect(btn(div, 'Énergie du jour 3 sur 4 — en forme')!.classList.contains('active')).toBe(false)
    await unmount(React, root, div)
  }, 30000)

  it('objectifs de semaine, rappels et rituel de fermeture : CRUD complet + note d’hier affichée', async () => {
    const y = new Date()
    y.setDate(y.getDate() - 1)
    const yKey = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`
    const { React, root, div, store } = await renderApp(async (st) => {
      await st.putShutdown({ day: yKey, done: true, note: 'Déjà noté hier', at: 1 })
    })
    expect(div.textContent).toContain('Hier soir, tu avais noté')
    expect(div.textContent).toContain('Déjà noté hier')

    const newGoal = div.querySelector('input[aria-label="Nouvel objectif de semaine"]') as HTMLInputElement
    await React.act(async () => {
      setInput(newGoal, 'Finir le rapport')
    })
    await click(React, btn(div, 'Ajouter l’objectif de semaine')!)
    await flush(React, 200)
    expect((await store.listGoals()).some((g) => g.label === 'Finir le rapport')).toBe(true)
    expect(div.textContent).toContain('Finir le rapport — 0/0 tâche(s)')
    await click(React, btn(div, 'Modifier l’objectif Finir le rapport')!)
    await flush(React, 60)
    const editG = div.querySelector('input[aria-label="Modifier l’objectif Finir le rapport"]') as HTMLInputElement
    await React.act(async () => {
      setInput(editG, 'Finir le rapport Q3')
    })
    await typeEnter(React, editG)
    await flush(React, 200)
    expect((await store.listGoals()).some((g) => g.label === 'Finir le rapport Q3')).toBe(true)
    await click(React, btn(div, 'Supprimer l’objectif Finir le rapport Q3')!)
    await flush(React, 150)
    expect((await store.listGoals()).length).toBe(0)

    const remAt = div.querySelector('input[aria-label="Date et heure du rappel"]') as HTMLInputElement
    const remMsg = div.querySelector('input[aria-label="Message du rappel"]') as HTMLInputElement
    await React.act(async () => {
      setInput(remAt, '2099-01-01T10:30')
      setInput(remMsg, 'Appeler le dentiste')
    })
    await click(React, btn(div, 'Ajouter le rappel')!)
    await flush(React, 200)
    const rems = await store.listReminders()
    expect(rems.length).toBe(1)
    expect(rems[0].msg).toBe('Appeler le dentiste')
    expect(rems[0].at).toBe(new Date('2099-01-01T10:30').getTime())
    expect(div.textContent).toContain('Appeler le dentiste')
    await click(React, btn(div, 'Supprimer le rappel Appeler le dentiste')!)
    await flush(React, 150)
    expect((await store.listReminders()).length).toBe(0)

    await click(React, btn(div, 'Faire mon rituel de fermeture')!)
    await flush(React, 100)
    const pop = div.querySelector('[data-pop="ck-shutdown"]')
    expect(pop).toBeTruthy()
    const boxes = pop!.querySelectorAll('input[type="checkbox"]')
    await React.act(async () => {
      ;(boxes[0] as HTMLInputElement).click()
    })
    const note = pop!.querySelector('textarea[aria-label="Prochaine action de demain"]') as HTMLTextAreaElement
    await React.act(async () => {
      setInput(note, 'Préparer la réunion')
    })
    await click(React, btn(div, 'Terminer ma journée')!)
    await flush(React, 250)
    const sh = await store.getShutdown(todayKey())
    expect(sh?.done).toBe(true)
    expect(sh?.note).toBe('Préparer la réunion')
    expect(div.textContent).toContain('Fait aujourd’hui ✅')
    await unmount(React, root, div)
  }, 30000)
})
