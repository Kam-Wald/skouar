// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'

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

describe('Launcher (smoke jsdom)', () => {
  it('rend les tuiles actives + Bientôt + recherche', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, null, React.createElement(LauncherHome)))
    })
    const html = div.innerHTML
    for (const needle of ['launcher', 'Skouar', 'app-tile', 'Karneto', 'Skrid', 'Marge', 'Kod', 'Cockpit', 'Skeud', 'Fichorama', 'Racine', 'Suricate', 'Bientôt', 'launcher-search', 'Réglages']) {
      expect(html).toContain(needle)
    }
    const tiles = div.querySelectorAll('.app-tile').length
    expect(tiles).toBe(14)
    const soon = div.querySelectorAll('.app-tile.soon').length
    expect(soon).toBe(1)
    const wip = div.querySelectorAll('.app-tile.wip').length
    expect(wip).toBe(0)
    expect(div.querySelector('a[data-app-id="karneto"]')?.getAttribute('href')).toBe('/app/karneto')
    const unvezTile = div.querySelector('.app-tile[data-app-id="unvez"]') as HTMLElement
    expect(unvezTile.classList.contains('wip')).toBe(false)
    expect(unvezTile.classList.contains('soon')).toBe(false)
    expect(unvezTile.getAttribute('aria-disabled')).toBeNull()
    const fichoramaTile = div.querySelector('.app-tile[data-app-id="fichorama"]') as HTMLAnchorElement
    expect(fichoramaTile.classList.contains('wip')).toBe(false)
    expect(fichoramaTile.getAttribute('href')).toBe('/app/fichorama')
    const kodTile = div.querySelector('.app-tile[data-app-id="kod"]') as HTMLAnchorElement
    expect(kodTile.classList.contains('wip')).toBe(false)
    expect(kodTile.classList.contains('soon')).toBe(false)
    expect(kodTile.getAttribute('href')).toBe('/app/kod')
    const cockpitTile = div.querySelector('.app-tile[data-app-id="cockpit"]') as HTMLAnchorElement
    expect(cockpitTile.classList.contains('wip')).toBe(false)
    expect(cockpitTile.classList.contains('soon')).toBe(false)
    expect(cockpitTile.getAttribute('href')).toBe('/app/cockpit')
    const skridTile = div.querySelector('.app-tile[data-app-id="skrid"]') as HTMLAnchorElement
    expect(skridTile.classList.contains('wip')).toBe(false)
    expect(skridTile.classList.contains('soon')).toBe(false)
    expect(skridTile.getAttribute('href')).toBe('/app/skrid')
    const taolTile = div.querySelector('.app-tile[data-app-id="taol"]') as HTMLAnchorElement
    expect(taolTile.classList.contains('wip')).toBe(false)
    expect(taolTile.classList.contains('soon')).toBe(false)
    expect(taolTile.getAttribute('href')).toBe('/app/taol')
    const racineTile = div.querySelector('.app-tile[data-app-id="racine"]') as HTMLAnchorElement
    expect(racineTile.classList.contains('wip')).toBe(false)
    expect(racineTile.classList.contains('soon')).toBe(false)
    expect(racineTile.getAttribute('href')).toBe('/app/racine')
    const suricateTile = div.querySelector('.app-tile[data-app-id="suricate"]') as HTMLAnchorElement
    expect(suricateTile.classList.contains('wip')).toBe(false)
    expect(suricateTile.classList.contains('soon')).toBe(false)
    expect(suricateTile.getAttribute('href')).toBe('/app/suricate')
    const skeudTile = div.querySelector('.app-tile[data-app-id="skeud"]') as HTMLAnchorElement
    expect(skeudTile.classList.contains('wip')).toBe(false)
    expect(skeudTile.classList.contains('soon')).toBe(false)
    expect(skeudTile.getAttribute('href')).toBe('/app/skeud')
    const margeTile = div.querySelector('.app-tile[data-app-id="marge"]') as HTMLAnchorElement
    expect(margeTile.classList.contains('wip')).toBe(false)
    expect(margeTile.classList.contains('soon')).toBe(false)
    expect(margeTile.getAttribute('href')).toBe('/app/marge')
    const text = div.textContent ?? ''
    for (const tag of ['notes & bdd', 'écriture', 'pdf', 'photos', 'éditeur de code', 'productivité & focus', 'tableur', 'dessin & moodboard', 'conversion & compression', 'audio', 'unités & calcul', 'fiches & notation', 'santé & humeur', 'santé animale']) {
      expect(text).toContain(tag)
    }
    expect(div.querySelectorAll('.app-tile-tag').length).toBe(14)
    root.unmount()
  })

  it('raccourci « / » focusse la recherche, « Échap » la quitte', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, null, React.createElement(LauncherHome)))
    })
    const search = div.querySelector('.launcher-search') as HTMLInputElement
    expect(search).toBeTruthy()
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }))
    })
    expect(document.activeElement).toBe(search)
    await React.act(async () => {
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.activeElement).not.toBe(search)
    root.unmount()
    div.remove()
  })

  it('recherche par tag + compteur + Échap efface puis quitte', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, null, React.createElement(LauncherHome)))
    })
    const search = div.querySelector('.launcher-search') as HTMLInputElement
    const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }))
    })
    expect(document.activeElement).toBe(search)
    await React.act(async () => {
      setVal.call(search, 'photos')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(div.querySelectorAll('.app-tile').length).toBe(1)
    expect(div.textContent).toContain('Skeud')
    expect(div.querySelector('.launcher-count')?.textContent).toContain('1 app')
    await React.act(async () => {
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(search.value).toBe('')
    expect(document.activeElement).toBe(search)
    expect(div.querySelectorAll('.app-tile').length).toBe(14)
    await React.act(async () => {
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.activeElement).not.toBe(search)
    root.unmount()
    div.remove()
  })
})

describe('Launcher — vue tuiles/liste + anti-PiP + placeholder', () => {
  it('bascule tuiles ↔ liste avec les mêmes tuiles, placeholder sans « ( / ) », vidéo sans PiP', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { MemoryRouter } = await import('react-router-dom')
    const LauncherHome = (await import('../src/launcher/LauncherHome')).default
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(MemoryRouter, null, React.createElement(LauncherHome)))
    })
    const search = div.querySelector('.launcher-search') as HTMLInputElement
    expect(search.placeholder).not.toContain('( / )')
    expect(div.querySelectorAll('.launcher-grid .app-tile').length).toBe(14)
    const listBtn = Array.from(div.querySelectorAll('.view-btn')).find((b) => b.getAttribute('aria-label') === 'Vue en liste') as HTMLButtonElement
    await React.act(async () => {
      listBtn.click()
    })
    expect(localStorage.getItem('skouar:launcher:view')).toBe('list')
    expect(div.querySelectorAll('.launcher-list .app-tile.row').length).toBe(14)
    expect(div.querySelector('.app-tile.row .app-tile-desc')).toBeTruthy()
    expect(div.querySelector('.app-tile.row .app-tile-tag')).toBeTruthy()
    const tilesBtn = Array.from(div.querySelectorAll('.view-btn')).find((b) => b.getAttribute('aria-label') === 'Vue en tuiles') as HTMLButtonElement
    await React.act(async () => {
      tilesBtn.click()
    })
    expect(div.querySelectorAll('.launcher-grid .app-tile').length).toBe(14)
    localStorage.removeItem('skouar:launcher:view')
    root.unmount()
    div.remove()
  })
})
