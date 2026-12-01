import { useEffect, useRef, useState } from 'react'
import { loadDoc } from './pdf'
import type { MargeDoc } from './store'

export default function DocThumb({ doc, page = 1, width = 120, active = true }: { doc: MargeDoc; page?: number; width?: number; active?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!active) return
    let alive = true
    void doc.data
      .arrayBuffer()
      .then(async (buf) => {
        try {
          const d = await loadDoc(buf)
          const p = await d.getPage(page)
          const base = p.getViewport({ scale: 1 }).width
          const vp = p.getViewport({ scale: width / base })
          const c = ref.current
          if (!c || !alive) return
          c.width = vp.width
          c.height = vp.height
          await p.render({ canvasContext: c.getContext('2d') as CanvasRenderingContext2D, viewport: vp }).promise
          await d.destroy()
        } catch {
          if (!alive) return
        }
      })
    return () => {
      alive = false
    }
  }, [doc.id, page, width, active])
  return <canvas ref={ref} className="marge-thumb-cv" />
}

// Charge la miniature seulement quand la carte entre dans le viewport (bibliothèque lourde)
export function ThumbSlot({ doc, page = 1, width = 120 }: { doc: MargeDoc; page?: number; width?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setOn(true)
      return
    }
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setOn(true)
          io.disconnect()
        }
      },
      { rootMargin: '600px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} className="marge-card-thumb">
      {on ? <DocThumb doc={doc} page={page} width={width} /> : <div className="marge-thumb-ph" aria-hidden="true" />}
    </div>
  )
}
