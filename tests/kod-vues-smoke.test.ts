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

const CODE_A = 'function f() {\n  const a = 1\n  const b = 2\n  return a + b\n}\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  for (const t of ['projects', 'nodes', 'ui', 'versions', 'commits', 'branches', 'kv']) await store.db.table(t).clear()
  const p = await store.ensureDefaultProject()
  const a = makeNode(p.id, null, 'file', 'a.ts', CODE_A)
  await store.saveNode(a)
  const b = makeNode(p.id, null, 'file', 'b.ts', '// b\n')
  await store.saveNode(b)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [a.id], activeTab: a.id })
  return { store, p, a, b }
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

const dragEnd = async (React: typeof import('react'), el: HTMLElement, x: number, y: number): Promise<void> => {
  await React.act(async () => {
    const ev = new Event('dragend', { bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'clientX', { value: x })
    Object.defineProperty(ev, 'clientY', { value: y })
    el.dispatchEvent(ev)
  })
}

describe('Kod — vues : splits par drag, sticky scroll, typewriter (smoke, CDC §7.A/§6.I/§6.J)', () => {
  it('sticky épinglé au scroll, drag onglet bord droit → split v, bord bas → split h, fermer volet, réglages sticky/typewriter, bascule typewriter via Ctrl+K', async () => {
    const { store, a, b } = await seed()
    const { React, root, div } = await renderApp()
    const lh = 13 * 1.55

    const ta = div.querySelector('textarea[aria-label="Éditeur — a.ts"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    await React.act(async () => {
      ta.scrollTop = 3 * lh
      ta.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    await flush(React, 60)
    expect(div.querySelector('.kd-sticky')?.textContent).toContain('function f() {')

    await click(React, btn(div, 'Fichier b.ts')!)
    await flush(React, 80)
    await click(React, btn(div, 'Fichier a.ts')!)
    await flush(React, 80)
    const tabB = Array.from(div.querySelectorAll('.kd-tab')).find((t) => t.getAttribute('title') === 'b.ts') as HTMLElement
    expect(tabB).toBeTruthy()

    await dragEnd(React, tabB, 500, 5)
    await flush(React, 100)
    expect(div.querySelector('.kd-splits.v')).toBeTruthy()
    expect(div.querySelectorAll('.kd-editor').length).toBe(2)
    expect(div.querySelector('.kd-split-name')?.textContent).toBe('b.ts')
    expect((await store.getUi()).split).toBe('v')
    expect((await store.getUi()).splitTab).toBe(b.id)

    await click(React, btn(div, 'Fermer le volet')!)
    await flush(React, 80)
    expect(div.querySelector('.kd-splits')).toBeFalsy()
    expect((await store.getUi()).split).toBe('none')

    await dragEnd(React, tabB, -100, 50)
    await flush(React, 100)
    expect(div.querySelector('.kd-splits.h')).toBeTruthy()
    await click(React, btn(div, 'Fermer le volet')!)
    await flush(React, 80)

    await openAppSettings(React, div)
    const stickyChk = div.querySelector('input[aria-label="Sticky scroll (ligne de contexte épinglée)"]') as HTMLInputElement
    expect(stickyChk).toBeTruthy()
    expect(stickyChk.checked).toBe(true)
    stickyChk.click()
    await flush(React, 60)
    const twChk = div.querySelector('input[aria-label="Mode machine à écrire"]') as HTMLInputElement
    expect(twChk).toBeTruthy()
    expect(twChk.checked).toBe(false)
    twChk.click()
    await flush(React, 80)
    expect((await store.getUi()).sticky).toBe(false)
    expect((await store.getUi()).typewriter).toBe(true)
    await click(React, btn(div, 'Fermer les réglages')!)
    await flush(React, 60)
    expect(div.querySelector('.kd-sticky')).toBeFalsy()

    const ta2 = div.querySelector('textarea[aria-label="Éditeur — a.ts"]') as HTMLTextAreaElement
    await React.act(async () => {
      ta2.scrollTop = 0
      ta2.setSelectionRange(45, 45)
      ta2.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    await flush(React, 60)
    expect(Math.abs(ta2.scrollTop - 3 * lh)).toBeLessThan(1)

    await key(React, window, { key: 'k', ctrlKey: true })
    await flush(React, 60)
    await click(React, btn(div, 'Mode machine à écrire')!)
    await flush(React, 80)
    expect((await store.getUi()).typewriter).toBe(false)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    expect(a.id).toBeTruthy()
  })
})
