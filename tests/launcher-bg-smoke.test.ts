// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'

let motionReduce = false

beforeAll(() => {
  window.matchMedia = ((q: string) => ({
    matches: q.includes('reduce') ? motionReduce : q.includes('light') ? false : false,
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false
  })) as unknown as typeof window.matchMedia
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  localStorage.clear()
  motionReduce = false
})

async function renderLauncher() {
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
  return { React, root, div }
}

async function until(React: any, fn: () => boolean, ms = 3000): Promise<void> {
  await React.act(async () => {
    const t0 = Date.now()
    while (!fn() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40))
  })
}

describe('launcher — sélecteur de fond 17 presets + vidéo lively à la demande (smoke jsdom)', () => {
  it('17 pastilles, preset actif persisté, clic lively → une seule vidéo chargée, statique → aucune vidéo', async () => {
    const { React, root, div } = await renderLauncher()
    try {
      const dots = () => Array.from(div.querySelectorAll('.bg-dot')) as HTMLButtonElement[]
      expect(div.querySelector('.launcher-bg-pop')).toBeNull()
      await React.act(async () => {
        ;(div.querySelector('.bg-open-btn') as HTMLButtonElement).click()
      })
      expect(dots().length).toBe(17)
      expect(dots().filter((d) => d.classList.contains('lively')).length).toBe(7)
      expect(dots()[0].classList.contains('on')).toBe(true)
      expect(localStorage.getItem('skouar:launcherBg')).toBe('encre')

      // fond statique par défaut (mode sombre ici) : pas de vidéo, fond appliqué
      expect(div.querySelector('.launcher-video')).toBeNull()
      expect((div.querySelector('.launcher') as HTMLElement).style.background).toContain('#171819')

      // clic sur le preset lively 1 → vidéo unique, src ciblée, persistance
      await React.act(async () => {
        dots().find((d) => d.title === 'Néons')!.click()
      })
      expect(localStorage.getItem('skouar:launcherBg')).toBe('lively-01')
      await until(React, () => !!div.querySelector('.launcher-video'))
      const vids = div.querySelectorAll('.launcher-video')
      expect(vids.length).toBe(1)
      expect((vids[0] as HTMLVideoElement).getAttribute('src')).toContain('launcher-bg/lively/lively-01.webm')
      expect((vids[0] as HTMLVideoElement).muted).toBe(true)
      expect((vids[0] as HTMLVideoElement).loop).toBe(true)

      // retour sur un statique → la vidéo disparaît
      await React.act(async () => {
        dots().find((d) => d.title === 'Aube')!.click()
      })
      await until(React, () => !div.querySelector('.launcher-video'))
      expect(localStorage.getItem('skouar:launcherBg')).toBe('aube')
      expect((div.querySelector('.launcher') as HTMLElement).style.background).toContain('linear-gradient')

      // les 13 tuiles sont toujours là
      expect(div.querySelectorAll('.app-tile').length).toBe(15)
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('ferme au clic extérieur et à Échap, garde le menu ouvert pendant le choix', async () => {
    const { React, root, div } = await renderLauncher()
    try {
      const trigger = div.querySelector<HTMLButtonElement>('.bg-open-btn')!
      const menu = () => div.querySelector('.launcher-bg-pop')
      const down = (target: EventTarget) => target.dispatchEvent(new Event(
        typeof window.PointerEvent === 'function' ? 'pointerdown' : 'mousedown', { bubbles: true }
      ))
      await React.act(async () => trigger.click())
      await React.act(async () => { down(menu()!.querySelector('button')!) })
      expect(menu()).toBeTruthy()
      await React.act(async () => { down(div.querySelector('.launcher-title')!) })
      expect(menu()).toBeNull()
      await React.act(async () => trigger.click())
      await React.act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
      expect(menu()).toBeNull()
      expect(document.activeElement).toBe(trigger)
    } finally {
      root.unmount()
      div.remove()
    }
  })

  it('prefers-reduced-motion → pas de vidéo même avec un preset lively sélectionné', async () => {
    motionReduce = true
    localStorage.setItem('skouar:launcherBg', 'lively-02')
    const { React, root, div } = await renderLauncher()
    try {
      await React.act(async () => {
        ;(div.querySelector('.bg-open-btn') as HTMLButtonElement).click()
      })
      await until(React, () => div.querySelectorAll('.bg-dot').length === 17)
      expect(div.querySelector('.launcher-video')).toBeNull()
      expect((div.querySelector('.launcher') as HTMLElement).style.background).toContain('#111827')
    } finally {
      root.unmount()
      div.remove()
    }
  })
})
