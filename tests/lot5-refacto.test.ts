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

const setInput = (el: HTMLInputElement, v: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('lot 5.4 — extractions (comportement préservé)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('HelpList : rend les sections, saute un titre vide, COMMON_HELP exposé (réutilisé barre lot 4 + popover Skrid)', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const HelpList = (await import('../src/shared/HelpList')).default
    const { COMMON_HELP } = await import('../src/shared/HelpList')
    expect(COMMON_HELP.title).toContain('Commun')
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(
        React.createElement(HelpList, {
          sections: [
            { title: 'Document', items: [{ keys: 'Ctrl+F', label: 'rechercher' }] },
            { title: '', items: [{ keys: 'X', label: 'sans titre' }] }
          ]
        })
      )
    })
    expect(div.textContent).toContain('Document')
    expect(div.textContent).toContain('Ctrl+F')
    expect(div.textContent).toContain('sans titre')
    expect(div.querySelectorAll('h4').length).toBe(1)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('FindBar (Skrid) : props câblées — frappe, scopes, navigation, remplacer, fermeture, hits livre', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const FindBar = (await import('../src/apps/skrid/parts/FindBar')).default
    const calls: string[] = []
    const props = {
      scope: 'page' as const,
      setScope: (s: 'page' | 'book') => calls.push(`scope:${s}`),
      findQ: 'abc',
      setFindQ: (q: string) => calls.push(`q:${q}`),
      repl: '',
      setRepl: (r: string) => calls.push(`r:${r}`),
      optAa: false,
      setOptAa: () => calls.push('aa'),
      optWord: false,
      setOptWord: () => calls.push('word'),
      bookTotal: 0,
      findCount: 3,
      findIdx: 0,
      bookHits: [{ id: 'd1', title: 'Chapitre 1', count: 2 }],
      findGo: (d: -1 | 1) => calls.push(`go:${d}`),
      doReplace: (all: boolean) => calls.push(`rep:${all}`),
      closeFind: () => calls.push('close'),
      goBookHit: (id: string) => calls.push(`hit:${id}`)
    }
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(FindBar, props))
    })
    const bar = div.querySelector('.skrid-find') as HTMLElement
    expect(bar).toBeTruthy()
    expect(bar.textContent).toContain('1/3')
    await React.act(async () => {
      setInput(bar.querySelector('input[aria-label="Rechercher"]') as HTMLInputElement, 'abcd')
    })
    expect(calls).toContain('q:abcd')
    await click(React, bar.querySelector('[aria-label="Occurrence suivante"]') as HTMLElement)
    expect(calls).toContain('go:1')
    await click(React, Array.from(bar.querySelectorAll('button')).find((b) => b.textContent === 'Tout remplacer') as HTMLElement)
    expect(calls).toContain('rep:true')
    await click(React, bar.querySelector('[aria-label="Fermer la recherche"]') as HTMLElement)
    expect(calls).toContain('close')
    await React.act(async () => {
      root.render(React.createElement(FindBar, { ...props, scope: 'book', bookTotal: 2, findQ: 'abc' }))
    })
    const hit = div.querySelector('.skrid-find-hit') as HTMLButtonElement
    expect(hit.textContent).toContain('Chapitre 1')
    await click(React, hit)
    expect(calls).toContain('hit:d1')
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('useOverlayKeys (Kod) : C-F/C-H/C-S-F/C-S-T ouvrent le bon overlay', async () => {
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { useOverlayKeys } = await import('../src/apps/kod/useOverlayKeys')
    const { DEFAULT_KEYMAP } = await import('../src/apps/kod/keymap')
    const opened: unknown[] = []
    let reopened = 0
    const Harness = (): null => {
      useOverlayKeys(DEFAULT_KEYMAP, (o) => opened.push(o), () => reopened++)
      return null
    }
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(Harness))
    })
    const key = async (init: KeyboardEventInit): Promise<void> => {
      await React.act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
      })
    }
    await key({ key: 'f', ctrlKey: true })
    await key({ key: 'h', ctrlKey: true })
    await key({ key: 'f', ctrlKey: true, shiftKey: true })
    await key({ key: 't', ctrlKey: true, shiftKey: true })
    expect(opened).toEqual([{ kind: 'find' }, { kind: 'find', replace: true }, { kind: 'gfind' }])
    expect(reopened).toBe(1)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })

  it('useWbSave (Taol) : statut par classeur remonté et flush au démontage', async () => {
    const store = await import('../src/apps/taol/store')
    await store.clearAll?.()
    localStorage.clear()
    const React = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { useWbSave } = await import('../src/apps/taol/parts/useWbSave')
    let snap: { savedAtById: Record<string, number>; saveStatusById: Record<string, string> } = { savedAtById: {}, saveStatusById: {} }
    const Harness = (): null => {
      const r = useWbSave()
      snap = r as never
      return null
    }
    const div = document.createElement('div')
    document.body.appendChild(div)
    const root = createRoot(div)
    await React.act(async () => {
      root.render(React.createElement(Harness))
    })
    const wb = await store.createWorkbook('test-save')
    store.saveWorkbookDebounced(wb)
    await flush(React, 600)
    expect(snap.saveStatusById[wb.id]).toBe('saved')
    expect(snap.savedAtById[wb.id]).toBeGreaterThan(0)
    await React.act(async () => {
      root.unmount()
    })
    div.remove()
  })
})
