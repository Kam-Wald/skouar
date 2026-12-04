import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { notify } from '../../shared/notify'
import { useDismiss } from '../../shared/useDismiss'
import { loadDoc } from './pdf'
import { cacheFromItems, type TItem } from './search'
import { deleteOcrOf, listOcrOf, saveOcrRows, setOcrGlobalSearch, type MargeDoc, type MargeOcrRow } from './store'
import { OCR_ASSETS, docSignature, ocrStatus, prepareOcr, removeOcrResources, runOcr, pageHasText, type OcrStatus } from './ocr'

interface Props {
  doc: MargeDoc
  numPages: number
  onJumpToPage: (page: number) => void
  onClose: () => void
}

type Phase = 'idle' | 'preparing' | 'ready' | 'running' | 'done'

export default function OcrPanel({ doc, numPages, onJumpToPage, onClose }: Props): JSX.Element {
  const [status, setStatus] = useState<OcrStatus>('missing')
  const [phase, setPhase] = useState<Phase>('idle')
  const [prep, setPrep] = useState<{ done: number; total: number; name: string } | null>(null)
  const [pagesWithoutText, setPagesWithoutText] = useState<number[]>([])
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set())
  const [progress, setProgress] = useState<{ done: number; total: number; page: number } | null>(null)
  const [results, setResults] = useState<Map<number, string>>(new Map())
  const [conserved, setConserved] = useState<MargeOcrRow[]>([])
  const [keep, setKeep] = useState(true)
  const [globalSearch, setGlobalSearch] = useState(false)
  const [q, setQ] = useState('')
  const abortRef = useRef({ value: false })
  useDismiss('marge-ocr', true, onClose)

  const refreshStatus = useCallback(async (): Promise<void> => {
    setStatus(await ocrStatus())
  }, [])

  useEffect(() => {
    void refreshStatus()
    void listOcrOf(doc.id).then((rows) => {
      setConserved(rows)
      if (rows.some((r) => r.inGlobalSearch)) setGlobalSearch(true)
    })
    let alive = true
    void doc.data.arrayBuffer().then(async (buf) => {
      try {
        const d = await loadDoc(buf)
        if (!alive) {
          await d.destroy()
          return
        }
        const missing: number[] = []
        for (let p = 1; p <= d.numPages; p++) {
          const pg = await d.getPage(p)
          const tc = await pg.getTextContent()
          if (!pageHasText(cacheFromItems(tc.items as unknown as TItem[]))) missing.push(p)
        }
        await d.destroy()
        if (alive) {
          setPagesWithoutText(missing)
          setSelectedPages(new Set(missing))
        }
      } catch {
        if (alive) notify('Lecture du PDF impossible pour l’aperçu des pages à traiter')
      }
    })
    return () => {
      alive = false
    }
  }, [doc, refreshStatus])

  const totalText = useMemo(() => {
    const all = new Map<number, string>()
    for (const r of conserved) if (r.docSig === docSignature({ updatedAt: doc.updatedAt, size: doc.data.size })) all.set(r.page, r.text)
    for (const [p, t] of results) all.set(p, t)
    return all
  }, [conserved, results, doc])

  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return [] as { page: number; excerpt: string }[]
    const out: { page: number; excerpt: string }[] = []
    for (const [p, text] of totalText) {
      const t = text.toLowerCase()
      let i = t.indexOf(needle)
      while (i !== -1 && out.length < 50) {
        out.push({ page: p, excerpt: text.slice(Math.max(0, i - 40), i + needle.length + 40).replace(/\s+/g, ' ').trim() })
        i = t.indexOf(needle, i + 1)
      }
    }
    return out
  }, [q, totalText])

  const onPrepare = async (): Promise<void> => {
    setPhase('preparing')
    setPrep({ done: 0, total: OCR_ASSETS.length, name: '' })
    try {
      const r = await prepareOcr((done, total, name) => setPrep({ done, total, name }))
      await refreshStatus()
      if (r.ok) {
        setPhase('ready')
        notify(`OCR prêt hors ligne (${Math.round(r.bytes / 1048576)} Mo mis en cache)`)
      } else {
        setPhase('idle')
        notify('Préparation incomplète — réessaie (le navigateur a peut-être évincé le cache)')
      }
    } catch (e) {
      setPhase('idle')
      notify(e instanceof Error ? e.message : 'Préparation OCR impossible')
    }
  }

  const onRemove = async (): Promise<void> => {
    await removeOcrResources()
    await refreshStatus()
    setPhase('idle')
    notify('Ressources OCR retirées du cache')
  }

  const onRun = async (): Promise<void> => {
    const pages = [...selectedPages].sort((a, b) => a - b)
    if (!pages.length) {
      notify('Choisis au moins une page')
      return
    }
    abortRef.current.value = false
    setPhase('running')
    setProgress({ done: 0, total: pages.length, page: pages[0] })
    try {
      const buf = await doc.data.arrayBuffer()
      const res = await runOcr(buf, {
        pages,
        aborted: abortRef.current,
        onProgress: (done, total, page) => setProgress({ done, total, page })
      })
      setResults(res)
      setPhase('done')
      if (keep) {
        const sig = docSignature({ updatedAt: doc.updatedAt, size: doc.data.size })
        const rows: MargeOcrRow[] = [...res.entries()].map(([page, text]) => ({
          id: `${doc.id}:${page}`,
          docId: doc.id,
          page,
          text,
          docSig: sig,
          at: Date.now(),
          inGlobalSearch: globalSearch
        }))
        await saveOcrRows(rows)
        const kept = await listOcrOf(doc.id)
        setConserved(kept)
        notify(`${res.size} page(s) reconnue(s) et conservée(s) dans Marge`)
      } else {
        notify(`${res.size} page(s) reconnue(s) — conservées en session uniquement`)
      }
    } catch (e) {
      setPhase('done')
      notify(e instanceof Error ? `OCR interrompue : ${e.message}` : 'OCR interrompue')
    }
  }

  const onToggleGlobal = async (v: boolean): Promise<void> => {
    setGlobalSearch(v)
    await setOcrGlobalSearch(doc.id, v)
    setConserved(await listOcrOf(doc.id))
    notify(v ? 'Texte reconnu inclus dans la recherche générale Skouar' : 'Texte reconnu retiré de la recherche générale')
  }

  const onDeleteKept = async (): Promise<void> => {
    await deleteOcrOf(doc.id)
    setConserved([])
    setGlobalSearch(false)
    notify('Texte reconnu supprimé de Marge')
  }

  const statusLabel: Record<OcrStatus, string> = {
    ready: 'Prêt hors ligne',
    partial: 'Préparation partielle',
    missing: 'À préparer'
  }

  return (
    <div className="marge-ocr" data-pop="marge-ocr" role="dialog" aria-label="Reconnaître le texte (OCR local)">
      <div className="marge-ocr-head">
        <strong>🔤 Reconnaître le texte</strong>
        <button type="button" className="db-btn" aria-label="Fermer l’OCR" onClick={onClose}>
          ✕
        </button>
      </div>
      <p className="marge-ocr-status" data-state={status}>
        Moteur OCR (français) : <strong>{statusLabel[status]}</strong> — {Math.round(OCR_ASSETS.reduce((a, x) => a + x.approx, 0) / 1048576)} Mo à télécharger, 100 % local.
      </p>
      <div className="marge-ocr-actions">
        {phase !== 'preparing' && (
          <button type="button" className="db-btn" onClick={() => void onPrepare()} disabled={phase === 'running'}>
            ⬇ Préparer l’OCR hors ligne
          </button>
        )}
        {phase === 'preparing' && prep && (
          <span role="status">
            Téléchargement… {prep.done}/{prep.total} {prep.name}
          </span>
        )}
        {status !== 'missing' && (
          <button type="button" className="db-btn" onClick={() => void onRemove()} disabled={phase === 'running' || phase === 'preparing'}>
            Retirer les ressources OCR
          </button>
        )}
      </div>
      {pagesWithoutText.length > 0 && phase !== 'running' && (
        <fieldset className="marge-ocr-pages">
          <legend>{pagesWithoutText.length} page(s) sans couche texte — à traiter :</legend>
          {pagesWithoutText.map((p) => (
            <label key={p} className="marge-ocr-page">
              <input
                type="checkbox"
                checked={selectedPages.has(p)}
                aria-label={`Page ${p}`}
                onChange={(e) => setSelectedPages((s) => { const n = new Set(s); if (e.target.checked) n.add(p); else n.delete(p); return n })}
              />
              page {p}
            </label>
          ))}
        </fieldset>
      )}
      {pagesWithoutText.length === 0 && phase === 'idle' && <p className="marge-ocr-status">Toutes les pages ont déjà une couche de texte exploitable.</p>}
      <div className="marge-ocr-actions">
        {phase !== 'running' && (
          <button type="button" className="db-btn primary" onClick={() => void onRun()} disabled={status !== 'ready' || selectedPages.size === 0}>
            Reconnaître {selectedPages.size > 0 ? `${selectedPages.size} page(s)` : ''}
          </button>
        )}
        {phase === 'running' && (
          <>
            <span role="status">
              Page {progress?.page ?? '…'} — {progress?.done ?? 0}/{progress?.total ?? 0}
            </span>
            <button type="button" className="db-btn" onClick={() => { abortRef.current.value = true }}>
              Annuler
            </button>
          </>
        )}
      </div>
      {phase !== 'running' && (
        <label className="marge-ocr-keep">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          Conserver le texte reconnu dans Marge (associé à cette version du document)
        </label>
      )}
      {conserved.length > 0 && (
        <div className="marge-ocr-kept">
          <p>
            {conserved.length} page(s) conservée(s) — invalide(s) si le document change.
          </p>
          <label className="marge-ocr-keep">
            <input type="checkbox" checked={globalSearch} onChange={(e) => void onToggleGlobal(e.target.checked)} />
            Inclure dans la recherche générale Skouar
          </label>
          <button type="button" className="db-btn danger" onClick={() => void onDeleteKept()}>
            Supprimer le texte reconnu
          </button>
        </div>
      )}
      {totalText.size > 0 && (
        <>
          <input className="marge-ocr-q" type="search" aria-label="Rechercher dans le texte reconnu" placeholder="Rechercher dans le texte reconnu…" value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim() && (
            <ul className="marge-ocr-matches" aria-label="Occurrences trouvées">
              {matches.map((m, i) => (
                <li key={i}>
                  <button type="button" className="marge-ocr-match" onClick={() => onJumpToPage(m.page)}>
                    page {m.page} — …{m.excerpt}…
                  </button>
                </li>
              ))}
              {matches.length === 0 && <li>Aucune occurrence.</li>}
            </ul>
          )}
          <p className="marge-ocr-status">
            {totalText.size} page(s) avec texte reconnu — {totalText.size > 0 ? [...totalText.values()].reduce((a, t) => a + t.length, 0) : 0} caractères. Le PDF source reste intact.
          </p>
        </>
      )}
    </div>
  )
}
