// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest'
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

const flush = async (React: typeof import('react'), ms = 90): Promise<void> => {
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

async function renderSettings() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const SettingsButton = (await import('../src/shared/Settings')).default
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await React.act(async () => {
    root.render(React.createElement(SettingsButton, { appId: 'kod', appName: 'Kod' }))
  })
  await flush(React, 60)
  return { React, root, div }
}

describe('lot 3 — Réglages : focus, Échap, piège Tab, onglets au clavier', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('ouverture : focus dans le panneau (1er onglet) ; flèches changent d’onglet ; Échap ferme et rend le focus au bouton ⚙️', async () => {
    const { React, root, div } = await renderSettings()
    const btn = (label: string): HTMLButtonElement | undefined =>
      Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
    const trigger = btn('Réglages')!
    trigger.focus()
    await click(React, trigger)
    await flush(React, 80)
    const panel = div.querySelector('.settings-modal[role="dialog"]') as HTMLElement
    expect(panel).toBeTruthy()
    expect(panel.getAttribute('aria-modal')).toBe('true')
    const tabs = Array.from(div.querySelectorAll('[role="tab"]')) as HTMLElement[]
    expect(tabs.length).toBe(3)
    expect(tabs[2].id).toBe('settings-tab-diagnostic')
    expect(tabs[0].id).toBe('settings-tab-global')
    expect(tabs[0].getAttribute('aria-controls')).toBe('settings-panel-global')
    const panelGlobal = div.querySelector('#settings-panel-global') as HTMLElement
    expect(panelGlobal.getAttribute('role')).toBe('tabpanel')
    expect(panelGlobal.getAttribute('aria-labelledby')).toBe('settings-tab-global')
    expect(document.activeElement).toBe(tabs[0])
    await key(React, tabs[0], { key: 'ArrowRight' })
    await flush(React, 40)
    expect(tabs[1].getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tabs[1])
    expect(div.querySelector('#settings-panel-app')).toBeTruthy()
    await key(React, tabs[1], { key: 'ArrowLeft' })
    await flush(React, 40)
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tabs[0])
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('.settings-modal')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('piège Tab : depuis le dernier élément, Tab boucle au premier ; Maj+Tab depuis le premier boucle au dernier', async () => {
    const { React, root, div } = await renderSettings()
    const btn = (label: string): HTMLButtonElement | undefined =>
      Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
    btn('Réglages')!.focus()
    await click(React, btn('Réglages')!)
    await flush(React, 80)
    const focusables = (): HTMLElement[] =>
      Array.from(div.querySelectorAll<HTMLElement>('.settings-wrap button, .settings-wrap input, .settings-wrap select, .settings-wrap [tabindex]:not([tabindex="-1"])')).filter(
        (el) => !el.hasAttribute('disabled') && (el.getAttribute('type') ?? '') !== 'hidden'
      )
    const list = focusables()
    const first = list[0]
    const last = list[list.length - 1]
    last.focus()
    expect(document.activeElement).toBe(last)
    await key(React, last, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    first.focus()
    await key(React, first, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    await key(React, document, { key: 'Escape' })
    await flush(React, 60)
    expect(document.activeElement).toBe(btn('Réglages'))
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('aperçu de restauration (lot 1) : focus dans la modale d’aperçu, Échap ferme l’aperçu d’abord puis le panneau', async () => {
    const { snapshotBeforeImport } = await import('../src/shared/backup')
    const { createAppDb } = await import('../src/shared/db')
    const db = createAppDb('skouar-lot3test', [{ version: 1, stores: { kv: 'id' } }])
    await db.table('kv').put({ id: 'x', value: 1 })
    await snapshotBeforeImport()
    db.close()
    const { React, root, div } = await renderSettings()
    const btn = (label: string): HTMLButtonElement | undefined =>
      Array.from(div.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
    await click(React, btn('Réglages')!)
    await flush(React, 120)
    const ap = Array.from(div.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') ?? '').startsWith('Aperçu du snapshot')) as HTMLButtonElement
    expect(ap).toBeTruthy()
    await click(React, ap)
    await flush(React, 120)
    const previews = Array.from(div.querySelectorAll('[role="dialog"]')).filter((d) => (d.getAttribute('aria-label') ?? '').startsWith('Aperçu avant restauration'))
    expect(previews.length).toBe(1)
    expect(previews[0].contains(document.activeElement)).toBe(true)
    await key(React, document.activeElement as HTMLElement, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('[aria-label^="Aperçu avant restauration"]')).toBeNull()
    expect(div.querySelector('.settings-modal[role="dialog"]')).toBeTruthy()
    await key(React, document.activeElement as HTMLElement, { key: 'Escape' })
    await flush(React, 60)
    expect(div.querySelector('.settings-modal')).toBeNull()
    expect(document.activeElement).toBe(btn('Réglages'))
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    await new Promise<void>((res) => {
      const r = indexedDB.deleteDatabase('skouar-lot3test')
      r.onsuccess = () => res()
      r.onerror = () => res()
      r.onblocked = () => res()
      setTimeout(res, 1000)
    })
  })
})

describe('lot 3 — poignée de redimensionnement de la barre latérale', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  async function renderResizer() {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { SidebarResizer, useSidebarWidth, SIDEBAR_MIN, SIDEBAR_MAX } = await import('../src/shared/useSidebarWidth')
    function Harness(): JSX.Element {
      const { sideW, setSideW } = useSidebarWidth(240)
      return React.createElement(SidebarResizer, { sideW, onChange: setSideW })
    }
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(Harness))
    })
    await flush(React, 40)
    return { React, root, div, SIDEBAR_MIN, SIDEBAR_MAX }
  }

  it('ARIA : role=separator focalisable, nom, valeur courante et limites exposées', async () => {
    const { React, root, div, SIDEBAR_MIN, SIDEBAR_MAX } = await renderResizer()
    const r = div.querySelector('.sidebar-resizer') as HTMLElement
    expect(r.getAttribute('role')).toBe('separator')
    expect(r.getAttribute('aria-orientation')).toBe('vertical')
    expect(r.getAttribute('aria-label')).toBeTruthy()
    expect(r.tabIndex).toBe(0)
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(240)
    expect(Number(r.getAttribute('aria-valuemin'))).toBe(SIDEBAR_MIN)
    expect(Number(r.getAttribute('aria-valuemax'))).toBe(SIDEBAR_MAX)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('clavier : flèches ±10, Home/End aux limites, persistance localStorage restaurée au rechargement', async () => {
    const { React, root, div, SIDEBAR_MIN, SIDEBAR_MAX } = await renderResizer()
    const r = div.querySelector('.sidebar-resizer') as HTMLElement
    r.focus()
    await key(React, r, { key: 'ArrowRight' })
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(250)
    await key(React, r, { key: 'ArrowLeft' })
    await key(React, r, { key: 'ArrowLeft' })
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(230)
    await key(React, r, { key: 'End' })
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(SIDEBAR_MAX)
    expect(localStorage.getItem('skouar:sidebarW')).toBe(String(SIDEBAR_MAX))
    await key(React, r, { key: 'ArrowRight' })
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(SIDEBAR_MAX)
    await key(React, r, { key: 'Home' })
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(SIDEBAR_MIN)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
    localStorage.setItem('skouar:sidebarW', '320')
    const again = await renderResizer()
    const r2 = again.div.querySelector('.sidebar-resizer') as HTMLElement
    expect(Number(r2.getAttribute('aria-valuenow'))).toBe(320)
    await React.act(async () => {
      again.root.unmount()
    })
    again.div.remove()
  })

  it('tactile : touchstart + touchmove redimensionne, touchend arrête', async () => {
    const { React, root, div } = await renderResizer()
    const r = div.querySelector('.sidebar-resizer') as HTMLElement
    const touchEv = (type: string, x: number): Event => {
      const ev = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(ev, 'touches', { value: [{ clientX: x }] })
      return ev
    }
    await React.act(async () => {
      r.dispatchEvent(touchEv('touchstart', 300))
    })
    await React.act(async () => {
      window.dispatchEvent(touchEv('touchmove', 350))
    })
    await flush(React, 40)
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(290)
    await React.act(async () => {
      window.dispatchEvent(touchEv('touchend', 350))
      window.dispatchEvent(touchEv('touchmove', 500))
    })
    await flush(React, 40)
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(290)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('souris : mousedown + mousemove redimensionne toujours', async () => {
    const { React, root, div } = await renderResizer()
    const r = div.querySelector('.sidebar-resizer') as HTMLElement
    await React.act(async () => {
      r.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 100 }))
    })
    await React.act(async () => {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 160 }))
    })
    await flush(React, 40)
    expect(Number(r.getAttribute('aria-valuenow'))).toBe(300)
    await React.act(async () => {
      window.dispatchEvent(new MouseEvent('mouseup', { clientX: 160 }))
    })
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
