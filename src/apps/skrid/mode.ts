import { useEffect, useState } from 'react'

// Mode d'utilisation de Skrid : « doc » (traitement de texte simple) ou « roman » (complet).
export type SkridMode = 'doc' | 'roman'

const KEY = 'skouar:skrid:mode'
const EVENT = 'skouar:skrid-mode'

export function getMode(): SkridMode {
  return localStorage.getItem(KEY) === 'roman' ? 'roman' : 'doc'
}

export function setMode(mode: SkridMode): void {
  localStorage.setItem(KEY, mode)
  window.dispatchEvent(new CustomEvent(EVENT, { detail: mode }))
}

export function useSkridMode(): [SkridMode, (m: SkridMode) => void] {
  const [mode, setState] = useState<SkridMode>(getMode)
  useEffect(() => {
    const on = (e: Event) => setState(((e as CustomEvent).detail as SkridMode) ?? getMode())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return [mode, setMode]
}
