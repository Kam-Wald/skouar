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
  return { React, div, root }
}

describe('karneto — apparence façon Notion', () => {
  it('décrit chaque type de bloc pour le menu « / »', async () => {
    const { BLOCK_TYPES, BLOCK_DESCS } = await import('../src/apps/blocs/blockTypes')
    for (const { type } of BLOCK_TYPES) {
      expect(BLOCK_DESCS[type]).toBeTruthy()
    }
  })

  it('parse les icônes lucide et emoji', async () => {
    const { iconKind, lucideName, isValidIcon } = await import('../src/apps/blocs/pageIcon')
    expect(iconKind('lucide:book')).toBe('lucide')
    expect(iconKind('📝')).toBe('emoji')
    expect(iconKind(null)).toBeNull()
    expect(lucideName('lucide:star')).toBe('star')
    expect(lucideName('⭐')).toBeNull()
    expect(isValidIcon('<b>')).toBe(false)
    expect(isValidIcon('🚀')).toBe(true)
  })

  it('menu « / » : filtre, descriptions et choix au clavier', async () => {
    const { default: BlockMenu } = await import('../src/apps/blocs/BlockMenu')
    const React = await import('react')
    const choose = vi.fn()
    const close = vi.fn()
    const { div } = await render(React.createElement(BlockMenu, { choose, close, dismiss: vi.fn() }))
    // chaque entrée affiche titre + description
    const items = div.querySelectorAll('.kn-menu-item')
    expect(items.length).toBeGreaterThan(20)
    expect(div.querySelector('.kn-menu-item .kn-menu-txt small')?.textContent).toBeTruthy()
    // filtre "image"
    const input = div.querySelector('input') as HTMLInputElement
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'galerie')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush(React)
    const filtered = [...div.querySelectorAll('.kn-menu-item')]
    expect(filtered.some((b) => b.textContent?.includes('Galerie'))).toBe(true)
    expect(filtered.every((b) => /galerie/i.test(b.textContent ?? ''))).toBe(true)
    // Entrée valide le premier résultat filtré
    await React.act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(choose).toHaveBeenCalledWith('gallery')
    // Échap ferme
    const menu = div.querySelector('.kn-menu') as HTMLElement
    await React.act(async () => {
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(close).toHaveBeenCalled()
  })

  it('sélecteur d’icône : picto Lucide avec couleur, puis emoji', async () => {
    const { PageIconPicker } = await import('../src/apps/blocs/PageIconPicker')
    const React = await import('react')
    const apply = vi.fn()
    const close = vi.fn()
    const page = { icon: null as string | null, iconColor: null as string | null }
    const { div } = await render(React.createElement(PageIconPicker, { page, apply, close }))
    // onglet Icônes : choisir « book »
    const book = [...div.querySelectorAll('.kn-icon-cell')].find((b) => (b as HTMLButtonElement).title === 'book') as HTMLButtonElement
    expect(book).toBeTruthy()
    await React.act(async () => { book.click() })
    expect(apply).toHaveBeenCalledWith({ icon: 'lucide:book', iconColor: expect.any(String) })
    expect(close).toHaveBeenCalled()
  })

  it('sélecteur d’icône : onglet emoji et retrait', async () => {
    const { PageIconPicker } = await import('../src/apps/blocs/PageIconPicker')
    const React = await import('react')
    const apply = vi.fn()
    const { div } = await render(React.createElement(PageIconPicker, {
      page: { icon: '📝', iconColor: '#e03e3e' }, apply, close: vi.fn()
    }))
    const emojiTab = [...div.querySelectorAll('[role="tab"]')].find((b) => b.textContent === 'Emoji') as HTMLButtonElement
    await React.act(async () => { emojiTab.click() })
    await flush(React)
    const rocket = [...div.querySelectorAll('.kn-icon-emoji')].find((b) => b.textContent === '🚀') as HTMLButtonElement
    await React.act(async () => { rocket.click() })
    expect(apply).toHaveBeenCalledWith({ icon: '🚀', iconColor: '#e03e3e' })
    // bouton retirer
    const remove = [...div.querySelectorAll('button')].find((b) => b.textContent?.includes('Retirer')) as HTMLButtonElement
    await React.act(async () => { remove.click() })
    expect(apply).toHaveBeenCalledWith({ icon: null, iconColor: null })
  })

  it('PageIcon affiche un Lucide ou un emoji', async () => {
    const { PageIcon } = await import('../src/apps/blocs/PageCover')
    const React = await import('react')
    const a = await render(React.createElement(PageIcon, { page: { icon: 'lucide:star', iconColor: '#dfab01' }, size: 20 }))
    expect(a.div.querySelector('svg')).toBeTruthy()
    const b = await render(React.createElement(PageIcon, { page: { icon: '🎯', iconColor: null } }))
    expect(b.div.textContent).toContain('🎯')
  })

  it('palette rapide : lignes avec icône de page et titre', async () => {
    const { QuickPalette } = await import('../src/apps/blocs/WorkspacePanels')
    const React = await import('react')
    const pages = [
      { id: 'p1', title: 'Courses', blocks: [], updatedAt: 1, icon: '🛒', iconColor: null },
      { id: 'p2', title: 'Journal', blocks: [], updatedAt: 2, icon: 'lucide:book', iconColor: '#337ea9' }
    ] as never
    const { div } = await render(React.createElement(QuickPalette, { pages, open: vi.fn(), create: vi.fn(), close: vi.fn() }))
    const rows = [...div.querySelectorAll('.kn-pal-item')]
    expect(rows.some((r) => r.textContent?.includes('Courses') && r.querySelector('.kn-pal-ic'))).toBe(true)
    expect(rows.some((r) => r.textContent?.includes('Journal') && r.querySelector('.kn-pal-ic svg'))).toBe(true)
  })
})
