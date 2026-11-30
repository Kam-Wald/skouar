import type { ChartData, ChartType } from '../taol/logic'

export interface SkridChart {
  type: ChartType
  title: string
  data: ChartData
}

export function tableToChartData(tableHtml: string): ChartData {
  const div = document.createElement('div')
  div.innerHTML = `<table>${tableHtml}</table>`
  const rows = Array.from(div.querySelectorAll('tr')).map((tr) => Array.from(tr.children).map((td) => (td.textContent ?? '').trim()))
  if (!rows.length) return { labels: [], series: [] }
  const header = rows[0]
  const body = rows.slice(1)
  const labels = body.map((r) => r[0] ?? '')
  const series: ChartData['series'] = header.slice(1).map((name, i) => ({
    name: name || `Série ${i + 1}`,
    values: body.map((r) => {
      const n = Number((r[i + 1] ?? '').replace(',', '.'))
      return Number.isFinite(n) ? n : 0
    })
  }))
  return { labels, series }
}

export function chartDataToCsv(d: ChartData): string {
  const head = ['Catégorie', ...d.series.map((s) => s.name)].join(';')
  const lines = d.labels.map((l, i) => [l, ...d.series.map((s) => String(s.values[i] ?? 0))].join(';'))
  return [head, ...lines].join('\n')
}

export function csvToChartData(csv: string): ChartData {
  const rows = csv.split('\n').map((l) => l.split(';').map((c) => c.trim())).filter((r) => r.some(Boolean))
  if (!rows.length) return { labels: [], series: [] }
  const header = rows[0]
  const body = rows.slice(1)
  return {
    labels: body.map((r) => r[0] ?? ''),
    series: header.slice(1).map((name, i) => ({
      name: name || `Série ${i + 1}`,
      values: body.map((r) => {
        const n = Number((r[i + 1] ?? '').replace(',', '.'))
        return Number.isFinite(n) ? n : 0
      })
    }))
  }
}

export const chartDivHtml = (c: SkridChart): string =>
  `<div class="skrid-chart" data-chart="${encodeURIComponent(JSON.stringify(c))}"></div><p><br></p>`

export function parseChartDiv(el: HTMLElement): SkridChart | null {
  const raw = el.getAttribute('data-chart')
  if (!raw) return null
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as SkridChart
    if (!v || !v.data || !Array.isArray(v.data.series)) return null
    return v
  } catch {
    return null
  }
}

export const DEFAULT_CHART_TABLE = '<tr><th>Catégorie</th><th>Série A</th></tr><tr><td>A</td><td>4</td></tr><tr><td>B</td><td>7</td></tr><tr><td>C</td><td>2</td></tr>'
