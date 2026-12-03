import { useDismiss } from '../useDismiss'
import { useCallback, useEffect, useMemo, useState } from 'react'
import '../../styles/16-diagnostic.css'
import { notify } from '../notify'
import { collectAll, deviceMeta } from './collectors'
import { categorySeverity, STATUS_LABELS, synthese, type DiagCategory, type GuidedResult, type Severity } from './model'
import { buildReportText, reportFileName, sanitizeDescription } from './report'
import GuidedTest, { GUIDED_TESTS } from './GuidedTests'

const SEV_LABEL: Record<Severity, string> = { ok: 'OK', info: 'Info', warn: 'À vérifier', ko: 'Action requise' }

function Badge({ status }: { status: Severity | DiagCategory['lines'][number]['status'] }): JSX.Element {
  const label = status in STATUS_LABELS ? STATUS_LABELS[status as keyof typeof STATUS_LABELS] : SEV_LABEL[status as Severity]
  return <span className={`diag-badge sev-${status}`}>{label}</span>
}

export default function DiagnosticPanel(): JSX.Element {
  const [categories, setCategories] = useState<DiagCategory[] | null>(null)
  const [lastCheck, setLastCheck] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [activeTest, setActiveTest] = useState<string | null>(null)
  useDismiss('diag-problem', menuOpen, (reason) => {
    if (reason === 'outside') {
      setMenuOpen(false)
      setActiveTest(null)
    }
  })
  const [guided, setGuided] = useState<GuidedResult[]>([])
  const [exportOpen, setExportOpen] = useState(false)
  const [desc, setDesc] = useState('')
  const [selCats, setSelCats] = useState<string[] | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    setRefreshing(true)
    try {
      const cats = await collectAll()
      setCategories(cats)
      setLastCheck(Date.now())
      setSelCats((s) => s ?? cats.map((c) => c.id))
    } catch {
      notify('Certaines lectures ont échoué — résultats partiels affichés')
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const syn = useMemo(() => (categories ? synthese(categories) : null), [categories])
  const selected = useMemo(() => (categories && selCats ? categories.filter((c) => selCats.includes(c.id)) : []), [categories, selCats])

  const toggleCat = useCallback((id: string): void => {
    setSelCats((s) => ((s ?? []).includes(id) ? (s ?? []).filter((x) => x !== id) : [...(s ?? []), id]))
  }, [])

  const reportText = useMemo(() => {
    if (!categories) return ''
    return buildReportText({
      description: sanitizeDescription(desc),
      categories,
      selectedCategoryIds: (selCats ?? []).filter((id) => categories.some((c) => c.id === id)),
      guided: (selCats ?? []).includes('guided') ? guided : [],
      meta: deviceMeta()
    })
  }, [categories, desc, selCats, guided])

  const onGuidedResult = useCallback((r: GuidedResult): void => {
    setGuided((g) => [...g.filter((x) => x.testId !== r.testId), r])
  }, [])

  const copyReport = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(reportText)
      notify('Fiche copiée dans le presse-papiers')
    } catch {
      notify('Copie impossible — le texte reste sélectionnable ci-dessous')
    }
  }

  const downloadReport = (): void => {
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = reportFileName()
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    notify('Fiche téléchargée (.txt)')
  }

  return (
    <div className="diag-panel">
      <div className="diag-head">
        <div className="diag-actions">
          <button type="button" className="db-btn" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? 'Actualisation…' : '🔄 Actualiser'}
          </button>
          <button type="button" className="db-btn" data-pop="diag-problem" onClick={() => { setMenuOpen((v) => !v); setActiveTest(null) }} aria-expanded={menuOpen}>
            🧭 Choisir un problème
          </button>
          <button type="button" className="db-btn" onClick={() => setExportOpen(true)} disabled={!categories}>
            📋 Exporter une fiche
          </button>
        </div>
        <p className="diag-last" role="status">
          {lastCheck ? `Dernier contrôle : ${new Date(lastCheck).toLocaleTimeString('fr-FR')}` : 'Contrôle en cours…'}
          {syn && <strong className={`diag-syn sev-${syn.severity}`}> — {syn.text}</strong>}
        </p>
      </div>

      {menuOpen && (
        <div className="diag-menu" data-pop="diag-problem" role="dialog" aria-label="Choisir un problème" onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            setMenuOpen(false)
            setActiveTest(null)
          }
        }}>
          <h4>Quel est le symptôme ?</h4>
          <ul>
            {GUIDED_TESTS.map((t) => (
              <li key={t.id}>
                <button type="button" className="db-btn diag-menu-item" onClick={() => setActiveTest(t.id)}>
                  {t.symptom}
                </button>
              </li>
            ))}
          </ul>
          {activeTest && (
            <GuidedTest testId={activeTest} onResult={onGuidedResult} onClose={() => setActiveTest(null)} />
          )}
          <button type="button" className="db-btn" onClick={() => { setMenuOpen(false); setActiveTest(null) }}>Fermer</button>
        </div>
      )}

      {guided.length > 0 && (
        <section className="diag-cat" aria-label="Tests guidés exécutés">
          <h4>🧪 Tests guidés ({guided.length})</h4>
          <ul className="diag-lines">
            {guided.map((g) => (
              <li key={g.testId} className="diag-line">
                <span className="diag-line-main"><strong>{g.label}</strong> — {g.value ?? STATUS_LABELS[g.status]}</span>
                <Badge status={g.status} />
                {g.detail && <span className="diag-detail">{g.detail}</span>}
                <span className="diag-when">le {new Date(g.ranAt).toLocaleString('fr-FR')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!categories && <p className="diag-hint">Chargement des mesures…</p>}
      <div className="diag-grid">
        {categories?.map((c) => (
          <details key={c.id} className="diag-cat" open>
            <summary>
              <span aria-hidden>{c.icon}</span> <strong>{c.title}</strong> <Badge status={categorySeverity(c)} />
            </summary>
            <ul className="diag-lines">
              {c.lines.map((l) => (
                <li key={l.id} className="diag-line">
                  <span className="diag-line-main">
                    <strong>{l.label}</strong>
                    {l.value && <span className="diag-value">{l.value}{l.estimated ? ' (estimé)' : ''}</span>}
                  </span>
                  <Badge status={l.status} />
                  {l.detail && <span className="diag-detail">{l.detail}</span>}
                  {l.action && <span className="diag-action">👉 {l.action}</span>}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      {exportOpen && categories && selCats && (
        <div className="settings-modal diag-export" role="dialog" aria-modal="true" aria-label="Aperçu de la fiche d’assistance">
          <div className="settings-head">
            <strong>📋 Aperçu de la fiche d’assistance</strong>
            <button className="db-btn" aria-label="Fermer l’aperçu" onClick={() => setExportOpen(false)}>✕</button>
          </div>
          <div className="diag-export-body">
            <label className="settings-field">
              <span>Décris ton problème (libre, modifiable)</span>
              <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex. : la conversion d’un PNG en WebP échoue depuis hier…" />
            </label>
            <fieldset className="diag-cats-pick">
              <legend>Catégories à inclure</legend>
              {categories.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={selCats.includes(c.id)} onChange={() => toggleCat(c.id)} />
                  {c.icon} {c.title}
                </label>
              ))}
              <label>
                <input type="checkbox" checked={selCats.includes('guided')} onChange={() => toggleCat('guided')} disabled={guided.length === 0} />
                🧪 Tests guidés exécutés ({guided.length})
              </label>
            </fieldset>
            <pre className="diag-report-preview" aria-label="Aperçu du texte de la fiche">{reportText}</pre>
            <div className="diag-actions">
              <button type="button" className="db-btn" onClick={() => void copyReport()}>📋 Copier le texte</button>
              <button type="button" className="db-btn" onClick={downloadReport}>⬇️ Télécharger (.txt)</button>
              <button type="button" className="db-btn" onClick={() => window.print()}>🖨️ Imprimer / Enregistrer en PDF</button>
            </div>
            <p className="diag-hint">Généré localement : aucun envoi automatique, aucune copie de tes projets. La fiche exclut les identifiants de périphériques, noms de fichiers et contenus de documents.</p>
          </div>
        </div>
      )}
    </div>
  )
}
