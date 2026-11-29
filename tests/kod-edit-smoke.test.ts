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

const CODE = 'function f() {\n  return 1\n}\n'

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
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, activeTab: n.id })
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

const key = async (React: typeof import('react'), ta: HTMLTextAreaElement, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    ta.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const typeText = async (React: typeof import('react'), ta: HTMLTextAreaElement, value: string, caret: number): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, value)
    ta.setSelectionRange(caret, caret)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Kod — éditeur cœur (smoke jsdom, vrais événements, CDC §6.A/6.B/6.C/6.F)', () => {
  it('ouverture, gouttière+plis, frappe, undo/redo, Tab, Ctrl+/, dup, Alt+↓, Ctrl+S en base (jamais de placeholder), switch fichier, persistance', async () => {
    const { store, n, n2 } = await seed()
    const { React, root, div } = await renderApp()

    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    expect(ta.value).toBe(CODE)
    expect(div.querySelectorAll('.kd-gline').length).toBe(4)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 1, Col 1')
    expect(div.querySelector('.kd-status')?.textContent).toContain('6 mots')
    expect(div.querySelector('.kd-hl')?.innerHTML).toContain('tok-')

    await click(React, btnPrefix(div, 'Ligne 1')!)
    await flush(React, 40)
    expect(ta.value).toContain('⋯ 2 lignes')
    expect(div.querySelectorAll('.kd-gline').length).toBe(3)
    await click(React, btn(div, 'Déplier tous les blocs')!)
    await flush(React, 40)
    expect(ta.value).toBe(CODE)

    await click(React, btn(div, 'Replier tous les blocs')!)
    await flush(React, 40)
    expect(ta.value).toContain('⋯ 2 lignes')
    await key(React, ta, { key: 's', ctrlKey: true })
    await flush(React, 100)
    expect((await store.db.table('nodes').get(n.id))?.content).toBe(CODE)
    await click(React, btn(div, 'Déplier tous les blocs')!)
    await flush(React, 40)
    expect(ta.value).toBe(CODE)

    await typeText(React, ta, CODE + 'x', CODE.length + 1)
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('● modifié')
    expect(div.querySelector('.kd-status')?.textContent).toContain('7 mots')

    await key(React, ta, { key: 'z', ctrlKey: true })
    await flush(React, 40)
    expect(ta.value).toBe(CODE)
    await key(React, ta, { key: 'y', ctrlKey: true })
    await flush(React, 40)
    expect(ta.value).toBe(CODE + 'x')

    await React.act(async () => {
      ta.setSelectionRange(CODE.length + 1, CODE.length + 1)
    })
    await key(React, ta, { key: '(' })
    await flush(React, 40)
    expect(ta.value).toBe(CODE + 'x()')
    expect(ta.selectionStart).toBe(CODE.length + 2)

    await React.act(async () => {
      ta.setSelectionRange(ta.value.length, ta.value.length)
    })
    await key(React, ta, { key: 'Tab' })
    await flush(React, 40)
    expect(ta.value).toBe(CODE + 'x()  ')

    await key(React, ta, { key: '/', ctrlKey: true })
    await flush(React, 40)
    expect(ta.value).toBe('function f() {\n  return 1\n}\n// x()  ')

    await React.act(async () => {
      ta.setSelectionRange(ta.value.length, ta.value.length)
    })
    await key(React, ta, { key: 'd', ctrlKey: true, shiftKey: true })
    await flush(React, 40)
    expect(ta.value).toBe('function f() {\n  return 1\n}\n// x()  \n// x()  ')

    await React.act(async () => {
      ta.setSelectionRange(0, 0)
    })
    await key(React, ta, { key: 'ArrowDown', altKey: true })
    await flush(React, 40)
    expect(ta.value).toBe('  return 1\nfunction f() {\n}\n// x()  \n// x()  ')

    await key(React, ta, { key: 's', ctrlKey: true })
    await flush(React, 100)
    expect((await store.db.table('nodes').get(n.id))?.content).toBe(ta.value)
    expect(div.querySelector('.kd-status')?.textContent).not.toContain('● modifié')

    await click(React, btn(div, 'Fichier other.ts')!)
    await flush(React, 100)
    const ta2 = div.querySelector('textarea[aria-label="Éditeur — other.ts"]') as HTMLTextAreaElement
    expect(ta2).toBeTruthy()
    expect(ta2.value).toBe('// autre\n')

    await click(React, btn(div, 'Fichier app.ts')!)
    await flush(React, 100)
    expect((div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement).value).toBe(ta.value)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp()
    const ta3 = again.div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    expect(ta3).toBeTruthy()
    expect(ta3.value).toBe(ta.value)
    expect((await store.db.table('nodes').get(n2.id))?.content).toBe('// autre\n')
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
