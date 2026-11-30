import ChartView from '../../taol/parts/ChartView'
import { parseChartDiv } from '../charts'
import { PAGE_H_PX, PAGE_W_PX, paginateBlocks, resolvePageTokens } from '../pagination'

interface Props {
  html: string
  title: string
  date: string
  header: string
  footer: string
  notes: Record<string, string>
  tocEntries: { level: number; text: string }[]
  zoom: number
  onTocClick: (text: string) => void
}

export default function PagePreview({ html, title, date, header, footer, notes, tocEntries, zoom, onTocClick }: Props): JSX.Element {
  const pages = paginateBlocks(html)
  const footnotes: { n: number; cid: string; text: string }[] = []
  {
    const div = document.createElement('div')
    div.innerHTML = html
    div.querySelectorAll('sup.skrid-fn').forEach((s) => {
      const cid = s.getAttribute('data-fn') ?? ''
      footnotes.push({ n: footnotes.length + 1, cid, text: notes[cid] ?? '' })
    })
  }
  const renderBlock = (b: string, key: number): JSX.Element => {
    const holder = document.createElement('div')
    holder.innerHTML = b
    const el = holder.firstElementChild
    if (el?.classList.contains('skrid-chart')) {
      const c = parseChartDiv(el as HTMLElement)
      return c ? (
        <div key={key} className="skrid-chart-live">
          <ChartView data={c.data} type={c.type} title={c.title} w={560} h={250} />
        </div>
      ) : (
        <div key={key} />
      )
    }
    if (el?.classList.contains('skrid-toc')) {
      return (
        <div key={key} className="skrid-toc-block">
          <strong>Sommaire</strong>
          <ul>
            {tocEntries.map((e, i) => (
              <li key={i} style={{ paddingLeft: e.level === 2 ? 18 : 0 }}>
                <button type="button" className="skrid-toc-link" onClick={() => onTocClick(e.text)}>
                  {e.text}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )
    }
    return <div key={key} dangerouslySetInnerHTML={{ __html: b }} />
  }
  return (
    <div className="skrid-preview" style={{ zoom }}>
      {pages.map((blocks, pi) => (
        <div className="skrid-page" key={pi} style={{ width: PAGE_W_PX, height: PAGE_H_PX }}>
          <div className="skrid-page-head" aria-hidden>
            {resolvePageTokens(header, { titre: title, date, page: pi + 1 })}
          </div>
          <div className="skrid-page-body">{blocks.map((b, bi) => renderBlock(b, bi))}</div>
          <div className="skrid-page-foot" aria-hidden>
            <span>{resolvePageTokens(footer, { titre: title, date, page: pi + 1 })}</span>
            <span>
              {pi + 1} / {pages.length}
            </span>
          </div>
        </div>
      ))}
      {footnotes.length > 0 && (
        <div className="skrid-page skrid-page-notes" style={{ width: PAGE_W_PX, minHeight: 200 }}>
          <div className="skrid-page-body">
            <h3>Notes</h3>
            {footnotes.map((f) => (
              <p key={f.cid}>
                <sup>[{f.n}]</sup> {f.text}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
