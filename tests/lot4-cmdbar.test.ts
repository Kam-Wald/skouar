// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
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
})

const flush = async (React: typeof import('react'), ms = 80): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

const click = async (React: typeof import('react'), el: HTMLElement): Promise<void> => {
  await React.act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

const key = async (React: typeof import('react'), target: HTMLElement | Window | Document, init: KeyboardEventInit): Promise<void> => {
  await React.act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  })
}

const setInput = (el: HTMLInputElement, v: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

async function renderShell(commands?: import('../src/shared/cmdbar').AppCommands) {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { MemoryRouter } = await import('react-router-dom')
  const AppShell = (await import('../src/shared/AppShell')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          AppShell,
          { appId: 'unvez', appName: 'Unvez', logo: 'u.svg', commands, sidebar: React.createElement('p', null, 'panneau-app') },
          React.createElement('div', null, 'contenu')
        )
      )
    )
  })
  await flush(React, 60)
  return { React, root, div }
}

const cmdBtn = (div: HTMLElement, label: string): HTMLElement | null => div.querySelector(`.cmdbar [aria-label="${label}"]`)

const COMMANDS: import('../src/shared/cmdbar').AppCommands = {
  search: [
    { id: 'page', label: 'Dans cette page « X »', placeholder: 'Rechercher dans la page…', run: vi.fn() },
    { id: 'book', label: 'Dans tout le livre « L »', placeholder: 'Rechercher dans le livre…', run: vi.fn() }
  ],
  exports: [{ id: 'pdf', label: 'Exporter la page « X » en PDF', hint: 'X.pdf', run: vi.fn() }],
  backups: [{ id: 'zip', label: 'Sauvegarder mes données (ZIP)', hint: 'unvez.zip', run: vi.fn() }],
  help: [{ title: 'Document', items: [{ keys: 'Ctrl+F', label: 'rechercher' }] }]
}

