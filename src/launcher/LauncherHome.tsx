import { useDismiss } from '../shared/useDismiss'
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { Check, GripVertical, LayoutGrid, List, Search } from 'lucide-react'
import AppTile from '../shared/AppTile'
import { BG_PRESETS, ensureLauncherBgPersisted, getPreset, launcherBgCss, livelyVeil, loadLauncherBgId, presetSwatch, saveLauncherBgId, type BgMode } from '../shared/launcherBg'
import { getTheme, resolveTheme } from '../shared/ThemeButton'
import { applyOrder, loadLauncherOrder, moveId, resetLauncherOrder, saveLauncherOrder } from '../shared/launcherOrder'
import { apps, type AppMeta } from '../apps/registry'
import ThemeButton from '../shared/ThemeButton'
import SettingsButton from '../shared/Settings'

function isCoarsePointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

function isHiddenOnMobile(a: AppMeta): boolean {
  return !!a.desktopOnly && isCoarsePointer() && localStorage.getItem(`skouar:${a.id}:desktopOnly`) !== '0'
}

export default function LauncherHome() {
  const [q, setQ] = useState('')
  const [bgId, setBgId] = useState<string>(() => loadLauncherBgId())
  const [mode, setMode] = useState<BgMode>(() => resolveTheme(getTheme()))
  const [reduced, setReduced] = useState<boolean>(() => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [edit, setEdit] = useState(false)
  const [order, setOrder] = useState<string[]>(() => loadLauncherOrder())
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [view, setView] = useState<'tiles' | 'list'>(() => (localStorage.getItem('skouar:launcher:view') === 'list' || (localStorage.getItem('skouar:launcher:view') !== 'tiles' && window.matchMedia?.('(max-width: 600px)').matches) ? 'list' : 'tiles'))
  const [bgOpen, setBgOpen] = useState(false)
  const bgTrigger = useRef<HTMLButtonElement>(null)
  useDismiss('launcher-bg', bgOpen, (reason) => {
    setBgOpen(false)
    if (reason === 'escape') bgTrigger.current?.focus()
  })
  const [reading, setReading] = useState<{ id: string; title: string; lastPage: number; pages: number }[]>([])
  const statusTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const searchRef = useRef<HTMLInputElement>(null)
  const say = (msg: string): void => {
    setStatus(msg)
    if (statusTimer.current) clearTimeout(statusTimer.current)
    statusTimer.current = setTimeout(() => setStatus(''), 2500)
  }
  useEffect(() => {
    const on = () => {
      setBgId(loadLauncherBgId())
      setMode(resolveTheme(getTheme()))
    }
    window.addEventListener('skouar:settings', on)
    const mqTheme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null
    const mqMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    const onTheme = () => setMode(resolveTheme(getTheme()))
    const onMotion = () => setReduced(!!mqMotion?.matches)
    if (mqTheme?.addEventListener) mqTheme.addEventListener('change', onTheme)
    if (mqMotion?.addEventListener) mqMotion.addEventListener('change', onMotion)
    return () => {
      window.removeEventListener('skouar:settings', on)
      if (mqTheme?.removeEventListener) mqTheme.removeEventListener('change', onTheme)
      if (mqMotion?.removeEventListener) mqMotion.removeEventListener('change', onMotion)
    }
  }, [])
  useEffect(() => {
    ensureLauncherBgPersisted()
  }, [])
  useEffect(() => {
    let alive = true
    import('../apps/marge/store')
      .then((m) => m.listReadingProgress())
      .then((l) => {
        if (alive) setReading(l)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      const typing = t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"]')
      if (e.key === '/' && !typing) {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape' && edit) {
        setEdit(false)
        setDragId(null)
        setDropId(null)
      } else if (e.key === 'Escape' && t === searchRef.current) {
        if (q) setQ('')
        else searchRef.current?.blur()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [q, edit])
  const query = q.trim().toLowerCase()
  const base = applyOrder(apps.filter((a) => !isHiddenOnMobile(a)), order)
  const visible = query
    ? base.filter((a) => `${a.name} ${a.description} ${a.tag}`.toLowerCase().includes(query))
    : base

  const commitOrder = (ids: string[], msg: string): void => {
    const visibleIds = new Set(ids)
    let nextVisible = 0
    const next = applyOrder(apps, order).map((app) => visibleIds.has(app.id) ? ids[nextVisible++] : app.id)
    setOrder(next)
    saveLauncherOrder(next)
    say(msg)
  }
  const onTileDrop = (beforeId: string): void => {
    if (!dragId) return
    commitOrder(moveId(base.map((a) => a.id), dragId, beforeId), 'Ordre des tuiles enregistré')
    setDragId(null)
    setDropId(null)
  }
  const moveTile = (id: string, offset: -1 | 1): void => {
    const ids = base.map((app) => app.id)
    const index = ids.indexOf(id)
    const target = index + offset
    if (index < 0 || target < 0 || target >= ids.length) return
    commitOrder(moveId(ids, id, ids[offset < 0 ? target : target + 1] ?? null), 'Ordre des tuiles enregistré')
  }
  const onTileKeyDown = (id: string, event: ReactKeyboardEvent): void => {
    if (!edit || !event.altKey) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      moveTile(id, event.key === 'ArrowLeft' ? -1 : 1)
    }
  }
  const chooseBackground = (id: string): void => {
    saveLauncherBgId(id)
    setBgId(id)
  }

  const preset = getPreset(bgId)
  const veil = preset.kind === 'lively' ? livelyVeil(preset, mode) : ''

  return (
    <div className="launcher" style={{ background: launcherBgCss(bgId, mode) }}>
      {preset.kind === 'lively' && !reduced && (
        <video
          className="launcher-video"
          src={preset.src}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          style={veil ? { filter: veil } : undefined}
        />
      )}
      <a className="skip-link" href="#launcher-main">
        Aller au contenu
      </a>
      <div className="launcher-content">
        <header className="launcher-header">
          <img className="launcher-mark" src={`${import.meta.env.BASE_URL}icons/icon-512.png`} alt="" />
          <h1 className="launcher-title">Skouar<span>.</span></h1>
          <div className="launcher-theme">
            <ThemeButton iconOnly />
            <SettingsButton iconOnly />
          </div>
        </header>
        <div className="launcher-searchrow">
          <div className="launcher-searchfield">
            <Search size={18} aria-hidden />
            <input
              ref={searchRef}
              className="launcher-search"
              type="search"
              aria-label="Rechercher une application"
              placeholder="Rechercher une application"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="launcher-viewtoggle" role="group" aria-label="Mode d’affichage">
            <button
              type="button"
              className={`view-btn${view === 'tiles' ? ' active' : ''}`}
              aria-pressed={view === 'tiles'}
              aria-label="Vue en tuiles"
              title="Tuiles"
              onClick={() => {
                setView('tiles')
                localStorage.setItem('skouar:launcher:view', 'tiles')
              }}
            >
              <LayoutGrid size={16} aria-hidden /> Tuiles
            </button>
            <button
              type="button"
              className={`view-btn${view === 'list' ? ' active' : ''}`}
              aria-pressed={view === 'list'}
              aria-label="Vue en liste"
              title="Liste"
              onClick={() => {
                setView('list')
                localStorage.setItem('skouar:launcher:view', 'list')
              }}
            >
              <List size={16} aria-hidden /> Liste
            </button>
          </div>
          <button
            type="button"
            className={`launcher-edit-btn${edit ? ' active' : ''}`}
            aria-pressed={edit}
            onClick={() => {
              setEdit(!edit)
              setDragId(null)
              setDropId(null)
            }}
          >
            {edit ? <Check size={18} aria-hidden /> : <GripVertical size={18} aria-hidden />}
            {edit ? 'Terminé' : 'Réorganiser'}
          </button>
        </div>
        {query && (
          <p className="launcher-count" role="status" aria-live="polite">
            {visible.length === 0 ? 'Aucune app' : `${visible.length} app${visible.length > 1 ? 's' : ''}`}
          </p>
        )}
        {!query && reading.length > 0 && (
          <div className="launcher-reading" role="status">
            <span className="launcher-reading-label">📕 Reprises de lecture</span>
            {reading.slice(0, 3).map((r) => (
              <Link key={r.id} className="launcher-reading-item" to={`/app/marge?doc=${encodeURIComponent(r.id)}`} title={`${r.title} — page ${r.lastPage}/${r.pages}`}>
                {r.title} — laissé page {r.lastPage}
              </Link>
            ))}
          </div>
        )}
        {edit && (
          <div className="launcher-editbar">
            <span>Glisse une poignée ou utilise les flèches pour déplacer une application. Alt+←/→ au clavier.</span>
            <button
              type="button"
              className="launcher-reset"
              onClick={() => {
                resetLauncherOrder()
                setOrder([])
                say('Ordre réinitialisé')
              }}
            >
              Réinitialiser l’ordre
            </button>
          </div>
        )}
        {status && (
          <p className="launcher-status" role="status">
            {status}
          </p>
        )}
        <main
          className={`${view === 'list' ? 'launcher-list' : 'launcher-grid'}${edit ? ' editing' : ''}${edit && dragId && !dropId ? ' drop-end' : ''}`}
          id="launcher-main"
          onDragOver={(e) => {
            if (edit && dragId && e.target === e.currentTarget) {
              e.preventDefault()
              setDropId(null)
            }
          }}
          onDrop={(e) => {
            if (edit && dragId) {
              e.preventDefault()
              commitOrder(moveId(base.map((a) => a.id), dragId, null), 'Ordre des tuiles enregistré')
              setDragId(null)
              setDropId(null)
            }
          }}
        >
          {visible.map((app) => (
            <AppTile
              key={app.id}
              app={app}
              idx={String(base.indexOf(app) + 1).padStart(2, '0')}
              edit={edit}
              dragging={dragId === app.id}
              dropBefore={dropId === app.id}
              onGripDragStart={(id) => setDragId(id)}
              onTileDragOver={(id) => setDropId(id)}
              onTileDrop={onTileDrop}
              onDragEnd={() => {
                setDragId(null)
                setDropId(null)
              }}
              onTileKeyDown={onTileKeyDown}
              onMove={moveTile}
              canMoveBack={base[0]?.id !== app.id}
              canMoveForward={base.at(-1)?.id !== app.id}
              layout={view}
            />
          ))}
          {visible.length === 0 && <p className="launcher-subtitle">Aucune app ne correspond à « {q} ».</p>}
        </main>
        <footer className="launcher-footer">
          <div className="launcher-bg-wrap">
            <span>Fond</span>
            <div className="launcher-swatches" role="group" aria-label="Fonds unis">
              {BG_PRESETS.filter((item) => ['encre', 'ardoise', 'sable', 'foret'].includes(item.id)).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="launcher-swatch"
                  aria-label={item.name}
                  aria-pressed={bgId === item.id}
                  title={item.name}
                  onClick={() => chooseBackground(item.id)}
                >
                  <span style={{ background: presetSwatch(item.id, mode) }} />
                </button>
              ))}
            </div>
            <button type="button" className="bg-open-btn" ref={bgTrigger} data-pop="launcher-bg" aria-expanded={bgOpen} aria-label="Choisir un fond" onClick={() => setBgOpen(!bgOpen)}>
              Autres fonds
            </button>
            {bgOpen && (
              <div className="launcher-bg-pop" data-pop="launcher-bg" role="radiogroup" aria-label="Fond du launcher">
                {BG_PRESETS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={bgId === item.id}
                    className={`bg-dot${bgId === item.id ? ' on' : ''}${item.kind === 'lively' ? ' lively' : ''}`}
                    style={{ background: presetSwatch(item.id, mode) }}
                    title={item.name}
                    onClick={() => chooseBackground(item.id)}
                  >
                    <span className="bg-dot-name">{item.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span>Local-first · Tes données restent sur cet appareil.</span>
        </footer>
      </div>
    </div>
  )
}
