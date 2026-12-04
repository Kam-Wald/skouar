// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (typeof Blob !== 'undefined' && typeof Blob.prototype.arrayBuffer !== 'function') {
    Blob.prototype.arrayBuffer = function (this: Blob): Promise<ArrayBuffer> {
      return new Promise((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(r.result as ArrayBuffer)
        r.onerror = () => rej(r.error)
        r.readAsArrayBuffer(this)
      })
    }
  }
  ;(globalThis as unknown as { createImageBitmap: unknown }).createImageBitmap = vi.fn(async () => ({ width: 800, height: 600, close() {} }))
  const downloads: Blob[] = []
  ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn((b: Blob) => {
    downloads.push(b)
    return `blob:fake-${downloads.length}`
  })
  ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
  ;(globalThis as unknown as { __skDownloads: Blob[] }).__skDownloads = downloads
})

const downloads = (): Blob[] => (globalThis as unknown as { __skDownloads: Blob[] }).__skDownloads

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const settle = async (React: typeof import('react')): Promise<void> => {
  await flush(React, 350)
  await flush(React, 700)
}

async function renderApp() {
  const store = await import('../src/apps/skeud/store')
  await store.clearAll()
  localStorage.clear()
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const SkeudApp = (await import('../src/apps/skeud/SkeudApp')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(MemoryRouter, { initialEntries: ['/app/skeud'] }, React.createElement(SkeudApp)))
  })
  await flush(React, 350)
  const btn = (label: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const btnStarts = (prefix: string): HTMLButtonElement | undefined =>
    Array.from(div.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') ?? '').startsWith(prefix)) as HTMLButtonElement | undefined
  return { React, root, div, store, btn, btnStarts }
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const setSelect = (el: HTMLSelectElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const setFiles = (el: HTMLInputElement, files: File[]): void => {
  Object.defineProperty(el, 'files', { value: files, configurable: true })
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

const pngFile = (name: string): File => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], name, { type: 'image/png' })
const jpgFile = (name: string): File => new File([new Uint8Array([255, 216, 255, 224])], name, { type: 'image/jpeg' })

describe('Skeud — SK1 (smoke jsdom, CDC §1/§4/§6)', () => {
  beforeEach(async () => {
    const store = await import('../src/apps/skeud/store')
    await store.clearAll()
    localStorage.clear()
  })

  it('coquille : état vide guidé, sidebar bibliothèque, registry actif', async () => {
    const { React, div, root } = await renderApp()
    await settle(React)
    const html = div.innerHTML.toLowerCase()
    for (const needle of ['ta bibliothèque', 'importer des images', 'glisse', '100 % local', 'rechercher par nom', 'trier les images', 'exporter la bibliothèque (zip)']) {
      expect(html).toContain(needle)
    }
    expect(div.querySelector('.cmdbar button[aria-label="Aide"]')).toBeTruthy()
    expect(div.querySelector('aside button[aria-label="Aide-mémoire des raccourcis"]')).toBeNull()
    const { apps } = await import('../src/apps/registry')
    const sk = apps.find((a) => a.id === 'skeud')
    expect(sk).toBeTruthy()
    expect(sk?.soon).toBeFalsy()
    expect(sk?.component).toBeTruthy()
    expect(sk?.name).toBe('Skeud')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('bibliothèque : import, recherche, tri, renommage, remplacer (original conservé), dupliquer, badge « éditée », sélection multiple + suppression + Annuler, export ZIP, import ZIP (sécurité auto + invalide refusé)', async () => {
    const { React, div, store, btn, btnStarts } = await renderApp()
    await settle(React)

    setFiles(div.querySelector('input[aria-label="Fichiers images à importer"]') as HTMLInputElement, [pngFile('photo.png'), jpgFile('zebre.jpg')])
    await settle(React)
    let imgs = await store.listImages()
    expect(imgs).toHaveLength(2)
    expect(imgs[0].w).toBe(800)
    expect(imgs[0].h).toBe(600)
    expect(imgs.some((i) => i.name === 'photo.png')).toBe(true)

    // recherche
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Rechercher par nom"]') as HTMLInputElement, 'zebre')
    })
    await flush(React, 200)
    expect(div.querySelectorAll('.sk-thumb')).toHaveLength(1)
    expect(div.textContent).toContain('zebre.jpg')
    await React.act(async () => {
      setInput(div.querySelector('input[aria-label="Rechercher par nom"]') as HTMLInputElement, '')
    })
    await flush(React, 200)
    expect(div.querySelectorAll('.sk-thumb')).toHaveLength(2)

    // tri par nom
    await React.act(async () => {
      setSelect(div.querySelector('select[aria-label="Trier les images"]') as HTMLSelectElement, 'name')
    })
    await flush(React, 200)
    const names = Array.from(div.querySelectorAll('.sk-lib-name')).map((e) => e.textContent)
    expect(names).toEqual(['photo.png', 'zebre.jpg'])

    // renommage au clic
    await click(React, btn('Renommer photo.png')!)
    await flush(React, 200)
    const ren = div.querySelector('input[aria-label="Renommer photo.png"]') as HTMLInputElement
    await React.act(async () => {
      setInput(ren, 'ma-photo.png')
      ren.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await settle(React)
    imgs = await store.listImages()
    expect(imgs.some((i) => i.name === 'ma-photo.png')).toBe(true)

    // remplacer : blob change, orig intact, badge éditée
    await click(React, btnStarts('Remplacer l’image ma-photo.png')!)
    await flush(React, 150)
    setFiles(div.querySelector('input[aria-label="Nouvelle image pour remplacer"]') as HTMLInputElement, [jpgFile('nouvelle.jpg')])
    await settle(React)
    imgs = await store.listImages()
    const mp = imgs.find((i) => i.name === 'ma-photo.png')!
    // blob remplacé (4 octets jpeg) mais original conservé (8 octets png) — jsdom ne clone pas Blob.type
    expect(mp.blob.size).toBe(4)
    expect(mp.orig.size).toBe(8)
    expect(mp.type).toBe('image/jpeg')
    expect(mp.edited).toBe(true)
    expect(div.textContent).toContain('éditée')
    // bloc Récents présent
    expect(div.textContent).toContain('Récents')

    // dupliquer
    await click(React, btn('Dupliquer ma-photo.png')!)
    await settle(React)
    imgs = await store.listImages()
    expect(imgs).toHaveLength(3)
    expect(imgs.some((i) => i.name === 'ma-photo (copie).png')).toBe(true)

    // supprimer + Annuler
    await click(React, btn('Supprimer ma-photo.png')!)
    await settle(React)
    expect((await store.listImages()).length).toBe(2)
    expect(div.textContent).toContain('supprimé')
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    expect((await store.listImages()).length).toBe(3)

    // sélection multiple + suppression en lot + Annuler
    await click(React, div.querySelector('input[aria-label="Sélectionner ma-photo.png"]') as HTMLInputElement)
    await click(React, div.querySelector('input[aria-label="Sélectionner zebre.jpg"]') as HTMLInputElement)
    await flush(React, 200)
    expect(div.textContent).toContain('2 sélectionnée(s)')
    await click(React, btn('Supprimer la sélection')!)
    await settle(React)
    expect((await store.listImages()).length).toBe(1)
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    expect((await store.listImages()).length).toBe(3)

    // export ZIP
    const mark = downloads().length
    await click(React, btn('Exporter la bibliothèque (ZIP)')!)
    await settle(React)
    const zipBlob = downloads()[mark]
    expect(zipBlob).toBeTruthy()
    const { unzipFiles, entryText } = await import('../src/shared/zip')
    const entries = await unzipFiles(zipBlob)
    const man = JSON.parse(entryText(entries.find((e) => e.name === 'manifest.json')!))
    expect(man.app).toBe('skouar-skeud')
    expect(man.images).toHaveLength(3)
    expect(entries.filter((e) => e.name.startsWith('images/'))).toHaveLength(3)
    expect(entries.filter((e) => e.name.startsWith('orig/'))).toHaveLength(3)

    // import invalide refusé sans rien toucher
    setFiles(div.querySelector('input[aria-label="Fichier ZIP de bibliothèque à importer"]') as HTMLInputElement, [new File(['pas un zip'], 'x.zip', { type: 'application/zip' })])
    await settle(React)
    expect((await store.listImages()).length).toBe(3)

    // import valide : export de sécurité auto + snapshot preImport + remplacement total
    const mark2 = downloads().length
    setFiles(div.querySelector('input[aria-label="Fichier ZIP de bibliothèque à importer"]') as HTMLInputElement, [new File([zipBlob], 'biblio.zip', { type: 'application/zip' })])
    await settle(React)
    expect(downloads()[mark2]).toBeTruthy() // export de sécurité téléchargé avant
    const safetyEntries = await unzipFiles(downloads()[mark2])
    expect(JSON.parse(entryText(safetyEntries.find((e) => e.name === 'manifest.json')!)).app).toBe('skouar-skeud')
    expect((await store.listImages()).length).toBe(3)
    expect(Object.keys(localStorage).some((k) => k.startsWith('skouar:preImport:'))).toBe(true)
  })

  it('historique de versions : enregistrer, lister, restaurer avec snapshot de sécurité (règle Kod)', async () => {
    const { React, div, store, btn, btnStarts } = await renderApp()
    await settle(React)
    setFiles(div.querySelector('input[aria-label="Fichiers images à importer"]') as HTMLInputElement, [pngFile('photo.png')])
    await settle(React)
    const imgs = await store.listImages()
    const id = imgs[0].id

    // modifier l'état d'édition courant
    const st = await store.loadEdit(id)
    await store.saveEdit(id, { ...st, rot: 90 })

    await click(React, btn('Historique des versions')!)
    await flush(React, 250)
    await click(React, btn('Enregistrer une version maintenant')!)
    await settle(React)
    let vers = await store.listVersions(id)
    expect(vers).toHaveLength(1)
    expect(vers[0].state.rot).toBe(90)

    // on remet l'état à zéro puis on restaure la version
    const st0 = await store.loadEdit(id)
    await store.saveEdit(id, { ...st0, rot: 0 })
    await click(React, btnStarts('Restaurer la version')!)
    await settle(React)
    const after = await store.loadEdit(id)
    expect(after.rot).toBe(90)
    // snapshot de sécurité « avant restauration » hors quota
    const pre = await store.kv.loadKV(`preRestore:${id}`)
    expect(pre).toBeTruthy()
    expect((pre as typeof st0).rot).toBe(0)
    // Annuler restaure le snapshot
    await click(React, btn('Annuler la suppression')!)
    await settle(React)
    expect((await store.loadEdit(id)).rot).toBe(0)
  })
})
