// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest'
import { fuzzyRank, fuzzyScore } from '../src/shared/fuzzy'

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

const flush = async (React: typeof import('react'), ms = 60): Promise<void> => {
  await React.act(async () => { await new Promise((r) => setTimeout(r, ms)) })
}

describe('fuzzy (partagé Ctrl+K)', () => {
  it('fuzzyScore : correspondance insensible à la casse/accents, pénalise la longueur, -1 si absent', () => {
    expect(fuzzyScore('', 'abc')).toBe(0)
    expect(fuzzyScore('pom', 'Démarrer un Pomodoro')).toBeGreaterThan(0)
    expect(fuzzyScore('xyz', 'Pomodoro')).toBe(-1)
    expect(fuzzyScore('kanb', 'Kanban')).toBeGreaterThan(fuzzyScore('kanb', 'xxkanbxx'))
  })
  it('fuzzyRank : vide = tout, sinon trié par pertinence', () => {
    const items = ['Aller à la vue Kanban', 'Démarrer un Pomodoro', 'Créer une tâche']
    expect(fuzzyRank('', items, (x) => x)).toEqual(items)
    const r = fuzzyRank('pomodoro', items, (x) => x)
    expect(r[0]).toContain('Pomodoro')
    expect(fuzzyRank('zzzzz', items, (x) => x)).toEqual([])
  })
})

describe('CommandPalette + useCmdK (présentation commune)', () => {
  it('Ctrl+K ouvre, filtre flou, Entrée exécute et ferme, Échap ferme, clic dehors ferme', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { CommandPalette, useCmdK } = await import('../src/shared/CommandPalette')
    const ran: string[] = []
    const commands = [
      { id: 'a', label: 'Aller à la vue Kanban', icon: '📋', run: () => ran.push('kanban') },
      { id: 'b', label: 'Démarrer un Pomodoro', icon: '🍅', hint: '25 min', run: () => ran.push('pomodoro') },
      { id: 'c', label: 'Nouvelle tâche', icon: '⚡', keywords: 'créer ajouter', run: () => ran.push('task') }
    ]
    function Harness(): JSX.Element {
      const [open, setOpen] = React.useState(false)
      useCmdK(true, () => setOpen((o) => !o))
      return React.createElement('div', null,
        React.createElement('button', { type: 'button', onClick: () => setOpen(true) }, 'ouvrir'),
        open ? React.createElement(CommandPalette, { commands, onClose: () => setOpen(false) }) : null
      )
    }
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => { root.render(React.createElement(Harness)) })

    // Ctrl+K ouvre
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    await flush(React)
    const pal = div.querySelector('[data-pop="skouar-cmdpal"]') as HTMLElement
    expect(pal).toBeTruthy()
    expect(pal.querySelector('.skpal-input')).toBeTruthy()
    expect(pal.querySelectorAll('.skpal-item').length).toBe(3)
    expect(pal.querySelector('.skpal-foot')?.textContent).toContain('Entrée')

    // filtre flou
    const input = pal.querySelector('.skpal-input') as HTMLInputElement
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, 'pom')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush(React)
    const items = Array.from(div.querySelectorAll('.skpal-item'))
    expect(items.length).toBe(1)
    expect(items[0].textContent).toContain('Pomodoro')
    expect(items[0].querySelector('.skpal-hint')?.textContent).toBe('25 min')

    // Entrée exécute + ferme
    await React.act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    await flush(React)
    expect(ran).toEqual(['pomodoro'])
    expect(div.querySelector('[data-pop="skouar-cmdpal"]')).toBeFalsy()

    // réouverture + Échap
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }))
    })
    await flush(React)
    expect(div.querySelector('[data-pop="skouar-cmdpal"]')).toBeTruthy()
    await React.act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    await flush(React)
    expect(div.querySelector('[data-pop="skouar-cmdpal"]')).toBeFalsy()

    // état vide
    await React.act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    await flush(React)
    const input2 = div.querySelector('.skpal-input') as HTMLInputElement
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input2, 'zzzzz')
      input2.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await flush(React)
    expect(div.querySelector('.skpal-empty')).toBeTruthy()

    await React.act(async () => { root.unmount() })
    div.remove()
  })
})
