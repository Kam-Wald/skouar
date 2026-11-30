import { lastNDays, streakOf, wordCount } from '../extra'
import type { SkridState } from '../store'

export default function StatsView({ state }: { state: SkridState }): JSX.Element {
  const chapters = state.docs.filter((d) => d.kind !== 'fiche' && d.kind !== 'memo')
  const counts = chapters.map((d) => ({ d, w: wordCount(d.content) }))
  const total = counts.reduce((a, c) => a + c.w, 0)
  const max = Math.max(1, ...counts.map((c) => c.w))
  const days = lastNDays(state.daily ?? {}, 14)
  const maxDay = Math.max(1, ...days.map((x) => x.words))
  const streak = streakOf(state.daily ?? {})
  const goalsHit = counts.filter((c) => c.d.wordTarget && c.d.wordTarget > 0 && c.w >= c.d.wordTarget).length
  const goalsTotal = counts.filter((c) => c.d.wordTarget && c.d.wordTarget > 0).length

  return (
    <div className="skrid-stats">
      <section className="skrid-card">
        <h2 className="skrid-card-title">📊 {state.bookTitle}</h2>
        <p className="skrid-stat-big">
          {total} mots · {chapters.length} page{chapters.length > 1 ? 's' : ''} · 🔥 {streak} jour{streak > 1 ? 's' : ''} d’affilée
        </p>
        {goalsTotal > 0 && (
          <p className="skrid-hint">
            Objectifs atteints : {goalsHit}/{goalsTotal} 🎯
          </p>
        )}
      </section>

      <section className="skrid-card">
        <h2 className="skrid-card-title">Mots par page</h2>
        {counts.length === 0 && <p className="skrid-hint">Aucune page pour l’instant.</p>}
        <ul className="skrid-bars">
          {counts.map(({ d, w }) => (
            <li key={d.id} className="skrid-bar-row">
              <span className="skrid-bar-title">{d.title.trim() || 'Sans titre'}</span>
              <span className="skrid-bar-track">
                <span className={`skrid-bar${d.wordTarget && w >= d.wordTarget ? ' ok' : ''}`} style={{ width: `${Math.max(2, (w / max) * 100)}%` }} />
              </span>
              <span className="skrid-bar-val">
                {w}
                {d.wordTarget ? ` / ${d.wordTarget} 🎯` : ''}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="skrid-card">
        <h2 className="skrid-card-title">Mots par jour — 14 derniers jours</h2>
        <div className="skrid-days">
          {days.map((x) => (
            <div key={x.key} className="skrid-day-col" title={`${x.full} : ${x.words} mots`}>
              <span className="skrid-day-val">{x.words > 0 ? x.words : ''}</span>
              <div className="skrid-day-track">
                <div className="skrid-day-bar" style={{ height: `${Math.max(2, (x.words / maxDay) * 100)}%` }} />
              </div>
              <span className="skrid-day-lbl">{x.day}</span>
            </div>
          ))}
        </div>
        <p className="skrid-hint">🔥 streak actuel : {streak} jour{streak > 1 ? 's' : ''} consécutif{streak > 1 ? 's' : ''} avec au moins un mot écrit.</p>
      </section>
    </div>
  )
}
