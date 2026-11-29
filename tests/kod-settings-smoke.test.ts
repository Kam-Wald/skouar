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

const MD = '# Titre\n\n- a\n- b\n\ntexte **gras**\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  for (const t of ['projects', 'nodes', 'ui', 'versions', 'commits', 'branches', 'kv']) await store.db.table(t).clear()
  const p = await store.ensureDefaultProject()
  const n = makeNode(p.id, null, 'file', 'readme.md', MD)
  await store.saveNode(n)
  const n2 = makeNode(p.id, null, 'file', 'app.ts', 'function f() {\n  return 1\n}\n')
  await store.saveNode(n2)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [n.id], activeTab: n.id })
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
  await flush(React, 110)
  return { React, root, div }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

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

const openAppSettings = async (React: typeof import('react'), div: HTMLElement): Promise<void> => {
  await click(React, btn(div, 'Réglages')!)
  await flush(React, 60)
  const tab = Array.from(div.querySelectorAll('button[role="tab"]')).find((b) => b.textContent?.includes('Kod')) as HTMLButtonElement
  await click(React, tab)
  await flush(React, 60)
}

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setArea = (el: HTMLTextAreaElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Kod — réglages + keymap + panneaux (smoke jsdom, CDC §16/§17/§7.B/§7.D)', () => {
  it('⚙ réglages : keymap find→C-J appliqué (Ctrl+F ne ouvre plus, Ctrl+J oui), defaults, cleanTrailing au save, minimap/plan/aperçu/stats, mode focus', async () => {
    const { store, n, n2 } = await seed()
    const { React, root, div } = await renderApp()

    expect(div.querySelector('.kd-minimap')).toBeTruthy()
    expect(div.querySelectorAll('.kd-mm-line').length).toBe(MD.split('\n').length)

    await key(React, window, { key: 'f', ctrlKey: true })
    await flush(React, 40)
    expect(div.querySelector('input[aria-label="Rechercher"]')).toBeTruthy()
    await key(React, document, { key: 'Escape' })
    await flush(React, 40)

    await openAppSettings(React, div)
    const kmArea = div.querySelector('textarea[aria-label="Édition des raccourcis"]') as HTMLTextAreaElement
    expect(kmArea).toBeTruthy()
    expect(kmArea.value).toContain('find: C-F')
    setArea(kmArea, kmArea.value.replace('find: C-F', 'find: C-J'))
    await click(React, btn(div, 'Appliquer les raccourcis')!)
    await flush(React, 80)
    expect((await store.kv.loadKV('keymap')) as Record<string, string>).toMatchObject({ find: 'C-J' })
    await click(React, btn(div, 'Fermer les réglages')!)
    await flush(React, 40)

    await key(React, window, { key: 'f', ctrlKey: true })
    await flush(React, 40)
    expect(div.querySelector('input[aria-label="Rechercher"]')).toBeFalsy()
    await key(React, window, { key: 'j', ctrlKey: true })
    await flush(React, 40)
    expect(div.querySelector('input[aria-label="Rechercher"]')).toBeTruthy()
    await key(React, document, { key: 'Escape' })
    await flush(React, 40)

    await openAppSettings(React, div)
    await click(React, btn(div, 'Rétablir les raccourcis par défaut')!)
    await flush(React, 80)
    expect(((await store.kv.loadKV('keymap')) as Record<string, string>).find).toBe('C-F')
    const planChk = div.querySelector('input[aria-label="Afficher le plan des symboles"]') as HTMLInputElement
    planChk.click()
    await flush(React, 60)
    const prevChk = div.querySelector('input[aria-label="Afficher l\'aperçu"]') as HTMLInputElement
    prevChk.click()
    await flush(React, 60)
    const trailChk = div.querySelector('input[aria-label="Nettoyer les espaces de fin à l\'enregistrement"]') as HTMLInputElement
    trailChk.click()
    await flush(React, 80)
    expect((await store.getUi()).showPlan).toBe(true)
    expect((await store.getUi()).showPreview).toBe(true)
    expect((await store.getUi()).cleanTrailing).toBe(true)
    await click(React, btn(div, 'Fermer les réglages')!)
    await flush(React, 40)

    expect(div.querySelector('.kd-preview')).toBeTruthy()
    expect(div.querySelector('.kd-md')?.innerHTML).toContain('<h1>Titre</h1>')
    expect(div.querySelector('.kd-md')?.innerHTML).toContain('<strong>gras</strong>')
    expect(div.querySelector('.kd-plan')).toBeTruthy()

    await click(React, btn(div, 'Statistiques du projet')!)
    await flush(React, 60)
    expect(div.querySelector('[data-pop="kodstats"]')?.textContent).toContain('2 fichier(s)')
    expect(div.querySelector('[data-pop="kodstats"]')?.textContent).toContain('markdown : 1')
    expect(div.querySelector('[data-pop="kodstats"]')?.textContent).toContain('typescript : 1')
    await click(React, btn(div, 'Fermer les statistiques')!)
    await flush(React, 40)

    await click(React, btn(div, 'Fichier app.ts')!)
    await flush(React, 80)
    expect(div.querySelector('.kd-preview')).toBeFalsy()
    await click(React, btn(div, 'Plan f ligne 1')!)
    await flush(React, 60)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 1, Col 1')

    await click(React, btn(div, 'Minimap ligne 2')!)
    await flush(React, 60)
    expect(div.querySelector('.kd-status')?.textContent).toContain('Ln 2, Col 1')

    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, 'const a = 1   \n')
      ta.setSelectionRange(13, 13)
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await key(React, ta, { key: 's', ctrlKey: true })
    await flush(React, 120)
    expect((await store.db.table('nodes').get(n2.id))?.content).toBe('const a = 1\n')

    await openAppSettings(React, div)
    const focusChk = div.querySelector('input[aria-label="Mode focus"]') as HTMLInputElement
    focusChk.click()
    await flush(React, 80)
    expect(div.querySelector('.blocs-sidebar')).toBeFalsy()
    expect(div.querySelector('.kd-minimap')).toBeFalsy()
    expect((await store.getUi()).focus).toBe(true)

    await key(React, window, { key: 'k', ctrlKey: true })
    await flush(React, 60)
    await click(React, btn(div, 'Mode focus (éditeur plein écran)')!)
    await flush(React, 80)
    expect(div.querySelector('.blocs-sidebar')).toBeTruthy()
    expect((await store.getUi()).focus).toBe(false)

    await openAppSettings(React, div)
    const focusChk2 = div.querySelector('input[aria-label="Mode focus"]') as HTMLInputElement
    focusChk2.click()
    await flush(React, 80)
    expect(div.querySelector('.blocs-sidebar')).toBeFalsy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp()
    expect(again.div.querySelector('.blocs-sidebar')).toBeFalsy()
    expect((await store.kv.loadKV('keymap')) as Record<string, string>).toMatchObject({ find: 'C-F' })
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
