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
  if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { arrayBuffer?: unknown }).arrayBuffer) {
    ;(Blob.prototype as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer = function (this: Blob) {
      const self = this
      return new Promise((res, rej) => {
        const fr = new FileReader()
        fr.onload = () => res(fr.result as ArrayBuffer)
        fr.onerror = () => rej(fr.error)
        fr.readAsArrayBuffer(self)
      })
    }
  }
  if (typeof Blob !== 'undefined' && !(Blob.prototype as unknown as { stream?: unknown }).stream) {
    ;(Blob.prototype as unknown as { stream: () => ReadableStream }).stream = function (this: Blob) {
      const self = this
      return new ReadableStream({
        start(controller) {
          const fr = new FileReader()
          fr.onload = () => {
            controller.enqueue(new Uint8Array(fr.result as ArrayBuffer))
            controller.close()
          }
          fr.onerror = () => controller.error(fr.error)
          fr.readAsArrayBuffer(self)
        }
      })
    }
  }
})

const flush = async (React: typeof import('react'), ms = 90) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

const APP = 'const a = 1\n'
const OTHER = 'const b = 2\n'

async function seed() {
  const store = await import('../src/apps/kod/store')
  const { makeNode } = await import('../src/apps/kod/tree')
  for (const t of ['projects', 'nodes', 'ui', 'versions', 'commits', 'branches', 'kv']) await store.db.table(t).clear()
  const p = await store.ensureDefaultProject()
  const n = makeNode(p.id, null, 'file', 'app.ts', APP)
  await store.saveNode(n)
  const n2 = makeNode(p.id, null, 'file', 'other.ts', OTHER)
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

const btnsPrefix = (div: HTMLElement, prefix: string): HTMLButtonElement[] =>
  Array.from(div.querySelectorAll('button')).filter((b) => b.getAttribute('aria-label')?.startsWith(prefix)) as HTMLButtonElement[]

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

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const pickFile = async (React: typeof import('react'), div: HTMLElement, label: string, file: File): Promise<void> => {
  const inp = div.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement
  expect(inp).toBeTruthy()
  Object.defineProperty(inp, 'files', { value: [file], configurable: true })
  await React.act(async () => {
    inp.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await flush(React, 150)
}

describe('Kod — ZIP + extraits + modèles + comparer (smoke jsdom, CDC §13/§14/§15/§11.C)', () => {
  it('import ZIP → nouveau projet dédupliqué intact, comparer 2 fichiers via clic droit, extrait $1/$0 inséré via Ctrl+K + Tab, modèle HTML5, import extraits JSON avec snapshot', async () => {
    const { store, p, n, n2 } = await seed()
    const { React, root, div } = await renderApp()
    const { zipFiles } = await import('../src/shared/zip')

    const zipBlob = await zipFiles([
      { name: 'Mon projet/src/app.ts', data: APP },
      { name: 'Mon projet/other.ts', data: OTHER }
    ])
    await pickFile(React, div, 'Choisir un projet ZIP à importer', new File([zipBlob], 'mon-projet.zip', { type: 'application/zip' }))
    const projects = await store.listProjects()
    expect(projects.map((x) => x.name).sort()).toEqual(['Mon projet', 'Mon projet (2)'])
    const p2 = projects.find((x) => x.name === 'Mon projet (2)')!
    const imported = await store.listNodes(p2.id, true)
    expect(imported.filter((x) => x.kind === 'file').map((x) => x.name).sort()).toEqual(['app.ts', 'other.ts'])
    expect((await store.listNodes(p.id)).map((x) => x.id).sort()).toEqual([n.id, n2.id].sort())
    expect(div.querySelector('.toast')?.textContent).toContain('nouveau projet')

    await React.act(async () => {
      btn(div, 'Fichier other.ts')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    })
    await flush(React, 40)
    await click(React, btn(div, 'Comparer other.ts avec app.ts')!)
    await flush(React, 60)
    expect(div.querySelector('[data-pop="koddiff"]')?.textContent).toContain('↔')
    expect(div.querySelectorAll('.kd-diff-del').length).toBe(1)
    expect(div.querySelectorAll('.kd-diff-add').length).toBe(1)
    await click(React, btn(div, 'Fermer le diff')!)
    await flush(React, 40)

    await click(React, btn(div, 'Extraits (snippets)')!)
    await flush(React, 60)
    setInput(div.querySelector('input[aria-label="Libellé de l\'extrait"]') as HTMLInputElement, 'log')
    const bodyTa = div.querySelector('textarea[aria-label="Corps de l\'extrait (tabstops $1…$0)"]') as HTMLTextAreaElement
    await React.act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(bodyTa, 'console.log($1)$0')
      bodyTa.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click(React, btn(div, "Ajouter l'extrait")!)
    await flush(React, 80)
    expect(((await store.kv.loadKV('snippets')) as unknown[]).length).toBe(1)

    await key(React, window, { key: 'k', ctrlKey: true })
    await flush(React, 40)
    setInput(div.querySelector('input[aria-label="Palette de commandes (Ctrl+K)"]') as HTMLInputElement, 'log')
    await flush(React, 40)
    await key(React, div.querySelector('input[aria-label="Palette de commandes (Ctrl+K)"]') as HTMLInputElement, { key: 'Enter' })
    await flush(React, 100)
    const ta = div.querySelector('textarea[aria-label="Éditeur — app.ts"]') as HTMLTextAreaElement
    expect(ta.value).toBe('console.log()' + APP)
    expect(ta.selectionStart).toBe(12)
    await key(React, ta, { key: 'Tab' })
    await flush(React, 40)
    expect(ta.selectionStart).toBe(13)

    await click(React, btn(div, 'Nouveau fichier — choisir une extension')!)
    await flush(React, 40)
    await click(React, btn(div, 'Nouveau fichier depuis un modèle')!)
    await flush(React, 60)
    await click(React, btn(div, 'Modèle HTML5 de base')!)
    await flush(React, 120)
    const nodes = await store.db.table('nodes').toArray()
    const html = nodes.find((x) => x.name === 'modele.html')
    expect(html).toBeTruthy()
    expect(html?.content).toContain('<title>modele</title>')
    expect(html?.content).not.toContain('{{titre}}')
    expect(div.querySelector('textarea[aria-label="Éditeur — modele.html"]')).toBeTruthy()

    await click(React, btn(div, 'Extraits (snippets)')!)
    await flush(React, 60)
    const snipJson = JSON.stringify({ version: 1, snippets: [{ lang: '*', label: 'hello', body: 'salut $0' }, { lang: 'typescript', label: 'log', body: 'autre' }] })
    await pickFile(React, div, "Choisir un fichier d'extraits JSON à importer", new File([snipJson], 'extraits.json', { type: 'application/json' }))
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
    const snips = (await store.kv.loadKV('snippets')) as { label: string }[]
    expect(snips.length).toBe(2)
    expect(snips.some((s) => s.label === 'hello')).toBe(true)
    expect(snips.find((s) => s.label === 'log')?.body).toBe('console.log($1)$0')
    expect(div.querySelector('.toast')?.textContent).toContain('1 ajouté(s), 1 ignoré(s)')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
