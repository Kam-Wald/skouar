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

const flush = async (React: typeof import('react'), ms = 80) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

const CODE = 'function f() {\n  return 1\n}\nconst x = 2\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  await store.db.table('projects').clear()
  await store.db.table('nodes').clear()
  await store.db.table('ui').clear()
  const p = await store.ensureDefaultProject()
  const n = makeNode(p.id, null, 'file', 'app.ts', CODE)
  await store.saveNode(n)
  const n2 = makeNode(p.id, null, 'file', 'other.ts', '// autre\n')
  await store.saveNode(n2)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id })
  return { store, p, n, n2 }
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
  await flush(React, 100)
  return { React, root, div }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const btnPrefix = (div: HTMLElement, prefix: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.startsWith(prefix)) as HTMLButtonElement | undefined

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    ;(el as HTMLButtonElement).click()
  })
}

const key = async (React: typeof import('react'), target: HTMLElement | Window, init: KeyboardEventInit): Promise<void> => {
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

const tabByName = (div: HTMLElement, name: string): HTMLElement | undefined =>
  Array.from(div.querySelectorAll('.kd-tab')).find((t) => t.textContent?.includes(name)) as HTMLElement | undefined

describe('Kod — onglets + signets (smoke jsdom, CDC §7.A/§6.B/§7.C)', () => {
  it('ouvrir/activer/fermer/réouvrir (Ctrl+Shift+T), épingler, dirty, + nouveau fichier, signet gouttière + F2 + panneau, persistance', async () => {
    const { store, n, n2 } = await seed()
    const { React, root, div } = await renderApp()

    await click(React, btn(div, 'Fichier app.ts')!)
    await flush(React, 80)
    expect(tabByName(div, 'app.ts')).toBeTruthy()
    expect((div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement).value).toBe(CODE)

    await click(React, btn(div, 'Fichier other.ts')!)
    await flush(React, 80)
    expect(div.querySelectorAll('.kd-tab').length).toBe(2)
    expect(tabByName(div, 'other.ts')?.classList.contains('active')).toBe(true)
    const taOther = div.querySelector('textarea[aria-label="Éditeur — other.ts"]') as HTMLTextAreaElement
    expect(taOther.value).toBe('// autre\n')

    await typeText(React, taOther, '// autre\n// modifié\n')
    await flush(React, 40)
    expect(tabByName(div, 'other.ts')?.querySelector('.kd-tab-dot')).toBeTruthy()

    await click(React, tabByName(div, 'app.ts')!)
    await flush(React, 80)
    expect((div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement).value).toBe(CODE)
    expect(tabByName(div, 'app.ts')?.classList.contains('active')).toBe(true)

    await click(React, btn(div, "Fermer l'onglet other.ts")!)
    await flush(React, 80)
    expect(div.querySelectorAll('.kd-tab').length).toBe(1)
    expect(btn(div, "Rouvrir l'onglet fermé (Ctrl+Shift+T)")).toBeTruthy()

    await key(React, window, { key: 't', ctrlKey: true, shiftKey: true })
    await flush(React, 80)
    expect(div.querySelectorAll('.kd-tab').length).toBe(2)
    expect(tabByName(div, 'other.ts')?.classList.contains('active')).toBe(true)
    expect((div.querySelector('textarea[aria-label="Éditeur — other.ts"]') as HTMLTextAreaElement).value).toBe('// autre\n// modifié\n')

    await React.act(async () => {
      tabByName(div, 'app.ts')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    })
    await flush(React, 40)
    await click(React, btn(div, 'Épingler app.ts')!)
    await flush(React, 80)
    expect(tabByName(div, 'app.ts')?.querySelector('.kd-pin')).toBeTruthy()
    expect((await store.getUi()).pinned).toContain(n.id)

    await click(React, btn(div, 'Nouveau fichier — choisir une extension')!)
    await flush(React, 40)
    await click(React, btn(div, 'Nouveau fichier .ts')!)
    await flush(React, 100)
    const nodes = await store.db.table('nodes').toArray()
    const nn = nodes.find((x) => x.name === 'nouveau.ts')
    expect(nn).toBeTruthy()
    expect(tabByName(div, 'nouveau.ts')).toBeTruthy()
    expect(div.querySelector('textarea[aria-label="Éditeur — nouveau.ts"]')).toBeTruthy()

    await click(React, tabByName(div, 'app.ts')!)
    await flush(React, 80)
    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    await click(React, btnPrefix(div, 'Ligne 2')!)
    await flush(React, 80)
    expect((await store.getUi()).bookmarks[n.id]).toEqual([1])
    expect(btnPrefix(div, 'Ligne 2')?.textContent).toContain('🔖')

    await key(React, ta, { key: 'F2' })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')
    await key(React, ta, { key: 'F2', shiftKey: true })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')

    await click(React, btnPrefix(div, 'Signets du projet')!)
    await flush(React, 40)
    const bmBtn = btn(div, 'Aller au signet app.ts ligne 2')
    expect(bmBtn).toBeTruthy()
    await click(React, bmBtn!)
    await flush(React, 80)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp()
    expect(again.div.querySelectorAll('.kd-tab').length).toBe(3)
    expect(tabByName(again.div, 'app.ts')?.classList.contains('active')).toBe(true)
    expect((await store.getUi()).bookmarks[n.id]).toEqual([1])
    expect((await store.db.table('nodes').get(n2.id))?.content).toBe('// autre\n')
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
