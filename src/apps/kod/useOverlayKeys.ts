import { useEffect } from 'react'
import { comboOf } from './keymap'

export interface KodOverlay {
  kind: 'find' | 'gfind' | 'files' | 'symbols' | 'commands' | 'goto' | 'probs' | 'hist' | 'git' | 'snips' | 'templates' | 'stats'
  replace?: boolean
  /** requête initiale (barre commune 🔍) propagée à la barre de recherche */
  q?: string
}

// Raccourcis globaux d'ouverture des overlays (recherche, quick-open, palette, onglet fermé…)
export function useOverlayKeys(keys: Record<string, string>, openOverlay: (o: KodOverlay) => void, onReopenTab: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const c = comboOf(e)
      if (c === keys.reopenTab) {
        e.preventDefault()
        onReopenTab()
        return
      }
      if (c === keys.gfind) {
        e.preventDefault()
        openOverlay({ kind: 'gfind' })
        return
      }
      if (c === keys.quickopen) {
        e.preventDefault()
        openOverlay({ kind: 'files' })
        return
      }
      if (c === keys.palette) {
        e.preventDefault()
        openOverlay({ kind: 'commands' })
        return
      }
      if (c === keys.goto) {
        e.preventDefault()
        openOverlay({ kind: 'goto' })
        return
      }
      if (c === keys.find) {
        e.preventDefault()
        openOverlay({ kind: 'find' })
        return
      }
      if (c === keys.replace) {
        e.preventDefault()
        openOverlay({ kind: 'find', replace: true })
        return
      }
      if (c === 'C-S-O') {
        e.preventDefault()
        openOverlay({ kind: 'symbols' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keys, openOverlay, onReopenTab])
}
