// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest'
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

const flush = async (React: typeof import('react'), ms = 40): Promise<void> => {
  await React.act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function render(node: import('react').ReactElement) {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(node)
  })
  await flush(React)
  return { React, div }
}

describe('catalogue d’icônes élargi', () => {
  it('propose bien plus d’icônes Lucide', async () => {
    const { LUCIDE_ICONS } = await import('../src/shared/IconPicker')
    expect(Object.keys(LUCIDE_ICONS).length).toBeGreaterThan(90)
    expect(LUCIDE_ICONS.rocket).toBeTruthy()
    expect(LUCIDE_ICONS.pizza).toBeTruthy()
  })
})

describe('fichorama — pictos thématiques', () => {
  it('associe le picto à la thématique du nom de catégorie', async () => {
    const { themeIconFor, defaultCatStyle } = await import('../src/apps/fichorama/catStyle')
    expect(themeIconFor('Recettes de cuisine')).toBe('utensils')
    expect(themeIconFor('Films à voir')).toBe('film')
    expect(themeIconFor('Mes livres')).toBe('book')
    expect(themeIconFor('Jeux vidéo')).toBe('gamepad')
    expect(themeIconFor('Voyages')).toBe('plane')
    expect(themeIconFor('Sport')).toBe('dumbbell')
    expect(themeIconFor('Liste de courses')).toBe('cart')
    expect(themeIconFor('xyzzy')).toBeNull()
    // le défaut derive du NOM (thématique) et non plus seulement du hash de l'id
    expect(defaultCatStyle('Recettes').icon).toBe('utensils')
  })
})

describe('karneto — pickers', () => {
  it('onglet Emoji : pas de sélecteur de couleur', async () => {
    const { PageIconPicker } = await import('../src/apps/blocs/PageIconPicker')
    const React = await import('react')
    const { div } = await render(React.createElement(PageIconPicker, {
      page: { icon: null, iconColor: null }, apply: vi.fn(), close: vi.fn()
    }))
    expect(div.querySelector('.kn-icon-colors')).toBeTruthy() // onglet Icônes par défaut
    const emojiTab = [...div.querySelectorAll('[role="tab"]')].find((b) => b.textContent === 'Emoji') as HTMLButtonElement
    await React.act(async () => { emojiTab.click() })
    await flush(React)
    expect(div.querySelector('.kn-icon-colors')).toBeNull()
    expect(div.querySelectorAll('.kn-icon-emoji').length).toBeGreaterThan(30)
  })

  it('CoverPicker : 3 onglets dont Image, et couleurs de motif', async () => {
    const { CoverPicker } = await import('../src/apps/blocs/PageCover')
    const React = await import('react')
    const apply = vi.fn()
    const { div } = await render(React.createElement(CoverPicker, {
      page: { cover: null }, apply, fail: vi.fn(), close: vi.fn()
    }))
    const tabs = [...div.querySelectorAll('[role="tab"]')].map((b) => b.textContent)
    expect(tabs).toEqual(['Couleurs', 'Motifs', 'Image'])
    const motifsTab = [...div.querySelectorAll('[role="tab"]')].find((b) => b.textContent === 'Motifs') as HTMLButtonElement
    await React.act(async () => { motifsTab.click() })
    await flush(React)
    // les 12 couleurs de personnalisation du motif sont proposées
    expect(div.querySelectorAll('.kn-icon-swatch').length).toBe(12)
    // choisir un motif applique la couleur courante
    const firstPattern = div.querySelector('.kn-cover-cell') as HTMLButtonElement
    await React.act(async () => { firstPattern.click() })
    expect(apply).toHaveBeenCalledWith({ cover: { kind: 'pattern', value: expect.stringMatching(/^[a-z-]+\|#[0-9a-f]{6}$/i) } })
  })
})

describe('skrid — mode Document simple', () => {
  it('getMode/setMode persistés, défaut doc, événement de synchro', async () => {
    localStorage.clear()
    const { getMode, setMode } = await import('../src/apps/skrid/mode')
    expect(getMode()).toBe('doc')
    let heard: string | null = null
    window.addEventListener('skouar:skrid-mode', (e) => { heard = (e as CustomEvent).detail })
    setMode('roman')
    expect(getMode()).toBe('roman')
    expect(heard).toBe('roman')
    setMode('doc')
    expect(getMode()).toBe('doc')
    localStorage.clear()
  })
})
