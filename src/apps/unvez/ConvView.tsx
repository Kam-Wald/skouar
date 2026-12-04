import { useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, Bookmark, Copy } from 'lucide-react'
import { onCmd } from '../../shared/cmdbar'
import { notify } from '../../shared/notify'
import { allUnits, families, findFamily, findUnit } from './units'
import { allConversions, factorLabel, formatFR, fromBase, parseAmount, parseDuration, toBase } from './logic'
import type { UnvezSettings } from './store'

interface Props {
  settings: UnvezSettings
  onSettings: (patch: Partial<UnvezSettings>) => void
  seed: { family: string; from: string; to: string; value: string } | null
  onSaveMemo: (p: { familyId: string; fromUnit: string; toUnit: string; input: string; result: string }) => void
}

export default function ConvView({ settings, onSettings, seed, onSaveMemo }: Props) {
  const fams = useMemo(() => families(settings.cook), [settings.cook])
  const [familyId, setFamilyId] = useState(() => settings.lastFamily ?? 'distance')
  const fam = findFamily(familyId, settings.cook) ?? fams[0]
  const [fromId, setFromId] = useState(() => settings.lastFrom ?? fam.units[0].id)
  const [toId, setToId] = useState(() => settings.lastTo ?? fam.units[1]?.id ?? fam.units[0].id)
  const [aText, setAText] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [query, setQuery] = useState('')

  // Barre commune (lot 4) : la recherche de la barre pilote le champ de cette vue
  useEffect(() => {
    return onCmd<{ type: string; view?: string; q?: string }>('unvez', (d) => {
      if (d?.type === 'search' && d.view === 'conv') {
        setQuery(d.q ?? '')
      }
    })
  })

  const from = findUnit(fam, fromId) ?? fam.units[0]
  const to = findUnit(fam, toId) ?? fam.units[0]
  const decimals = settings.decimals
  const fmt = (v: number | null): string => (v === null ? '' : formatFR(v, decimals))

  useEffect(() => {
    if (settings.lastFamily !== fam.id || settings.lastFrom !== from.id || settings.lastTo !== to.id) {
      onSettings({ lastFamily: fam.id, lastFrom: from.id, lastTo: to.id })
    }
  }, [fam.id, from.id, to.id, settings.lastFamily, settings.lastFrom, settings.lastTo, onSettings])

  useEffect(() => {
    if (!seed) return
    const sf = findFamily(seed.family, settings.cook)
    if (!sf) return
    const su = findUnit(sf, seed.from)
    if (!su) return
    setFamilyId(sf.id)
    setFromId(su.id)
    setToId(findUnit(sf, seed.to)?.id ?? sf.units.find((u) => u.id !== su.id)?.id ?? su.id)
    setAText(seed.value)
  }, [seed, settings.cook])

  const amount = parseAmount(aText)
  const base = amount !== null ? toBase(fam, from, amount)
    : fam.special === 'duration' && /[a-zà-ÿ:]/i.test(aText) ? parseDuration(aText) : null
  const converted = base === null ? null : fromBase(fam, to, base)
  const bText = fmt(converted)

  const swap = (): void => {
    setFromId(to.id)
    setToId(from.id)
    if (converted !== null && Number.isFinite(converted)) setAText(String(converted))
  }

  const pickFamily = (fid: string): void => {
    const f = findFamily(fid, settings.cook)
    if (!f) return
    setFamilyId(fid)
    setFromId(f.units[0].id)
    setToId(f.units[1]?.id ?? f.units[0].id)
  }

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return allUnits(settings.cook)
      .filter(({ unit }) => `${unit.label} ${unit.symbol} ${unit.id}`.toLowerCase().includes(q))
      .slice(0, 8)
  }, [query, settings.cook])

  const rows = base === null ? [] : allConversions(fam, base)

  const copyResult = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(bText)
      notify('Résultat copié')
    } catch {
      notify('Copie impossible')
    }
  }

  return (
    <section className="unvez-view unvez-conv" aria-labelledby="unvez-conv-title">
      <h1 id="unvez-conv-title" className="unvez-tool-title">Conversion d’unités</h1>
      <label className="conv-top">
        Type de mesure
        <select aria-label="Famille d'unités" value={fam.id} onChange={(e) => pickFamily(e.target.value)}>
          {fams.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </label>
      {results.length > 0 && (
        <ul className="conv-results">
          {results.map(({ fam: rf, unit }) => (
            <li key={`${rf.id}:${unit.id}`}>
              <button
                type="button"
                onClick={() => {
                  setFamilyId(rf.id)
                  setFromId(unit.id)
                  const f = findFamily(rf.id, settings.cook)
                  setToId(f?.units.find((u) => u.id !== unit.id)?.id ?? unit.id)
                  setQuery('')
                }}
              >
                {unit.label} ({unit.symbol}) — {rf.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="conv-pair">
        <label className="conv-label" htmlFor="unvez-source">Valeur de départ</label>
        <input id="unvez-source" aria-label="Valeur source" inputMode="decimal" value={aText} placeholder="0" onChange={(e) => setAText(e.target.value)} />
        <select id="unvez-source-unit" aria-label="Unité source" value={from.id} onChange={(e) => setFromId(e.target.value)}>
          {fam.units.map((u) => (
            <option key={u.id} value={u.id}>{u.label} ({u.symbol})</option>
          ))}
        </select>
        <button type="button" className="conv-swap" aria-label="Échanger source et cible" title="Inverser les unités" onClick={swap}>
          <ArrowDownUp size={19} aria-hidden />
        </button>
        <label className="conv-label" htmlFor="unvez-result">Résultat</label>
        <div className="conv-output">
          <input id="unvez-result" aria-label="Valeur convertie" value={bText} placeholder="—" readOnly />
          <button type="button" className="conv-copy" aria-label="Copier le résultat" title="Copier le résultat" disabled={!bText} onClick={() => void copyResult()}>
            <Copy size={16} aria-hidden />
          </button>
        </div>
        <select id="unvez-target-unit" aria-label="Unité cible" value={to.id} onChange={(e) => setToId(e.target.value)}>
          {fam.units.map((u) => (
            <option key={u.id} value={u.id}>{u.label} ({u.symbol})</option>
          ))}
        </select>
      </div>
      <p className="conv-formula">
        {factorLabel(fam, from, to)}
        {fam.id === 'cuisine' ? ` — convention ${settings.cook === 'us' ? 'US' : 'métrique'}` : ''}
      </p>
      <div className="conv-actions">
        <button type="button" className="unvez-btn" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
          {showAll ? 'Masquer les unités' : 'Toutes les unités'}
        </button>
        <button
          type="button"
          className="unvez-btn"
          onClick={() => onSaveMemo({ familyId: fam.id, fromUnit: from.id, toUnit: to.id, input: aText, result: bText })}
        >
          <Bookmark size={15} aria-hidden /> Enregistrer un mémo
        </button>
      </div>
      {showAll && (
        <ul className="conv-all">
          {rows.map(({ unit, value }) => (
            <li key={unit.id}>
              <button type="button" className="conv-unit-row" onClick={() => setToId(unit.id)}>
                <span className="conv-unit-sym">{unit.symbol}</span>
                <span className="conv-unit-label">{unit.label}</span>
                <span className="conv-unit-val">{fmt(value)}</span>
              </button>
              {unit.note && <small className="conv-unit-note">{unit.note}</small>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
