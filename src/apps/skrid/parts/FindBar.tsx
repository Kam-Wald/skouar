export interface FindHit {
  id: string
  title: string
  count: number
}

interface Props {
  scope: 'page' | 'book'
  setScope: (s: 'page' | 'book') => void
  findQ: string
  setFindQ: (q: string) => void
  repl: string
  setRepl: (r: string) => void
  optAa: boolean
  setOptAa: (b: boolean) => void
  optWord: boolean
  setOptWord: (b: boolean) => void
  bookTotal: number
  findCount: number
  findIdx: number
  bookHits: FindHit[]
  findGo: (dir: -1 | 1) => void
  doReplace: (all: boolean) => void
  closeFind: () => void
  goBookHit: (id: string) => void
}

export default function FindBar({ scope, setScope, findQ, setFindQ, repl, setRepl, optAa, setOptAa, optWord, setOptWord, bookTotal, findCount, findIdx, bookHits, findGo, doReplace, closeFind, goBookHit }: Props): JSX.Element {
  return (
    <>
      <div className="skrid-find" role="dialog" aria-label="Rechercher dans la page">
        <select className="skrid-select" aria-label="Étendue de la recherche" value={scope} onChange={(e) => setScope(e.target.value as 'page' | 'book')}>
          <option value="page">Cette page</option>
          <option value="book">Tout le livre</option>
        </select>
        <input className="skrid-input" aria-label="Rechercher" autoFocus placeholder="Rechercher…" value={findQ} onChange={(e) => setFindQ(e.target.value)} />
        <input className="skrid-input" aria-label="Remplacer par" placeholder="Remplacer par…" value={repl} onChange={(e) => setRepl(e.target.value)} />
        <label className="skrid-check">
          <input type="checkbox" aria-label="Respecter la casse" checked={optAa} onChange={(e) => setOptAa(e.target.checked)} />
          Aa
        </label>
        <label className="skrid-check">
          <input type="checkbox" aria-label="Mot entier" checked={optWord} onChange={(e) => setOptWord(e.target.checked)} />
          Mot entier
        </label>
        <span className="skrid-find-count" aria-live="polite">
          {scope === 'book' ? (bookTotal > 0 ? `${bookTotal} dans le livre` : '0') : findCount > 0 ? `${Math.min(findIdx + 1, findCount)}/${findCount}` : '0'}
        </span>
        <button type="button" className="skrid-mini" aria-label="Occurrence précédente" onClick={() => findGo(-1)}>
          ↑
        </button>
        <button type="button" className="skrid-mini" aria-label="Occurrence suivante" onClick={() => findGo(1)}>
          ↓
        </button>
        <button type="button" className="skrid-btn" onClick={() => doReplace(false)}>
          Remplacer
        </button>
        <button type="button" className="skrid-btn" onClick={() => doReplace(true)}>
          Tout remplacer
        </button>
        <button type="button" className="skrid-mini" aria-label="Fermer la recherche" onClick={closeFind}>
          ✕
        </button>
      </div>
      {scope === 'book' && findQ.trim() && (
        <div className="skrid-find-book">
          {bookHits.length === 0 && <p className="skrid-hint">Aucune occurrence dans le livre.</p>}
          {bookHits.map((h) => (
            <button key={h.id} type="button" className="skrid-find-hit" aria-label={`Ouvrir ${h.title} (${h.count} occurrence${h.count > 1 ? 's' : ''})`} onClick={() => goBookHit(h.id)}>
              {h.title} · {h.count}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
