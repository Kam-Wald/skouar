import { type CSSProperties, type HTMLAttributes, type ReactNode, type Ref, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { apps } from '../apps/registry'
import ThemeButton from './ThemeButton'
import { SettingsDialog } from './Settings'
import { SidebarResizer, useSidebarWidth } from './useSidebarWidth'
import { useDismiss } from './useDismiss'
import type { AppCommands } from './cmdbar'

export function AppSkeleton(): JSX.Element {
  return (
    <div className="blocs-app">
      <main className="blocs-main">
        <div className="skel skel-title" />
        <div className="skel skel-line" />
        <div className="skel skel-line" />
        <div className="skel skel-line short" />
      </main>
    </div>
  )
}

type CmdPanel = 'search' | 'export' | 'help' | 'settings'

const PANEL_LABEL: Record<CmdPanel, string> = {
  search: 'Rechercher',
  export: 'Exporter',
  help: 'Aide',
  settings: 'Réglages'
}

interface AppShellProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  appId: string
  appName: string
  logo: string
  sidebar?: ReactNode
  footExtra?: ReactNode
  beforeSidebar?: ReactNode
  sidebarClass?: string
  hideChrome?: boolean
  mainClass?: string
  mainRef?: Ref<HTMLElement>
  settingsPanel?: ReactNode
  /** commandes réelles de l'app courante (recherches, exports, aide) pour la barre commune */
  commands?: AppCommands
  children: ReactNode
}

