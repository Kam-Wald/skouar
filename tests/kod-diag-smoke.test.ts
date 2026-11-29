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

const APP = "import { helper } from './lib'\n// TODO finir\nhelper()\n"
const LIB = 'export function helper() {\n  return 1\n}\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  await store.db.table('projects').clear()
  await store.db.table('nodes').clear()
  await store.db.table('ui').clear()
  const p = await store.ensureDefaultProject()
  const dir = makeNode(p.id, null, 'dir', 'src')
  await store.saveNode(dir)
  const n = makeNode(p.id, dir.id, 'file', 'app.ts', APP)
  await store.saveNode(n)
  const n2 = makeNode(p.id, dir.id, 'file', 'lib.ts', LIB)
  await store.saveNode(n2)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [n.id], activeTab: n.id, expanded: [dir.id] })
  return { store, p, n, n2, dir }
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

describe('Kod — diagnostics + définitions (smoke jsdom, CDC §9/§10)', () => {
  it('panneau ⚠ (statique + syntaxe debouncée), clic → ligne, Ctrl+F12 sur symbole → autre fichier, Ctrl+F12 sur import relatif → résolution, Ctrl+clic', async () => {
    const { n2 } = await seed()
    const { React, root, div } = await renderApp()
    await flush(React, 700)

    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    expect(btn(div, 'Problèmes (1)')).toBeTruthy()

    await click(React, btn(div, 'Problèmes (1)')!)
    await flush(React, 40)
    expect(div.textContent).toContain('TODO finir')
    await click(React, btnPrefix(div, 'Problème ligne 2')!)
    await flush(React, 60)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')
    expect(div.querySelector('[data-pop="kodprobs"]')).toBeFalsy()

    await React.act(async () => {
      ta.setSelectionRange(APP.indexOf('helper()') + 2, APP.indexOf('helper()') + 2)
    })
    await key(React, ta, { key: 'F12', ctrlKey: true })
    await flush(React, 100)
    const taLib = div.querySelector('textarea[aria-label="Éditeur — lib.ts"]') as HTMLTextAreaElement
    expect(taLib).toBeTruthy()
    expect(taLib.value).toBe(LIB)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 1, Col 1')

    const tabApp = Array.from(div.querySelectorAll('.kd-tab')).find((t) => t.textContent?.includes('app.ts')) as HTMLElement
    await click(React, tabApp)
    await flush(React, 80)
    const ta2 = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    await React.act(async () => {
      ta2.setSelectionRange(APP.indexOf('./lib') + 3, APP.indexOf('./lib') + 3)
    })
    await key(React, ta2, { key: 'F12', ctrlKey: true })
    await flush(React, 100)
    expect(div.querySelector('textarea[aria-label="Éditeur — lib.ts"]')).toBeTruthy()

    await click(React, tabApp)
    await flush(React, 80)
    const ta3 = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    await React.act(async () => {
      ta3.setSelectionRange(APP.indexOf('helper()') + 2, APP.indexOf('helper()') + 2)
      ta3.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
    })
    await flush(React, 100)
    expect(div.querySelector('textarea[aria-label="Éditeur — lib.ts"]')).toBeTruthy()

    await click(React, tabApp)
    await flush(React, 80)
    const ta4 = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    await typeText(React, ta4, APP + 'const = 1\n')
    await flush(React, 800)
    const probsBtn = Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.startsWith('Problèmes (')) as HTMLButtonElement
    expect(probsBtn.getAttribute('aria-label')).toBe('Problèmes (2)')
    await click(React, probsBtn)
    await flush(React, 40)
    expect(div.querySelector('[data-pop="kodprobs"]')?.textContent).toContain('TODO finir')
    const synBtn = Array.from(div.querySelectorAll('button')).find((b) => {
      const l = b.getAttribute('aria-label') ?? ''
      return l.startsWith('Problème ligne') && !l.startsWith('Problème ligne 2')
    }) as HTMLButtonElement
    expect(synBtn).toBeTruthy()
    const synLine = Number(/Problème ligne (\d+)/.exec(synBtn.getAttribute('aria-label')!)![1])
    await click(React, synBtn)
    await flush(React, 60)
    expect(div.querySelector('.kd-status')?.textContent).toContain(`Ln ${synLine}, Col 1`)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
