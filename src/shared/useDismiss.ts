import { useEffect, useRef } from 'react'

export function useDismiss(key: string, open: boolean, onClose: (reason: 'outside' | 'escape') => void): void {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    const sel = `[data-pop="${key}"]`
    const downEvent = typeof window.PointerEvent === 'function' ? 'pointerdown' : 'mousedown'
    const onDown = (event: Event) => {
      if (event.composedPath().some((target) => target instanceof Element && target.matches(sel))) return
      closeRef.current('outside')
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) closeRef.current('escape')
    }
    document.addEventListener(downEvent, onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener(downEvent, onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [key, open])
}