describe('lot 4 — barre commune (coque AppShell)', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('critère 1 : 5 commandes identiques, mêmes positions/ordre ; accueil = lien / ; thème en haut à droite ; sidebar propre à l’app conservée', async () => {
    const { React, root, div } = await renderShell(COMMANDS)
    const btns = Array.from(div.querySelectorAll('.cmdbar .cmd-btn'))
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Accueil Skouar', 'Rechercher', 'Exporter', 'Aide', 'Réglages'])
    const home = cmdBtn(div, 'Accueil Skouar') as HTMLAnchorElement
    expect(home.tagName).toBe('A')
    expect(home.getAttribute('href')).toBe('/')
    // Jour/Nuit en haut à droite, plus dans le pied de sidebar
    const topright = div.querySelector('.blocs-topright') as HTMLElement
    expect(topright).toBeTruthy()
    expect(topright.querySelector('button[title*="Thème"]')).toBeTruthy()
    const foot = div.querySelector('.blocs-sidebar-foot') as HTMLElement
    expect(foot.querySelector('[aria-label="Réglages"]')).toBeNull()
    // le panneau contextuel propre à l'app reste dans la sidebar
    expect(div.querySelector('.blocs-sidebar')?.textContent).toContain('panneau-app')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('recherche : panneau à scopes, run appelé à la frappe et au changement de scope, Ctrl+F ouvre, Échap rend le focus au bouton 🔍', async () => {
    const { React, root, div } = await renderShell(COMMANDS)
    const searchBtn = cmdBtn(div, 'Rechercher') as HTMLButtonElement
    searchBtn.focus()
    await click(React, searchBtn)
    await flush(React)
    let panel = div.querySelector('.cmdpanel') as HTMLElement
    expect(panel).toBeTruthy()
    expect(panel.getAttribute('role')).toBe('dialog')
    const radios = Array.from(panel.querySelectorAll('input[type="radio"]')) as HTMLInputElement[]
    expect(radios.length).toBe(2)
    expect(panel.textContent).toContain('Dans cette page « X »')
    expect(panel.textContent).toContain('Dans tout le livre « L »')
    expect(radios[0].checked).toBe(true)
    // focus dans le panneau à l'ouverture
    expect(panel.contains(document.activeElement)).toBe(true)
    // run appelé à l'ouverture (q vide)
    expect((COMMANDS.search![0].run as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(1)
    // frappe dans le champ du panneau
    const input = panel.querySelector('.cmd-input') as HTMLInputElement
    await React.act(async () => {
      setInput(input, 'abc')
    })
    await flush(React, 40)
    expect((COMMANDS.search![0].run as ReturnType<typeof vi.fn>).mock.calls.some((c) => c[0] === 'abc')).toBe(true)
    // changement de scope via la loupe
    await click(React, radios[1])
    await flush(React, 40)
    expect((COMMANDS.search![1].run as ReturnType<typeof vi.fn>).mock.calls.some((c) => c[0] === 'abc')).toBe(true)
    // Échap ferme et rend le focus à la commande
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('.cmdpanel')).toBeNull()
    expect(document.activeElement).toBe(searchBtn)
    // Ctrl+F rouvre la recherche dans la vue courante
    ;(COMMANDS.search![0].run as ReturnType<typeof vi.fn>).mockClear()
    await key(React, window, { key: 'f', ctrlKey: true })
    await flush(React)
    expect(div.querySelector('.cmdpanel')).toBeTruthy()
    expect((COMMANDS.search![0].run as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(1)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('export : contenu courant vs sauvegarde de l’app vs suite (réglages) ; item cliquable ferme le panneau et rend le focus ; états vides réels', async () => {
    const { React, root, div } = await renderShell(COMMANDS)
    const exportBtn = cmdBtn(div, 'Exporter') as HTMLButtonElement
    await click(React, exportBtn)
    await flush(React)
    let panel = div.querySelector('.cmdpanel') as HTMLElement
    expect(panel.textContent).toContain('Exporter le contenu courant')
    expect(panel.textContent).toContain('Exporter la page « X » en PDF')
    expect(panel.textContent).toContain('X.pdf')
    expect(panel.textContent).toContain('Sauvegarde de l’appli (restaurable)')
    expect(panel.textContent).toContain('Sauvegarder mes données (ZIP)')
    expect(panel.textContent).toContain('Sauvegarde de toute la suite (ZIP)')
    const item = Array.from(panel.querySelectorAll('.cmd-item')).find((b) => b.textContent?.includes('Exporter la page')) as HTMLButtonElement
    await click(React, item)
    await flush(React, 40)
    expect((COMMANDS.exports![0].run as ReturnType<typeof vi.fn>)).toHaveBeenCalled()
    expect(div.querySelector('.cmdpanel')).toBeNull()
    expect(document.activeElement).toBe(exportBtn)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()

    // sans commandes d'export : le panneau reste utilisable et dit la vérité
    const r2 = await renderShell({ search: [], exports: [], backups: [], help: [] })
    await click(r2.React, cmdBtn(r2.div, 'Exporter') as HTMLElement)
    await flush(r2.React)
    const p2 = r2.div.querySelector('.cmdpanel') as HTMLElement
    expect(p2.textContent).toContain('Aucun contenu à exporter dans cette vue')
    expect(p2.textContent).toContain('Pas de sauvegarde propre à cette appli')
    expect(p2.textContent).toContain('Réglages')
    // recherche vide aussi
    await key(r2.React, document, { key: 'Escape' })
    await flush(r2.React, 60)
    await click(r2.React, cmdBtn(r2.div, 'Rechercher') as HTMLElement)
    await flush(r2.React)
    expect((r2.div.querySelector('.cmdpanel') as HTMLElement).textContent).toContain('Aucune recherche')
    await r2.React.act(async () => {
      r2.root.unmount()
    })
    r2.div.remove()
  })

  it('aide : sections de l’app + section commune ; réglages : dialog commun avec onglets, Échap rend le focus à ⚙️', async () => {
    const { React, root, div } = await renderShell(COMMANDS)
    await click(React, cmdBtn(div, 'Aide') as HTMLElement)
    await flush(React)
    const help = div.querySelector('.cmdpanel') as HTMLElement
    expect(help.textContent).toContain('Aide — Unvez')
    expect(help.textContent).toContain('Document')
    expect(help.textContent).toContain('Ctrl+F')
    expect(help.textContent).toContain('Commun à toute la suite')
    const helpBtn = cmdBtn(div, 'Aide') as HTMLButtonElement
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(document.activeElement).toBe(helpBtn)

    const settingsBtn = cmdBtn(div, 'Réglages') as HTMLButtonElement
    settingsBtn.focus()
    await click(React, settingsBtn)
    await flush(React)
    const modal = div.querySelector('.settings-modal[role="dialog"]') as HTMLElement
    expect(modal).toBeTruthy()
    // sections « Cette application » + « Skouar » (onglet Général)
    const tabs = Array.from(div.querySelectorAll('[role="tab"]')) as HTMLElement[]
    expect(tabs.length).toBe(3)
    expect(tabs[2].id).toBe('settings-tab-diagnostic')
    expect(tabs[0].textContent).toContain('Général')
    expect(tabs[1].textContent).toContain('Unvez')
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('.settings-modal')).toBeNull()
    expect(document.activeElement).toBe(settingsBtn)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('critère 5 : les 5 commandes sont focalisables et activables au clavier (boutons natifs)', async () => {
    const { React, root, div } = await renderShell(COMMANDS)
    for (const label of ['Accueil Skouar', 'Rechercher', 'Exporter', 'Aide', 'Réglages']) {
      const b = cmdBtn(div, label) as HTMLElement
      b.focus()
      expect(document.activeElement).toBe(b)
      expect(b.tagName === 'BUTTON' || b.tagName === 'A').toBe(true)
      if (label !== 'Accueil Skouar') {
        await click(React, b)
        await flush(React, 60)
        const open = div.querySelector('.cmdpanel, .settings-modal')
        expect(open).toBeTruthy()
        await key(React, document, { key: 'Escape' })
        await flush(React, 60)
        expect(div.querySelector('.cmdpanel, .settings-modal')).toBeNull()
        expect(document.activeElement).toBe(b)
      }
    }
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
