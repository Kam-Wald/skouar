import { type CSSProperties, type HTMLAttributes, type ReactNode, type Ref, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apps } from '../apps/registry'
import ThemeButton from './ThemeButton'
import { SettingsDialog } from './Settings'
import { SidebarResizer, useSidebarWidth } from './useSidebarWidth'
import { useDismiss } from './useDismiss'
import { APP_DB_MAP } from './db'
import { notify } from './notify'
import ContentExportMenu from './ContentExportMenu'
import type { AppCommands } from './cmdbar'
import HelpList, { COMMON_HELP } from './HelpList'
import { House, Search, Archive, LifeBuoy, PanelLeft, SlidersHorizontal } from 'lucide-react'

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
  export: 'Sauvegarder les données',
  help: 'Aide',
  settings: 'Réglages'
}

interface AppShellProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  appId: string
  appName: string
  logo: string
  onLeave?: () => Promise<boolean>
  contextTitle?: string
  status?: ReactNode
  sidebarStart?: {
    home?: { onClick: () => void; current?: boolean; ariaLabel?: string }
    create?: ReactNode
    import?: ReactNode
  }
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
  beforeBackup?: () => Promise<boolean | void>
  /** l'app gère déjà Ctrl+F globalement elle-même (ex. Kod) : la barre ne s'ouvre pas */
  nativeFind?: boolean
  children: ReactNode
}

