import { useCallback, useEffect, useRef, useState } from 'react'
import { saveWithVersion } from './versions'
import type { Page } from './types'

export function usePageSave() {
  const pending = useRef(new Map<string, Page>())
  const archived = useRef(new Set<string>())
  const active = useRef<Promise<boolean> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [savedAt, setSavedAt] = useState<number>()

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current)
    if (active.current) return active.current
    if (!pending.current.size) return true
    const task = async (): Promise<boolean> => {
      try {
        for (const [id, page] of pending.current) {
          await saveWithVersion(page, !archived.current.has(id))
          archived.current.add(id)
          if (pending.current.get(id) === page) pending.current.delete(id)
        }
        return true
      } catch {
        setStatus('error')
        return false
      }
    }
    const drain = async (): Promise<boolean> => {
      while (pending.current.size) if (!(await task())) return false
      setSavedAt(Date.now())
      setStatus('saved')
      return true
    }
    active.current = drain()
    try {
      return await active.current
    } finally {
      active.current = null
    }
  }, [])

  const queue = useCallback((page: Page) => {
    pending.current.set(page.id, page)
    setStatus('saving')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 250)
  }, [flush])

  useEffect(() => {
    const onPageHide = () => { if (pending.current.size) void flush() }
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!pending.current.size) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('beforeunload', onUnload)
      if (pending.current.size) void flush()
    }
  }, [flush])

  return { queue, flush, status, savedAt }
}
