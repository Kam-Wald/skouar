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

const flush = async (React: typeof import('react'), ms = 60) =>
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
  await flush(React, 80)
  return { React, root, div }
}

const btn = (div: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined

const input = (div: HTMLElement, label: string): HTMLInputElement =>
  div.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement

const setInput = (el: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    ;(el as HTMLButtonElement).click()
  })
}

const sel = (div: HTMLElement): HTMLSelectElement => div.querySelector('select[aria-label="Projet actif"]') as HTMLSelectElement

describe('Kod — projets + arbre + corbeille (smoke jsdom, vrais clics, CDC §4.A/4.B/4.E)', () => {
  it('parcours complet : créer projet, arbre inline, renommage, DnD, corbeille réversible, purge 2 clics, suppression projet, persistance', async () => {
    const { React, root, div } = await renderApp()
    const { db } = await import('../src/apps/kod/store')

    expect(sel(div).options.length).toBe(1)
    expect(sel(div).options[0].textContent).toBe('Mon projet')
    expect(div.querySelector('.kd-view h2')?.textContent).toContain('Mon projet')
    expect(div.textContent).toContain('Aucun fichier.')

    setInput(input(div, 'Nom du nouveau projet'), 'Site')
    await click(React, btn(div, 'Créer le projet')!)
    await flush(React, 80)
    expect(sel(div).options.length).toBe(2)
    expect(sel(div).options[1].textContent).toBe('Site')
    expect(div.querySelector('.kd-view h2')?.textContent).toContain('Site')
    const siteId = sel(div).value

    await click(React, btn(div, 'Nouveau dossier')!)
    setInput(input(div, 'Nom du nouvel élément'), 'src')
    await click(React, btn(div, 'Créer')!)
    await flush(React, 80)
    expect(btn(div, 'Dossier src')).toBeTruthy()

    await click(React, btn(div, 'Dossier src')!)
    await flush(React, 40)
    await click(React, btn(div, 'Nouveau fichier dans src')!)
    setInput(input(div, 'Nom du nouvel élément'), 'app.ts')
    await click(React, btn(div, 'Créer')!)
    await flush(React, 80)
    expect(btn(div, 'Fichier app.ts')).toBeTruthy()

    await click(React, btn(div, 'Nouveau fichier')!)
    setInput(input(div, 'Nom du nouvel élément'), 'main.ts')
    await click(React, btn(div, 'Créer')!)
    await flush(React, 80)
    expect(btn(div, 'Fichier main.ts')).toBeTruthy()

    await click(React, btn(div, 'Nouveau fichier dans src')!)
    setInput(input(div, 'Nom du nouvel élément'), 'APP.ts')
    await click(React, btn(div, 'Créer')!)
    await flush(React, 40)
    expect(div.querySelector('.kd-err')?.textContent).toContain('existe déjà')
    await click(React, btn(div, 'Annuler la création')!)
    await flush(React, 40)

    await click(React, btn(div, 'Renommer app.ts')!)
    setInput(input(div, 'Nouveau nom'), 'appli.ts')
    await click(React, btn(div, 'Valider le renommage')!)
    await flush(React, 80)
    expect(btn(div, 'Fichier appli.ts')).toBeTruthy()
    expect(btn(div, 'Fichier app.ts')).toBeFalsy()

    const rowOf = (label: string): HTMLElement => btn(div, label)!.closest('.kd-tree-row') as HTMLElement
    await React.act(async () => {
      rowOf('Fichier main.ts').dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
    })
    await React.act(async () => {
      rowOf('Dossier src').dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    })
    await flush(React, 80)
    const all = await db.table('nodes').toArray()
    const main = all.find((n) => n.name === 'main.ts')
    const src = all.find((n) => n.name === 'src')
    expect(main?.parentId).toBe(src?.id)

    await click(React, btn(div, 'Supprimer main.ts')!)
    await flush(React, 80)
    expect(btn(div, 'Fichier main.ts')).toBeFalsy()

    await click(React, btn(div, 'Corbeille')!)
    await flush(React, 40)
    const restoreBtn = Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.startsWith('Restaurer /src/')) as HTMLButtonElement
    expect(restoreBtn).toBeTruthy()
    expect(div.textContent).toContain('/src/main.ts')
    await click(React, restoreBtn)
    await flush(React, 80)
    await click(React, btn(div, 'Corbeille')!)
    await flush(React, 40)
    expect(btn(div, 'Fichier main.ts')).toBeTruthy()

    await click(React, btn(div, 'Supprimer main.ts')!)
    await flush(React, 80)
    await click(React, btn(div, 'Corbeille')!)
    await flush(React, 40)
    await click(React, btn(div, 'Vider la corbeille')!)
    await flush(React, 40)
    await click(React, btn(div, 'Vider la corbeille')!)
    await flush(React, 80)
    expect(div.textContent).toContain('Corbeille vide.')
    expect((await db.table('nodes').toArray()).some((n) => n.name === 'main.ts')).toBe(false)
    await click(React, btn(div, 'Corbeille')!)
    await flush(React, 40)

    await click(React, btn(div, `Supprimer le projet Site`)!)
    await flush(React, 40)
    await click(React, btn(div, `Supprimer le projet Site`)!)
    await flush(React, 80)
    expect(sel(div).options.length).toBe(1)
    expect(sel(div).options[0].textContent).toBe('Mon projet')
    expect((await db.table('projects').toArray()).some((p) => p.id === siteId)).toBe(false)

    await click(React, btn(div, 'Nouveau fichier')!)
    setInput(input(div, 'Nom du nouvel élément'), 'perso.txt')
    await click(React, btn(div, 'Créer')!)
    await flush(React, 80)
    expect(btn(div, 'Fichier perso.txt')).toBeTruthy()

    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    const again = await renderApp()
    expect(sel(again.div).options.length).toBe(1)
    expect(btn(again.div, 'Fichier perso.txt')).toBeTruthy()
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })
})
