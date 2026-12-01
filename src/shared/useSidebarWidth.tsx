import { useState } from 'react'

export const SIDEBAR_W_KEY = 'skouar:sidebarW'
export const SIDEBAR_MIN = 180
export const SIDEBAR_MAX = 440

export function useSidebarWidth(defaultW = 240): { sideW: number; setSideW: (w: number) => void } {
  const [sideW, setSideWState] = useState(() => {
    const v = Number(localStorage.getItem(SIDEBAR_W_KEY))
    return Number.isFinite(v) && v >= SIDEBAR_MIN && v <= SIDEBAR_MAX ? v : defaultW
  })
  const setSideW = (w: number): void => {
    const c = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w))
    setSideWState(c)
    localStorage.setItem(SIDEBAR_W_KEY, String(c))
  }
  return { sideW, setSideW }
}

export function SidebarResizer({ sideW, onChange }: { sideW: number; onChange: (w: number) => void }): JSX.Element {
  const clampW = (w: number): number => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w))
  return (
    <div
      className="sidebar-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Redimensionner le menu latéral"
      aria-valuenow={sideW}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuetext={`${sideW} pixels`}
      tabIndex={0}
      title="Redimensionner le menu (flèches gauche/droite, début/fin)"
      onMouseDown={(e) => {
        e.preventDefault()
        const startX = e.clientX
        const startW = sideW
        const onMove = (ev: MouseEvent) => onChange(clampW(startW + ev.clientX - startX))
        const onUp = () => {
          window.removeEventListener('mousemove', onMove)
          window.removeEventListener('mouseup', onUp)
        }
        window.addEventListener('mousemove', onMove)
        window.addEventListener('mouseup', onUp)
      }}
      onTouchStart={(e) => {
        const t = e.touches[0]
        if (!t) return
        const startX = t.clientX
        const startW = sideW
        const onMove = (ev: TouchEvent) => {
          const tt = ev.touches[0]
          if (tt) onChange(clampW(startW + tt.clientX - startX))
        }
        const onEnd = () => {
          window.removeEventListener('touchmove', onMove)
          window.removeEventListener('touchend', onEnd)
          window.removeEventListener('touchcancel', onEnd)
        }
        window.addEventListener('touchmove', onMove, { passive: true })
        window.addEventListener('touchend', onEnd)
        window.addEventListener('touchcancel', onEnd)
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          onChange(clampW(sideW - 10))
        } else if (e.key === 'ArrowRight') {
          e.preventDefault()
          onChange(clampW(sideW + 10))
        } else if (e.key === 'Home') {
          e.preventDefault()
          onChange(SIDEBAR_MIN)
        } else if (e.key === 'End') {
          e.preventDefault()
          onChange(SIDEBAR_MAX)
        }
      }}
    >
      <span className="resizer-arrow" aria-hidden="true">⇆</span>
    </div>
  )
}