export default function AppShell({
  appId,
  appName,
  logo,
  sidebar,
  footExtra,
  beforeSidebar,
  sidebarClass = '',
  hideChrome = false,
  mainClass = 'blocs-main',
  mainRef,
  settingsPanel,
  commands,
  className,
  style,
  children,
  ...rest
}: AppShellProps) {
  const { sideW, setSideW } = useSidebarWidth()
  const [panel, setPanel] = useState<CmdPanel | null>(null)
  const [searchScopeId, setSearchScopeId] = useState('')
  const [searchQ, setSearchQ] = useState('')
  const openedRef = useRef<CmdPanel | null>(null)
  const searchBtnRef = useRef<HTMLButtonElement>(null)
  const exportBtnRef = useRef<HTMLButtonElement>(null)
  const helpBtnRef = useRef<HTMLButtonElement>(null)
  const settingsBtnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const btnRefOf: Record<CmdPanel, RefObject<HTMLButtonElement>> = {
    search: searchBtnRef,
    export: exportBtnRef,
    help: helpBtnRef,
    settings: settingsBtnRef
  }

  const closeCmd = useCallback((): void => {
    const p = openedRef.current
    openedRef.current = null
    setPanel(null)
    if (p) btnRefOf[p].current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const openCmd = useCallback((p: CmdPanel): void => {
    openedRef.current = p
    setPanel(p)
  }, [])

  const toggleCmd = (p: CmdPanel): void => {
    if (panel === p) {
      openedRef.current = null
      setPanel(null)
    } else {
      openCmd(p)
    }
  }

  const searchScopes = commands?.search ?? []
  const curScope = searchScopes.find((s) => s.id === searchScopeId) ?? searchScopes[0]

  // à l'ouverture du panneau recherche : scope par défaut + on ouvre la recherche de l'app
  useEffect(() => {
    if (panel !== 'search') return
    const sc = searchScopes[0]
    if (!sc) return
    if (!searchScopes.some((s) => s.id === searchScopeId)) setSearchScopeId(sc.id)
    sc.run(searchQ)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel])

  // focus dans le panneau à l'ouverture (principes a11y du lot 3)
  useEffect(() => {
    if (!panel || panel === 'settings') return
    const t = setTimeout(() => {
      const el = panelRef.current
      if (!el) return
      const f = el.querySelector<HTMLElement>('input:not([type="hidden"]), select, button, [tabindex]:not([tabindex="-1"])')
      ;(f ?? el).focus()
    }, 30)
    return () => clearTimeout(t)
  }, [panel])

  useDismiss('cmd', panel !== null && panel !== 'settings', closeCmd)

  // chrome masqué (ex. mode focus) : on referme tout panneau de la barre
  useEffect(() => {
    openedRef.current = null
    setPanel(null)
  }, [hideChrome])

  // Ctrl/Cmd+F ouvre la recherche de la vue courante quand l'app en fournit une
  useEffect(() => {
    if (!commands?.search?.length) return
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        openedRef.current = 'search'
        setPanel('search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [commands])

  const appColor = apps.find((a) => a.id === appId)?.color
  const accentStyle = appColor
    ? ({ '--side-w': `${sideW}px`, '--accent': appColor, '--accent-soft': `${appColor}2e`, ...style } as CSSProperties)
    : ({ '--side-w': `${sideW}px`, ...style } as CSSProperties)
  return (
    <div
      className={`blocs-app${className ? ` ${className}` : ''}`}
      style={accentStyle}
      {...rest}
    >
      {!hideChrome && (
        <>
          <nav className="cmdbar" aria-label="Commandes communes Skouar" data-pop="cmd">
            <Link
              to="/"
              className="cmd-btn"
              aria-label="Accueil Skouar"
              title="Accueil Skouar — retour au lanceur (les sauvegardes en attente sont enregistrées)"
            >
              <span aria-hidden>🏠</span>
            </Link>
            <button
              ref={searchBtnRef}
              type="button"
              className={`cmd-btn${panel === 'search' ? ' active' : ''}`}
              aria-label="Rechercher"
              aria-expanded={panel === 'search'}
              title="Rechercher (Ctrl+F)"
              onClick={() => toggleCmd('search')}
            >
              <span aria-hidden>🔍</span>
            </button>
            <button
              ref={exportBtnRef}
              type="button"
              className={`cmd-btn${panel === 'export' ? ' active' : ''}`}
              aria-label="Exporter"
              aria-expanded={panel === 'export'}
              title="Exporter le contenu courant ou sauvegarder l'appli"
              onClick={() => toggleCmd('export')}
            >
              <span aria-hidden>📤</span>
            </button>
            <button
              ref={helpBtnRef}
              type="button"
              className={`cmd-btn${panel === 'help' ? ' active' : ''}`}
              aria-label="Aide"
              aria-expanded={panel === 'help'}
              title="Aide — raccourcis de cette appli"
              onClick={() => toggleCmd('help')}
            >
              <span aria-hidden>❓</span>
            </button>
            <button
              ref={settingsBtnRef}
              type="button"
              data-pop="settings"
              className={`cmd-btn${panel === 'settings' ? ' active' : ''}`}
              aria-label="Réglages"
              aria-expanded={panel === 'settings'}
              title="Réglages (cette application + Skouar)"
              onClick={() => toggleCmd('settings')}
            >
              <span aria-hidden>⚙️</span>
            </button>
          </nav>
          {panel && panel !== 'settings' && (
            <div
              className="cmdpanel"
              role="dialog"
              aria-label={`${PANEL_LABEL[panel]}${panel === 'help' ? ` — ${appName}` : ''}`}
              data-pop="cmd"
              ref={panelRef}
              tabIndex={-1}
            >
              {panel === 'search' && (
                <>
                  <h3 className="cmd-panel-title">Rechercher</h3>
                  {searchScopes.length === 0 ? (
                    <p className="cmd-empty">Aucune recherche n'est disponible dans cette vue pour l'instant.</p>
                  ) : (
                    <>
                      <fieldset className="cmd-scopes">
                        <legend className="cmd-panel-title">Où chercher ?</legend>
                        {searchScopes.map((s) => (
                          <label key={s.id} className="cmd-scope">
                            <input
                              type="radio"
                              name="cmd-scope"
                              checked={curScope?.id === s.id}
                              onChange={() => {
                                setSearchScopeId(s.id)
                                s.run(searchQ)
                              }}
                            />
                            <span>{s.label}</span>
                          </label>
                        ))}
                      </fieldset>
                      <input
                        className="cmd-input"
                        aria-label={curScope ? `Rechercher — ${curScope.label}` : 'Rechercher'}
                        placeholder={curScope?.placeholder ?? 'Rechercher…'}
                        value={searchQ}
                        onChange={(e) => {
                          setSearchQ(e.target.value)
                          curScope?.run(e.target.value)
                        }}
                      />
                      <p className="cmd-hint">Ctrl+F ouvre cette recherche — les résultats s'affichent dans la vue courante.</p>
                    </>
                  )}
                </>
              )}
              {panel === 'export' && (
                <>
                  <h3 className="cmd-panel-title">Exporter le contenu courant</h3>
                  {(commands?.exports ?? []).length === 0 ? (
                    <p className="cmd-empty">Aucun contenu à exporter dans cette vue.</p>
                  ) : (
                    (commands?.exports ?? []).map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        className="cmd-item"
                        onClick={() => {
                          x.run()
                          closeCmd()
                        }}
                      >
                        <span>{x.label}</span>
                        {x.hint && <span className="cmd-item-hint">{x.hint}</span>}
                      </button>
                    ))
                  )}
                  <div className="cmd-sep" />
                  <h3 className="cmd-panel-title">Sauvegarde de l’appli (restaurable)</h3>
                  {(commands?.backups ?? []).length === 0 ? (
                    <p className="cmd-empty">Pas de sauvegarde propre à cette appli — la sauvegarde de toute la suite se fait dans les réglages.</p>
                  ) : (
                    (commands?.backups ?? []).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className="cmd-item"
                        onClick={() => {
                          b.run()
                          closeCmd()
                        }}
                      >
                        <span>{b.label}</span>
                        {b.hint && <span className="cmd-item-hint">{b.hint}</span>}
                      </button>
                    ))
                  )}
                  <p className="cmd-hint">Sauvegarde de toute la suite (ZIP) : ⚙️ Réglages → onglet « 🌐 Général ».</p>
                </>
              )}
              {panel === 'help' && (
                <>
                  <h3 className="cmd-panel-title">Aide — {appName}</h3>
                  {(commands?.help ?? []).length === 0 && (
                    <p className="cmd-empty">L'aide de cette appli arrive avec le raccordement de la barre commune.</p>
                  )}
                  {(commands?.help ?? []).map((sec) => (
                    <section key={sec.title}>
                      <h4 className="cmd-panel-sub">{sec.title}</h4>
                      <ul className="cmd-help-list">
                        {sec.items.map((it, i) => (
                          <li key={i}>
                            <b>{it.keys}</b> : {it.label}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                  <section>
                    <h4 className="cmd-panel-sub">Commun à toute la suite</h4>
                    <ul className="cmd-help-list">
                      <li>
                        <b>Ctrl+F</b> : rechercher dans la vue courante
                      </li>
                      <li>
                        <b>Échap</b> : fermer le panneau ouvert
                      </li>
                      <li>
                        <b>🏠</b> : retour au lanceur Skouar
                      </li>
                      <li>
                        <b>Jour/Nuit</b> : en haut à droite de chaque vue
                      </li>
                    </ul>
                  </section>
                </>
              )}
              <button type="button" className="cmd-item cmd-close" aria-label="Fermer le panneau" onClick={closeCmd}>
                ✕ Fermer
              </button>
            </div>
          )}
          {panel === 'settings' && (
            <SettingsDialog
              appId={appId}
              appName={appName}
              panel={settingsPanel}
              triggerRef={settingsBtnRef}
              onClose={() => {
                openedRef.current = null
                setPanel(null)
              }}
            />
          )}
          <div className="blocs-topright">
            <ThemeButton />
          </div>
          {beforeSidebar}
          <aside className={`blocs-sidebar${sidebarClass ? ` ${sidebarClass}` : ''}`}>
            <div className="blocs-app-head">
              <Link to="/" className="blocs-app-brand" title="Retour au launcher Skouar">
                <img className="blocs-app-logo" src={logo} alt={appName} />
                <span className="blocs-app-name">{appName}</span>
              </Link>
              <Link to="/" className="blocs-back" title="Retour au launcher">
                ←
              </Link>
            </div>
            {sidebar}
            <div className="blocs-sidebar-foot">{footExtra}</div>
          </aside>
          <SidebarResizer sideW={sideW} onChange={setSideW} />
        </>
      )}
      <main className={mainClass} ref={mainRef}>
        {children}
      </main>
    </div>
  )
}
