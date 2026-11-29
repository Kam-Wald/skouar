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

const flush = async (React: typeof import('react'), ms = 120) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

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

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    ;(el as HTMLButtonElement).click()
  })
}

async function pickFiles(React: typeof import('react'), div: HTMLElement, files: File[]): Promise<void> {
  const inp = div.querySelector('input[type="file"]') as HTMLInputElement
  expect(inp).toBeTruthy()
  Object.defineProperty(inp, 'files', { value: files, configurable: true })
  await React.act(async () => {
    inp.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await flush(React, 150)
}

describe('Kod — import de fichiers (smoke jsdom, CDC §4.C)', () => {
  it('bouton 📥 + input caché : importe texte et image (data-URL), dédup « (2) », ignore > 8 Mo, drop fenêtre, persistance', async () => {
    const { React, root, div } = await renderApp()
    const { db } = await import('../src/apps/kod/store')

    expect(btn(div, 'Importer des fichiers')).toBeTruthy()
    expect(div.textContent).toContain('Glissez des fichiers')

    await pickFiles(React, div, [new File(['const a = 1'], 'app.ts', { type: 'text/plain' })])
    let all = await db.table('nodes').toArray()
    const app = all.find((n) => n.name === 'app.ts')
    expect(app?.content).toBe('const a = 1')
    expect(app?.kind).toBe('file')
    expect(app?.parentId).toBeNull()
    expect(btn(div, 'Fichier app.ts')).toBeTruthy()
    expect(div.querySelector('.toast')?.textContent).toContain('1 fichier(s) importé(s)')

    await pickFiles(React, div, [new File(['PNGDATA'], 'pic.png', { type: 'image/png' })])
    all = await db.table('nodes').toArray()
    const pic = all.find((n) => n.name === 'pic.png')
    expect(pic?.content.startsWith('data:image/png;base64,')).toBe(true)
    expect(btn(div, 'Fichier pic.png')).toBeTruthy()

    await pickFiles(React, div, [new File(['const b = 2'], 'app.ts', { type: 'text/plain' })])
    expect(btn(div, 'Fichier app (2).ts')).toBeTruthy()
    all = await db.table('nodes').toArray()
    expect(all.find((n) => n.name === 'app.ts')?.content).toBe('const a = 1')

    await pickFiles(React, div, [new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'big.bin', { type: 'application/octet-stream' })])
    all = await db.table('nodes').toArray()
    expect(all.some((n) => n.name === 'big.bin')).toBe(false)
    expect(div.querySelector('.toast')?.textContent).toContain('ignoré(s)')

    await React.act(async () => {
      const e = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(e, 'dataTransfer', { value: { files: [new File(['drop!'], 'drop.txt', { type: 'text/plain' })] } })
      window.dispatchEvent(e)
    })
    await flush(React, 150)
    all = await db.table('nodes').toArray()
    expect(all.find((n) => n.name === 'drop.txt')?.content).toBe('drop!')
    expect(btn(div, 'Fichier drop.txt')).toBeTruthy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp()
    expect(btn(again.div, 'Fichier app.ts')).toBeTruthy()
    expect(btn(again.div, 'Fichier app (2).ts')).toBeTruthy()
    expect(btn(again.div, 'Fichier pic.png')).toBeTruthy()
    expect(btn(again.div, 'Fichier drop.txt')).toBeTruthy()
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
