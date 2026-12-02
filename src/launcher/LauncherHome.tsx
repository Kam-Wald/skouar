import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import AppTile from '../shared/AppTile'
import { BG_PRESETS, ensureLauncherBgPersisted, getPreset, launcherBgCss, livelyVeil, loadLauncherBgId, presetSwatch, saveLauncherBgId, type BgMode } from '../shared/launcherBg'
import { getTheme, resolveTheme } from '../shared/ThemeButton'
import { applyOrder, loadLauncherOrder, moveId, resetLauncherOrder, saveLauncherOrder } from '../shared/launcherOrder'
import { apps, type AppMeta } from '../apps/registry'
import ThemeButton from '../shared/ThemeButton'
import { LayoutGrid, List } from 'lucide-react'
import SettingsButton from '../shared/Settings'

const SearchOverlay = lazy(() => import('../shared/search/SearchOverlay'))

function isCoarsePointer(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

function isHiddenOnMobile(a: AppMeta): boolean {
  return !!a.desktopOnly && isCoarsePointer() && localStorage.getItem(`skouar:${a.id}:desktopOnly`) !== '0'
}

export default function LauncherHome() {
  const [q, setQ] = useState('')
  const [gsearchOpen, setGsearchOpen] = useState(false)
  const [bgId, setBgId] = useState<string>(() => loadLauncherBgId())
  const [mode, setMode] = useState<BgMode>(() => resolveTheme(getTheme()))
  const [reduced, setReduced] = useState<boolean>(() => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [edit, setEdit] = useState(false)
  const [order, setOrder] = useState<string[]>(() => loadLauncherOrder())
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropId, setDropId] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [view, setView] = useState<'tiles' | 'list'>(() => (localStorage.getItem('skouar:launcher:view') === 'list' ? 'list' : 'tiles'))
  const [bgOpen, setBgOpen] = useState(false)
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
    setOrder(ids)
    saveLauncherOrder(ids)
    say(msg)
  }
  const onTileDrop = (beforeId: string): void => {
    if (!dragId) return
    commitOrder(moveId(base.map((a) => a.id), dragId, beforeId), 'Ordre des tuiles enregistré')
    setDragId(null)
    setDropId(null)
  }
  const onTileKeyDown = (id: string, e: ReactKeyboardEvent): void => {
    if (!edit || !e.altKey) return
    const ids = base.map((a) => a.id)
    const i = ids.indexOf(id)
    if (i < 0) return
    if (e.key === 'ArrowLeft' && i > 0) {
      e.preventDefault()
      commitOrder(moveId(ids, id, ids[i - 1]), 'Ordre des tuiles enregistré')
    } else if (e.key === 'ArrowRight' && i < ids.length - 1) {
      e.preventDefault()
      commitOrder(moveId(ids, id, i + 2 < ids.length ? ids[i + 2] : null), 'Ordre des tuiles enregistré')
    }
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
      <div className="launcher-theme">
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
          {edit ? '✓ Terminé' : '⋮⋮ Réorganiser'}
        </button>
        <ThemeButton />
        <SettingsButton />
      </div>
      <header className="launcher-header">
        <img
          className="launcher-logo-img launcher-mark"
          src={`${import.meta.env.BASE_URL}icons/icon-512.png`}
          alt="Skouar"
        />
        <div>
          <h1 className="launcher-title" data-text="Skouar">
            Skouar<span className="launcher-title-dot">.</span>
          </h1>
          <p className="launcher-subtitle">
            Plein d’applications. Une seule place.
          </p>
        </div>
      </header>
      <div className="launcher-searchrow">
        <input
          ref={searchRef}
          className="launcher-search"
          type="search"
          aria-label="Rechercher une application"
          placeholder="Rechercher une app…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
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
            <LayoutGrid size={16} aria-hidden />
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
            <List size={16} aria-hidden />
          </button>
        </div>
        <button type="button" className="launcher-gsearch-btn" onClick={() => setGsearchOpen(true)} aria-label="Rechercher dans toutes les données Skouar">
          <Search size={15} aria-hidden /> Rechercher dans Skouar
        </button>
      </div>
      {gsearchOpen && (
        <Suspense fallback={null}>
          <SearchOverlay onClose={() => setGsearchOpen(false)} />
        </Suspense>
      )}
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
          <span>Glisse les poignées ⋮⋮ pour réordonner (Alt+←/→ au clavier, Échap pour quitter).</span>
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
            layout={view}
          />
        ))}
        {visible.length === 0 && <p className="launcher-subtitle">Aucune app ne correspond à « {q} ».</p>}
      </main>
      <div className="launcher-bg-wrap">
        <button
          type="button"
          className={`bg-open-btn${bgOpen ? ' active' : ''}`}
          aria-expanded={bgOpen}
          aria-label="Choisir un fond"
          onClick={() => setBgOpen(!bgOpen)}
        >
          <span className="bg-open-swatch" style={{ background: presetSwatch(bgId, mode) }} aria-hidden="true" />
          Fond : {preset.name}
        </button>
        {bgOpen && (
          <div className="launcher-bg-pop" role="radiogroup" aria-label="Fond du launcher">
            {BG_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={bgId === p.id}
                className={`bg-dot${bgId === p.id ? ' on' : ''}${p.kind === 'lively' ? ' lively' : ''}`}
                style={{ background: presetSwatch(p.id, mode) }}
                title={p.name}
                onClick={() => {
                  saveLauncherBgId(p.id)
                  setBgId(p.id)
                }}
              >
                <span className="bg-dot-name">{p.name}</span>
                {p.kind === 'lively' && <span aria-hidden="true">▶</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <footer className="launcher-footer">
        Local-first : tes données restent sur cet appareil.
      </footer>
    </div>
  )
}
