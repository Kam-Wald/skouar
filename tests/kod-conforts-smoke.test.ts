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

const CODE = 'const foo = 1\nfoo()\nfoo()\n'
const BIG = 5 * 1024 * 1024 + 10

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  for (const t of ['projects', 'nodes', 'ui', 'versions', 'commits', 'branches', 'kv']) await store.db.table(t).clear()
  const p = await store.ensureDefaultProject()
  const html = makeNode(p.id, null, 'file', 'index.html', '')
  await store.saveNode(html)
  const ts = makeNode(p.id, null, 'file', 'app.ts', CODE)
  await store.saveNode(ts)
  const big = makeNode(p.id, null, 'file', 'big.txt', 'x'.repeat(BIG))
  await store.saveNode(big)
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [ts.id], activeTab: ts.id })
  return { store, p, html, ts, big }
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

const key = async (React: typeof import('react'), target: HTMLElement, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const typeIn = async (React: typeof import('react'), ta: HTMLTextAreaElement, value: string, caret: number): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, value)
    ta.setSelectionRange(caret, caret)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Kod — conforts v2 : Emmet, multi-curseur, colonne, zoom, gros fichier (smoke, CDC §6.D/§6.E/§6.F/§6.G)', () => {
  it('Tab=Emmet (ul>li*2, ! boilerplate fr), Ctrl+D multi-édition, Ctrl+Shift+L, Alt+clic colonne, Ctrl+molette zoom persisté, >5 Mo lecture seule', async () => {
    const { store, html, big } = await seed()
    const { React, root, div } = await renderApp()

    await click(React, btn(div, 'Fichier index.html')!)
    await flush(React, 80)
    let ta = div.querySelector('textarea[aria-label="Éditeur — index.html"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    await typeIn(React, ta, 'ul>li*2', 7)
    await key(React, ta, { key: 'Tab' })
    await flush(React, 40)
    expect(ta.value).toBe('<ul>\n  <li></li>\n  <li></li>\n</ul>')

    await typeIn(React, ta, '!', 1)
    await key(React, ta, { key: 'Tab' })
    await flush(React, 40)
    expect(ta.value).toContain('<!doctype html>')
    expect(ta.value).toContain('<html lang="fr">')
    expect(ta.value).toContain('<title></title>')
    expect(ta.selectionStart).toBe(ta.value.indexOf('<title>') + '<title>'.length)

    await click(React, btn(div, 'Fichier app.ts')!)
    await flush(React, 80)
    ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    expect(ta.value).toBe(CODE)
    await React.act(async () => {
      ta.setSelectionRange(7, 7)
    })
    await key(React, ta, { key: 'd', ctrlKey: true })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('1 curseur(s)')
    await key(React, ta, { key: 'd', ctrlKey: true })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('2 curseur(s)')
    await key(React, ta, { key: 'd', ctrlKey: true })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('3 curseur(s)')
    await key(React, ta, { key: 'x' })
    await flush(React, 40)
    expect(ta.value).toBe(CODE.replaceAll('foo', 'x'))
    expect(div.querySelector('.kd-status')?.textContent).not.toContain('curseur(s)')

    await React.act(async () => {
      ta.setSelectionRange(7, 7)
    })
    await key(React, ta, { key: 'l', ctrlKey: true, shiftKey: true })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('3 curseur(s)')
    await key(React, ta, { key: 'Escape' })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).not.toContain('curseur(s)')

    await typeIn(React, ta, 'aaa\nbb\ncccc\n', 3)
    await React.act(async () => {
      ta.setSelectionRange(1, 1)
      ta.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }))
    })
    await flush(React, 40)
    expect(div.querySelector('.kd-status')?.textContent).toContain('sélection colonne')
    await React.act(async () => {
      ta.setSelectionRange(1, 8)
    })
    await key(React, ta, { key: 'x' })
    await flush(React, 40)
    expect(ta.value).toBe('axaa\nbxb\ncxccc\n')

    const sec = div.querySelector('.kd-editor') as HTMLElement
    expect(sec.style.fontSize).toBe('13px')
    await React.act(async () => {
      const ev = new MouseEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true })
      Object.defineProperty(ev, 'deltaY', { value: -100 })
      sec.dispatchEvent(ev)
    })
    await flush(React, 80)
    expect(sec.style.fontSize).toBe('14px')
    expect((await store.getUi()).fontSize).toBe(14)
    await React.act(async () => {
      const ev = new MouseEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true })
      Object.defineProperty(ev, 'deltaY', { value: 100 })
      sec.dispatchEvent(ev)
    })
    await flush(React, 80)
    expect((await store.getUi()).fontSize).toBe(13)

    await click(React, btn(div, 'Fichier big.txt')!)
    await flush(React, 400)
    const taBig = div.querySelector('textarea[aria-label="Éditeur — big.txt"]') as HTMLTextAreaElement
    expect(taBig).toBeTruthy()
    expect(taBig.readOnly).toBe(true)
    expect(div.querySelector('.kd-bigwarn')).toBeTruthy()
    expect(taBig.value.length).toBe(BIG)
    const before = taBig.value
    await key(React, taBig, { key: 'a' })
    await flush(React, 40)
    expect(taBig.value).toBe(before)

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    expect(html.id).toBeTruthy()
    expect(big.id).toBeTruthy()
  }, 30000)
})