export default function AppShell({
  appId,
  appName,
  logo,
  onLeave,
  sidebarStart,
  sidebar,
  contextTitle,
  status,
  footExtra,
  beforeSidebar,
  sidebarClass = '',
  hideChrome = false,
  mainClass = 'blocs-main',
  mainRef,
  settingsPanel,
  commands,
  beforeBackup,
  nativeFind = false,
  className,
  style,
  children,
  ...rest
}: AppShellProps) {
  const navigate = useNavigate()
  const leave: React.MouseEventHandler<HTMLAnchorElement> | undefined = onLeave
    ? (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
        event.preventDefault()
        void onLeave().then((ready) => {
          if (ready) navigate('/')
        })
      }
    : undefined
  const { sideW, setSideW } = useSidebarWidth()
  const [panel, setPanel] = useState<CmdPanel | null>(null)
  const [searchScopeId, setSearchScopeId] = useState('')
  const [searchQ, setSearchQ] = useState('')
  const openedRef = useRef<CmdPanel | null>(null)
  const backupInProgress = useRef(false)
  const saveData = async (target?: string): Promise<void> => {
    if (backupInProgress.current) return
    backupInProgress.current = true
    try {
      if (await beforeBackup?.() === false) return
      const { downloadBackup } = await import('./backup')
      await downloadBackup(target)
      notify('Sauvegarde exportée')
    } catch {
      notify('Export de la sauvegarde impossible')
    } finally {
      backupInProgress.current = false
    }
  }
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
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const sidebarTrigger = useRef<HTMLButtonElement>(null)
  useDismiss('app-sidebar', sidebarOpen && !hideChrome, (reason) => {
    setSidebarOpen(false)
    if (reason === 'escape') sidebarTrigger.current?.focus()
  })

  // chrome masqué (ex. mode focus) : on referme tout panneau de la barre
  useEffect(() => {
    openedRef.current = null
    setPanel(null)
  }, [hideChrome])

  // Ctrl/Cmd+F ouvre la recherche de la vue courante quand l'app en fournit une
  useEffect(() => {
    if (!commands?.search?.length || nativeFind) return
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (e.defaultPrevented) return
        e.preventDefault()
        openedRef.current = 'search'
        setPanel('search')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [commands, nativeFind])

  const appMeta = apps.find((app) => app.id === appId)
  const appColor = appMeta?.color
  const accentStyle = appColor
    ? ({ '--side-w': `${sideW}px`, '--accent': appColor, '--accent-soft': `${appColor}2e`, ...style } as CSSProperties)
    : ({ '--side-w': `${sideW}px`, ...style } as CSSProperties)
  return (
    <div
      className={['blocs-app', !hideChrome && 'blocs-app-chrome', className].filter(Boolean).join(' ')}
      style={accentStyle}
      {...rest}
    >
      {!hideChrome && (
        <>
          <nav className="cmdbar" aria-label="Commandes communes Skouar" data-pop="cmd">
            <div className="cmdbar-top">
              <Link
                to="/"
                onClick={leave}
                className="cmd-btn"
                aria-label="Accueil Skouar"
                title="Accueil Skouar — retour au lanceur (les sauvegardes en attente sont enregistrées)"
              >
                <House size={20} aria-hidden />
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
                <Search size={19} aria-hidden />
              </button>
            </div>
            <div className="cmdbar-bottom">
              <button
                ref={exportBtnRef}
                type="button"
                className={`cmd-btn${panel === 'export' ? ' active' : ''}`}
                aria-label={PANEL_LABEL.export}
                aria-expanded={panel === 'export'}
                title={PANEL_LABEL.export}
                onClick={() => toggleCmd('export')}
              >
                <Archive size={20} aria-hidden />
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
                <LifeBuoy size={20} aria-hidden />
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
                <SlidersHorizontal size={20} aria-hidden />
              </button>
            </div>
          </nav>
          {panel && panel !== 'settings' && (
            <div
              className={`cmdpanel${panel === 'search' ? '' : ' cmdpanel-bottom'}`}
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
                  <h3 className="cmd-panel-title">Sauvegarder les données</h3>
                  {Object.hasOwn(APP_DB_MAP, appId) && (
                    <button type="button" className="cmd-item" onClick={() => { closeCmd(); void saveData(appId) }}>
                      Sauvegarder les données de {appName}
                    </button>
                  )}
                  <button type="button" className="cmd-item" onClick={() => { closeCmd(); void saveData() }}>
                    Sauvegarder toutes les données de Skouar
                  </button>
                  <p className="cmd-hint">Archives ZIP restaurables depuis Réglages → Général.</p>
                  {!!commands?.backups?.length && <details className="cmd-backup-formats">
                    <summary>Autres formats de sauvegarde de {appName}</summary>
                    {commands.backups.map((action) => (
                      <button key={action.id} type="button" className="cmd-item" onClick={async () => {
                        closeCmd()
                        try { await action.run() } catch { notify('Export impossible') }
                      }}>
                        <span>{action.label}</span>
                        {action.hint && <span className="cmd-item-hint">{action.hint}</span>}
                      </button>
                    ))}
                  </details>}
                </>
              )}
              {panel === 'help' && (
                <>
                  <h3 className="cmd-panel-title">Aide — {appName}</h3>
                  {(commands?.help ?? []).length === 0 && (
                    <p className="cmd-empty">L'aide de cette appli arrive avec le raccordement de la barre commune.</p>
                  )}
                  <HelpList sections={[...(commands?.help ?? []), COMMON_HELP]} />
                </>
              )}
              <button type="button" className="cmd-item cmd-close" aria-label="Fermer le panneau" onClick={closeCmd}>
                ✕ Fermer
              </button>
            </div>
          )}
          {panel === 'settings' && (
            <SettingsDialog docked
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
          <header className="blocs-app-header">
              <Link to={`/app/${appId}`} onClick={leave} className="blocs-app-brand" title={`${appName} — ouvrir la première page de l’appli`}>
                <img className="blocs-app-logo" src={appMeta?.logo ?? logo} alt="" />
                <span className="blocs-app-name">{appName}</span>
              </Link>
            {contextTitle && <span className="blocs-context-title">{contextTitle}</span>}
          <div className="blocs-topright">
            {(sidebar || sidebarStart) && <button type="button" className="blocs-io blocs-mobile-sidebar" data-pop="app-sidebar"
              ref={sidebarTrigger} aria-expanded={sidebarOpen} aria-controls="app-sidebar" aria-label="Menu de l’application"
              onClick={() => setSidebarOpen((open) => !open)}>
              <PanelLeft size={18} aria-hidden />
            </button>}
            <ThemeButton iconOnly />
          </div>
          </header>
          {beforeSidebar}
          <aside id="app-sidebar" data-pop="app-sidebar" className={`blocs-sidebar${sidebarClass ? ` ${sidebarClass}` : ''}${sidebarOpen ? ' sidebar-open' : ''}`}>
            {sidebarStart && <div className="app-sidebar-start" role="group" aria-label="Actions principales">
              {sidebarStart.home && <button type="button" className="app-sidebar-link"
                aria-label={sidebarStart.home.ariaLabel}
                aria-current={sidebarStart.home.current ? 'page' : undefined}
                onClick={sidebarStart.home.onClick}>Accueil</button>}
              {sidebarStart.create}
              {sidebarStart.import}
            </div>}
            {sidebar}
            <div className="blocs-sidebar-foot">{footExtra}</div>
          </aside>
          <SidebarResizer sideW={sideW} onChange={setSideW} />
        </>
      )}
      <main className={mainClass + ' blocs-work-area'} ref={mainRef}>
        {!!commands?.contentExports?.length && (
          <div className="app-content-actions" aria-label="Actions du contenu">
            <ContentExportMenu actions={commands.contentExports} />
          </div>
        )}
        {children}
      </main>
      {!hideChrome && status && <footer className="blocs-status">{status}</footer>}
    </div>
  )
}
