import { COVER_COLORS, COVER_PATTERNS, coverStyle } from './covers'
import type { Page } from './types'

export function PageCover({ cover }: Pick<Page, 'cover'>) {
  if (!cover) return null
  if (cover.kind === 'color' && /^#[0-9a-f]{3,8}$/i.test(cover.value)) {
    return <div aria-hidden className="kn-cover" style={coverStyle(cover)}/>
  }
  if (cover.kind === 'pattern' && COVER_PATTERNS.some((pattern) => pattern.id === cover.value.split('|')[0])) {
    return <div aria-hidden className="kn-cover" style={coverStyle(cover)}/>
  }
  if (cover.kind === 'file' && /^data:image\/(png|jpeg|gif|webp);base64,[\w+/=]+$/i.test(cover.value)) {
    return <img className="kn-cover" src={cover.value} alt=""/>
  }
  if (cover.kind === 'url' && /^https?:\/\//i.test(cover.value)) {
    return <a href={cover.value} rel="noreferrer" target="_blank">Lien de la couverture d’origine</a>
  }
  return null
}

export function PageCoverOptions({ page, apply, fail }: {
  page: Page
  apply: (patch: Partial<Page>) => void
  fail: (message: string) => void
}) {
  const selected = page.cover?.kind === 'color' || page.cover?.kind === 'pattern'
    ? `${page.cover.kind}:${page.cover.value.split('|')[0]}` : ''
  return <>
    <label>Couverture <select value={selected} onChange={(event) => {
      const [kind, value] = event.target.value.split(':')
      apply({ cover: kind === 'color' || kind === 'pattern' ? { kind, value } : null })
    }}>
      <option value="">Aucune couleur ou motif</option>
      <optgroup label="Couleurs">{COVER_COLORS.map((color, i) => <option value={`color:${color}`} key={color}>Couleur {i + 1}</option>)}</optgroup>
      <optgroup label="Motifs">{COVER_PATTERNS.map((pattern) => <option value={`pattern:${pattern.id}`} key={pattern.id}>{pattern.name}</option>)}</optgroup>
    </select></label>
    <label>Couverture depuis un fichier <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(event) => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      if (file.size > 8 * 1024 * 1024 || !/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
        fail('Choisis une image PNG, JPEG, GIF ou WebP de 8 Mo maximum.')
        return
      }
      const reader = new FileReader()
      reader.onerror = () => fail('Impossible de lire la couverture.')
      reader.onload = () => apply({ cover: { kind: 'file', value: String(reader.result) } })
      reader.readAsDataURL(file)
    }}/></label>
    <label>Icône <input value={page.icon ?? ''} onChange={(event) => apply({ icon: event.target.value })}/></label>
  </>
}
