import { useEffect, useState } from 'react'
import AppShell, { AppSkeleton } from '../../shared/AppShell'
import { snapshotBeforeImport } from '../../shared/backup'
import { newBlock, newPage, migrateLegacy, openWorkspace, selectPage, type LegacyWorkspace } from './store'
import type { Page } from './types'
import { usePageSave } from './usePageSave'
import '../../styles/14-karneto.css'

type Workspace = Awaited<ReturnType<typeof openWorkspace>>
const LOGO = `${import.meta.env.BASE_URL}app-icons/calepin.svg`
const HELP = [{ title: 'Pages', items: [{ keys: 'Tab', label: 'Parcourir les commandes' }, { keys: 'Entrée', label: 'Ajouter un bloc depuis un paragraphe' }] }]

function pageRows(pages: Page[]) {
  const byParent = new Map<string | null, Page[]>()
  const ids = new Set(pages.map((page) => page.id))
  for (const page of pages) {
    const parent = page.parentId && ids.has(page.parentId) ? page.parentId : null
    const siblings = byParent.get(parent) ?? []
    siblings.push(page)
    byParent.set(parent, siblings)
  }
  const seen = new Set<string>()
  const rows: { page: Page; depth: number }[] = []
  const visit = (page: Page, depth: number) => {
    if (seen.has(page.id)) return
    seen.add(page.id)
    rows.push({ page, depth })
    for (const child of byParent.get(page.id) ?? []) visit(child, depth + 1)
  }
  for (const page of byParent.get(null) ?? []) visit(page, 0)
  for (const page of pages) visit(page, 0)
  return rows
}

function asText(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html.replace(/<br\s*\/?\s*>/gi, '\n')
  const text = template.content.textContent ?? ''
  return text.replace(/\u00a0/g, ' ')
}

function escapeText(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br>')
}

export default function KarnetoApp() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [backupReady, setBackupReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const { queue, flush, status, savedAt } = usePageSave()

  useEffect(() => {
    let alive = true
    void openWorkspace().then((data) => {
      if (alive) setWorkspace(data)
    }).catch(() => {
      if (alive) setError('Lecture de Karneto impossible. Réessaie pour rouvrir tes données.')
    })
    return () => { alive = false }
  }, [loadAttempt])

  const migrate = async (recovery: LegacyWorkspace) => {
    setBusy(true)
    setError('')
    try {
      if (!(await flush())) return
      if (!backupReady && await snapshotBeforeImport() === 'download') {
        setBackupReady(true)
        return
      }
      await migrateLegacy(recovery, Boolean(workspace?.pages.length))
      setWorkspace(await openWorkspace())
      setBackupReady(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Migration de Karneto impossible.')
    } finally {
      setBusy(false)
    }
  }

  const live = (workspace?.pages ?? []).filter((page) => !page.deletedAt)
  const current = live.find((page) => page.id === workspace?.currentId) ?? live[0]
  const canEdit = workspace && (!workspace.recovery || live.length > 0)

  const update = (page: Page) => {
    const next = { ...page, updatedAt: Date.now() }
    queue(next)
    setWorkspace((previous) => previous && {
      ...previous,
      pages: previous.pages.map((item) => item.id === next.id ? next : item)
    })
  }

  const choose = async (id: string) => {
    if (!(await flush())) return
    try {
      await selectPage(id)
      setWorkspace((previous) => previous && { ...previous, currentId: id })
    } catch {
      setError('Impossible de mémoriser la page sélectionnée.')
    }
  }

  const create = async () => {
    if (!canEdit || !(await flush())) return
    const page = newPage()
    queue(page)
    setWorkspace((previous) => previous && { ...previous, pages: [...previous.pages, page], currentId: page.id })
    await choose(page.id)
  }

  if (!workspace && !error) return <AppSkeleton />

  return (
    <AppShell
      appId="karneto"
      appName="Karneto"
      logo={LOGO}
      onLeave={flush}
      mainClass="blocs-main kn-main"
      commands={{
        search: [{ id: 'pages', label: 'Dans les titres de Karneto', run: setQuery }],
        help: HELP
      }}
      sidebar={
        <nav className="kn-pages" aria-label="Pages de Karneto">
          <button type="button" className="db-btn" disabled={!canEdit} onClick={() => void create()}>Nouvelle page</button>
          {pageRows(live).filter(({ page }) => page.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(({ page, depth }) => (
            <button type="button" key={page.id} className="db-btn"
              aria-current={page.id === current?.id ? 'page' : undefined}
              style={{ marginInlineStart: Math.min(depth, 8) * 12 }}
              onClick={() => void choose(page.id)}>
              {page.title.trim() || 'Sans titre'}
            </button>
          ))}
        </nav>
      }
    >
      {error && <div role="alert" className="kn-message">
        {error}
        {!workspace && <button type="button" className="db-btn" onClick={() => { setError(''); setLoadAttempt((n) => n + 1) }}>Réessayer</button>}
      </div>}
      {workspace?.recovery && <section className="kn-message" aria-label="Récupération de l’ancien Karneto">
        <h2>Un espace Karneto v1 est disponible</h2>
        <p>{workspace.recovery.state.pages.length} page(s) détectée(s).</p>
        {workspace.pages.length > 0 && <p>Les pages historiques seront ajoutées à ton espace actuel si leurs identifiants sont distincts.</p>}
        <button type="button" className="db-btn" disabled={busy} onClick={() => void migrate(workspace.recovery!)}>
          {backupReady ? 'J’ai le ZIP de secours, récupérer mes pages' : 'Créer une sauvegarde et récupérer mes pages'}
        </button>
      </section>}
      {current && <article className="kn-page" key={current.id}>
        <input className="kn-title" aria-label="Titre de la page" value={current.title} onChange={(event) => update({ ...current, title: event.target.value })} />
        {current.blocks.map((block, index) => {
          if (!['paragraph', 'h1', 'h2', 'h3', 'h4', 'quote', 'bullet', 'numbered'].includes(block.type)) {
            return <p className="kn-placeholder" key={block.id}>Bloc conservé · {block.type}</p>
          }
          return <textarea key={block.id} className="kn-block" aria-label={`Bloc ${index + 1}`} rows={1}
            value={asText(block.text)}
            onChange={(event) => update({ ...current, blocks: current.blocks.map((item) => item.id === block.id ? { ...item, text: escapeText(event.target.value) } : item) })}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              const next = newBlock()
              const blocks = [...current.blocks]
              blocks.splice(index + 1, 0, next)
              update({ ...current, blocks })
              const editor = event.currentTarget.parentElement
              requestAnimationFrame(() => editor?.querySelector<HTMLTextAreaElement>(`[aria-label="Bloc ${index + 2}"]`)?.focus())
            }}
          />
        })}
        <button type="button" className="db-btn" onClick={() => update({ ...current, blocks: [...current.blocks, newBlock()] })}>Ajouter un paragraphe</button>
        <p role="status" className="kn-status">
          {status === 'saving' ? 'Enregistrement…' : status === 'error' ? 'Échec de l’enregistrement' : savedAt ? `Sauvegardé à ${new Date(savedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </p>
        {status === 'error' && <button type="button" className="db-btn" onClick={() => void flush()}>Réessayer</button>}
      </article>}
      {!current && canEdit && <div className="kn-page">
        <h1>Karneto</h1>
        <p>Crée une page pour commencer à écrire.</p>
        <button type="button" className="db-btn" onClick={() => void create()}>Créer une page</button>
      </div>}
    </AppShell>
  )
}
