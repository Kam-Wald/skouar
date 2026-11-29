// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

const flush = async (React: typeof import('react'), ms = 90) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

const CODE = 'const a = 1\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  for (const t of ['projects', 'nodes', 'ui', 'versions', 'commits', 'branches', 'kv']) await store.db.table(t).clear()
  const p = await store.ensureDefaultProject()
  const n = makeNode(p.id, null, 'file', 'app.ts', CODE)
  await store.saveNode(n)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [n.id], activeTab: n.id })
  return { store, p, n }
}

async function renderApp() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const KodApp = (await import('../src/apps/kod/KodApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/kod'] }, React.createElement(KodApp)))
  })
  await flush(React, 110)
  return { React, root, div }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const btnsPrefix = (div: HTMLElement, prefix: string): HTMLButtonElement[] =>
  Array.from(div.querySelectorAll('button')).filter((b) => b.getAttribute('aria-label')?.startsWith(prefix)) as HTMLButtonElement[]

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    ;(el as HTMLButtonElement).click()
  })
}

const key = async (React: typeof import('react'), target: HTMLElement, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const typeText = async (React: typeof import('react'), ta: HTMLTextAreaElement, value: string): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, value)
    ta.setSelectionRange(value.length, value.length)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Kod — historique versions + mini-git (smoke jsdom, CDC §11/§12)', () => {
  it('2 saves → 2 versions, diff, restauration + garde-fou, commit projet → badge ● disparaît, branches, restauration commit avec résumé + garde-fou, persistance', async () => {
    const { store, n } = await seed()
    const { React, root, div } = await renderApp()
    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement

    expect(div.querySelector('.kd-git-dot')).toBeTruthy()

    await typeText(React, ta, CODE + 'const b = 2\n')
    await key(React, ta, { key: 's', ctrlKey: true })
    await flush(React, 120)
    await typeText(React, ta, CODE + 'const b = 2\nconst c = 3\n')
    await key(React, ta, { key: 's', ctrlKey: true })
    await flush(React, 120)
    expect((await store.listVersions(n.id)).length).toBe(2)

    await click(React, btn(div, 'Historique des versions du fichier actif')!)
    await flush(React, 80)
    expect(btnsPrefix(div, 'Restaurer la version du').length).toBe(2)

    await click(React, btnsPrefix(div, 'Comparer la version du')[1])
    await flush(React, 60)
    expect(div.querySelector('[data-pop="koddiff"]')).toBeTruthy()
    expect(div.querySelectorAll('.kd-diff-add').length).toBeGreaterThan(0)
    await click(React, btn(div, 'Fermer le diff')!)
    await flush(React, 40)

    const restores = btnsPrefix(div, 'Restaurer la version du')
    await click(React, restores[1])
    await flush(React, 40)
    await click(React, btnsPrefix(div, 'Restaurer la version du')[1])
    await flush(React, 120)
    expect(ta.value).toBe(CODE + 'const b = 2\n')
    expect((await store.db.table('nodes').get(n.id))?.content).toBe(CODE + 'const b = 2\n')
    const vsAfterRestore = await store.listVersions(n.id)
    expect(vsAfterRestore.length).toBe(3)
    expect(vsAfterRestore.some((v) => v.label === 'avant restauration')).toBe(true)

    await click(React, btn(div, 'Git local (commits et branches)')!)
    await flush(React, 80)
    setInput(div.querySelector('input[aria-label="Message du commit"]') as HTMLInputElement, 'v1')
    await click(React, btn(div, 'Commit de tout le projet')!)
    await flush(React, 120)
    expect(div.textContent).toContain('v1')
    expect(div.querySelector('.kd-git-dot')).toBeFalsy()

    setInput(div.querySelector('input[aria-label="Nom de la nouvelle branche"]') as HTMLInputElement, 'dev')
    await click(React, btn(div, 'Créer la branche')!)
    await flush(React, 120)
    expect((div.querySelector('select[aria-label="Branche courante"]') as HTMLSelectElement).value).toBe('dev')
    expect(div.textContent).toContain('Aucun commit sur « dev »')
    const sel = div.querySelector('select[aria-label="Branche courante"]') as HTMLSelectElement
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(sel, 'main')
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush(React, 120)
    expect(div.textContent).toContain('v1')

    await typeText(React, ta, CODE + 'const b = 2\nconst c = 3\nconst z = 9\n')
    await flush(React, 60)
    await click(React, btn(div, 'Restaurer le commit « v1 »')!)
    await flush(React, 80)
    expect(div.querySelector('[data-pop="kodrestore"]')?.textContent).toContain('1 fichier(s) impacté(s)')
    expect(div.querySelector('[data-pop="kodrestore"]')?.textContent).toContain('perte de contenu')
    await click(React, btn(div, 'Confirmer la restauration du commit')!)
    await flush(React, 40)
    await click(React, btn(div, 'Confirmer la restauration du commit')!)
    await flush(React, 150)
    expect((await store.db.table('nodes').get(n.id))?.content).toBe(CODE + 'const b = 2\n')
    const vsGardeFou = await store.listVersions(n.id)
    expect(vsGardeFou.some((v) => v.label?.startsWith('avant restauration du commit'))).toBe(true)
    expect(div.querySelector('[data-pop="kodrestore"]')).toBeFalsy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp()
    expect((await store.listCommits(n ? (await store.listProjects())[0].id : '', 'main')).some((c) => c.message === 'v1')).toBe(true)
    expect((await store.listBranches((await store.listProjects())[0].id)).map((b) => b.name).sort()).toEqual(['dev', 'main'])
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
