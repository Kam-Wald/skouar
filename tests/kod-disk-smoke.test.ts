// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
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

afterAll(() => {
  delete (window as unknown as Record<string, unknown>).showDirectoryPicker
  delete (window as unknown as Record<string, unknown>).showOpenFilePicker
  delete (window as unknown as Record<string, unknown>).showSaveFilePicker
})

const flush = async (React: typeof import('react'), ms = 90) =>
  React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })

type FakeFile = {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>
  _set(text: string, mtime: number): void
}

function mkFile(name: string, text: string, mtime: number, log: string[]): FakeFile {
  let cur = { text, mtime }
  return {
    kind: 'file',
    name,
    getFile: async () => new File([cur.text], name, { lastModified: cur.mtime }),
    createWritable: async () => ({
      write: async (d: string) => {
        log.push(d)
      },
      close: async () => {}
    }),
    _set: (t, m) => {
      cur = { text: t, mtime: m }
    }
  }
}

type FakeDir = { kind: 'directory'; name: string; values(): AsyncGenerator<FakeFile | FakeDir> }

function mkDir(name: string, children: (FakeFile | FakeDir)[]): FakeDir {
  return {
    kind: 'directory',
    name,
    values: async function* () {
      for (const c of children) yield c
    }
  }
}

async function seed() {
  const store = await import('../src/apps/kod/store')
  for (const t of ['projects', 'nodes', 'ui', 'versions', 'commits', 'branches', 'kv']) await store.db.table(t).clear()
  const p = await store.ensureDefaultProject()
  await store.saveUi({ ...store.DEFAULT_UI(), projectId: p.id, openTabs: [], activeTab: null })
  return { store, p }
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

const poll = async (React: typeof import('react')): Promise<void> => {
  await React.act(async () => {
    window.dispatchEvent(new Event('kod:poll'))
  })
  await flush(React, 160)
}

const typeIn = async (React: typeof import('react'), ta: HTMLTextAreaElement, value: string): Promise<void> => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, value)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('Kod — disque réel File System Access (smoke jsdom, CDC §5)', () => {
  it('ouvrir dossier → arbre (node_modules/.git ignorés) → ouvrir fichier → Ctrl+S écrit sur le disque → poll : buffer propre rechargé direct, buffer sale → conflit (garder/prendre/comparer) → enregistrer sous…', async () => {
    await seed()
    const writeLog: string[] = []
    const saveLog: string[] = []
    const fileA = mkFile('a.ts', 'const a = 1\n', 1000, writeLog)
    const fileB = mkFile('b.md', '# B\n', 1000, writeLog)
    const rootDir = mkDir('demo', [
      fileA,
      mkDir('node_modules', [mkFile('dep.ts', 'x', 1, writeLog)]),
      mkDir('.git', []),
      mkDir('sub', [fileB]),
      mkFile('data.bin', 'bin', 1000, writeLog)
    ])
    ;(window as unknown as Record<string, unknown>).showDirectoryPicker = async () => rootDir
    const loose = mkFile('loose.txt', 'fichier lâche\n', 1000, writeLog)
    ;(window as unknown as Record<string, unknown>).showOpenFilePicker = async () => [loose]
    const saveHandle = mkFile('copie.ts', '', 0, saveLog)
    ;(window as unknown as Record<string, unknown>).showSaveFilePicker = async () => saveHandle

    const { React, root, div } = await renderApp()

    await click(React, btn(div, 'Ouvrir un dossier du disque')!)
    await flush(React, 200)
    expect(div.textContent).toContain('demo (disque)')
    expect(btn(div, 'Fichier disque a.ts')).toBeTruthy()
    expect(btn(div, 'Dossier disque sub')).toBeTruthy()
    expect(btn(div, 'Fichier disque node_modules/dep.ts')).toBeFalsy()
    expect(btn(div, 'Fichier disque data.bin')).toBeFalsy()

    await click(React, btn(div, 'Fichier disque a.ts')!)
    await flush(React, 160)
    const ta = div.querySelector('textarea[aria-label="Éditeur — a.ts"]') as HTMLTextAreaElement
    expect(ta).toBeTruthy()
    expect(ta.value).toBe('const a = 1\n')
    expect(btn(div, 'Enregistrer sous…')).toBeTruthy()

    await typeIn(React, ta, 'const a = 2\n')
    await flush(React, 40)
    expect(div.querySelector('.kd-tab-dot')).toBeTruthy()
    await key(React, ta, { key: 's', ctrlKey: true })
    await flush(React, 160)
    expect(writeLog).toEqual(['const a = 2\n'])
    expect(div.querySelector('.kd-tab-dot')).toBeFalsy()

    fileA._set('const a = 3 // disque\n', 2000)
    await poll(React)
    expect(ta.value).toBe('const a = 3 // disque\n')
    expect(div.querySelector('[data-pop="kodconflict"]')).toBeFalsy()

    await typeIn(React, ta, 'édition locale\n')
    await flush(React, 40)
    fileA._set('version disque v2\n', 3000)
    await poll(React)
    expect(div.querySelector('[data-pop="kodconflict"]')).toBeTruthy()
    await click(React, btn(div, 'Comparer avec le disque')!)
    await flush(React, 120)
    expect(div.querySelector('[data-pop="koddiff"]')).toBeTruthy()
    expect(div.querySelector('[data-pop="kodconflict"]')).toBeFalsy()
    expect(ta.value).toBe('édition locale\n')
    await click(React, btn(div, 'Fermer le diff')!)
    await flush(React, 60)

    await typeIn(React, ta, 'édition locale 2\n')
    await flush(React, 40)
    fileA._set('version disque v3\n', 4000)
    await poll(React)
    expect(div.querySelector('[data-pop="kodconflict"]')).toBeTruthy()
    await click(React, btn(div, 'Prendre le disque')!)
    await flush(React, 120)
    expect(ta.value).toBe('version disque v3\n')
    expect(div.querySelector('.kd-tab-dot')).toBeFalsy()

    await typeIn(React, ta, 'garder le mien\n')
    await flush(React, 40)
    fileA._set('version disque v4\n', 5000)
    await poll(React)
    await click(React, btn(div, 'Garder le mien')!)
    await flush(React, 120)
    expect(ta.value).toBe('garder le mien\n')
    expect(div.querySelector('[data-pop="kodconflict"]')).toBeFalsy()

    await click(React, btn(div, 'Enregistrer sous…')!)
    await flush(React, 160)
    expect(saveLog).toEqual(['garder le mien\n'])

    await click(React, btn(div, 'Actualiser le dossier depuis le disque')!)
    await flush(React, 160)
    expect(div.textContent).toContain('demo (disque)')
    expect(btn(div, 'Fichier disque a.ts')).toBeTruthy()

    await click(React, btn(div, 'Ouvrir un fichier du disque')!)
    await flush(React, 200)
    const ta2 = div.querySelector('textarea[aria-label="Éditeur — loose.txt"]') as HTMLTextAreaElement
    expect(ta2).toBeTruthy()
    expect(ta2.value).toBe('fichier lâche\n')

    delete (window as unknown as Record<string, unknown>).showDirectoryPicker
    await click(React, btn(div, 'Ouvrir un dossier du disque')!)
    await flush(React, 120)
    expect(div.querySelector('.toast')?.textContent).toContain('non supporté')

    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
