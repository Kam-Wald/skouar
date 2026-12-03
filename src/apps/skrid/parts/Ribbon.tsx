import { useEffect, useState } from 'react'
import {
  AlignCenter,
  Highlighter,
  Paintbrush,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Redo2,
  Search,
  Strikethrough,
  Table2,
  Type,
  Underline,
  Unlink2,
  Undo2,
  FileDown,
  FileUp,
  History,
  Settings2,
  MessageSquare,
  Eye,
  Keyboard,
  BarChart3,
  Smile,
  Omega,
  Pilcrow,
  Target,
  ChevronDown,
  ChevronUp
} from 'lucide-react'
import ColorSwatches from '../../../shared/ColorSwatches'
import { EMBEDDED_FONTS, SYSTEM_FONTS } from '../../../shared/fonts'
import { useDismiss } from '../../../shared/useDismiss'
import { FONT_SIZES_PX } from '../editor'
import type { EditorApi } from '../views/DocumentView'
import { useSkridMode } from '../mode'

type Tab = 'accueil' | 'insertion' | 'styles' | 'ecriture' | 'export'

const TABS: { id: Tab; label: string }[] = [
  { id: 'accueil', label: 'Accueil' },
  { id: 'insertion', label: 'Insertion' },
  { id: 'styles', label: 'Styles' },
  { id: 'ecriture', label: 'Écriture' },
  { id: 'export', label: 'Export' }
]

export default function Ribbon({ api, collapsed, onToggleCollapse }: { api: EditorApi; collapsed: boolean; onToggleCollapse: () => void }): JSX.Element {
  const [mode] = useSkridMode()
  const [palette, setPalette] = useState<'text' | 'highlight' | null>(null)
  useDismiss('skrid-palette', palette !== null, () => setPalette(null))
  const [tab, setTab] = useState<Tab>('accueil')
  // Mode « doc » : on masque l'onglet Écriture (fonctions roman)
  const tabs = mode === 'doc' ? TABS.filter((t) => t.id !== 'ecriture') : TABS
  useEffect(() => {
    if (mode === 'doc' && tab === 'ecriture') setTab('accueil')
  }, [mode, tab])
  const [linkPop, setLinkPop] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [tablePop, setTablePop] = useState(false)
  const [tRows, setTRows] = useState('3')
  const [tCols, setTCols] = useState('3')
  useDismiss('sklink', linkPop, () => setLinkPop(false))
  useDismiss('sktable', tablePop, () => setTablePop(false))

  const tool = (label: string, onClick: () => void, icon: React.ReactNode, active = false): JSX.Element => (
    <button
      key={label}
      type="button"
      className={`skrid-tool${active ? ' active' : ''}`}
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </button>
  )

  return (
    <div className="skrid-ribbon-wrap">
      <div className="skrid-ribbon-tabs" role="tablist" aria-label="Onglets du ruban">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id && !collapsed}
            className={`skrid-ribbon-tab${tab === t.id ? ' active' : ''}`}
            onClick={() => {
              if (collapsed) onToggleCollapse()
              setTab(t.id)
            }}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          className="skrid-ribbon-toggle"
          aria-label={collapsed ? 'Déplier le ruban' : 'Replier le ruban'}
          title={collapsed ? 'Déplier le ruban' : 'Replier le ruban (écriture pleine largeur)'}
          onClick={onToggleCollapse}
        >
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>
      {!collapsed && (
        <div className="skrid-ribbon" role="tabpanel">
          {tab === 'accueil' && (
            <>
              <div className="skrid-ribbon-group">
                <select className="skrid-select" aria-label="Police" value="" onChange={(e) => e.target.value && api.fmt('fontName', e.target.value)}>
                  <option value="" disabled>
                    Police…
                  </option>
                  {EMBEDDED_FONTS.map((f) => (
                    <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                      {f.label}
                    </option>
                  ))}
                  {SYSTEM_FONTS.map((f) => (
                    <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                      {f.label} (système)
                    </option>
                  ))}
                </select>
                <select
                  className="skrid-select"
                  aria-label="Taille de police"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) api.setFontSizePx(Number(e.target.value))
                  }}
                >
                  <option value="" disabled>
                    Taille…
                  </option>
                  {FONT_SIZES_PX.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select className="skrid-select" aria-label="Interligne" value="" onChange={(e) => e.target.value && api.applyLineHeight(e.target.value)}>
                  <option value="" disabled>
                    Interligne…
                  </option>
                  {['1', '1.15', '1.5', '1.75', '2', '2.5'].map((v) => (
                    <option key={v} value={v}>
                      {v.replace('.', ',')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="skrid-ribbon-group">
                {tool('Gras (Ctrl+B)', () => api.fmt('bold'), <Bold size={15} />)}
                {tool('Italique (Ctrl+I)', () => api.fmt('italic'), <Italic size={15} />)}
                {tool('Souligné (Ctrl+U)', () => api.fmt('underline'), <Underline size={15} />)}
                {tool('Barré', () => api.fmt('strikeThrough'), <Strikethrough size={15} />)}
                <span className="skrid-palette-trigger" data-pop="skrid-palette">
                  <button type="button" className="skrid-tool" title="Couleur du texte" aria-label="Couleur du texte"
                    aria-expanded={palette === 'text'} onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setPalette(palette === 'text' ? null : 'text')}><Paintbrush size={15} aria-hidden /></button>
                  <button type="button" className="skrid-tool" title="Surlignage" aria-label="Surlignage"
                    aria-expanded={palette === 'highlight'} onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setPalette(palette === 'highlight' ? null : 'highlight')}><Highlighter size={15} aria-hidden /></button>
                  {palette && <span className="skrid-palette" onMouseDown={(e) => e.preventDefault()}>
                    <ColorSwatches value={palette === 'text' ? '#1c1c1c' : '#ffd54a'}
                      title={palette === 'text' ? 'Palette du texte' : 'Palette de surlignage'} onChange={(color) => {
                        api.fmt(palette === 'text' ? 'foreColor' : 'backColor', color)
                        setPalette(null)
                      }} />
                  </span>}
                </span>
              </div>
              <div className="skrid-ribbon-group">
                {tool('Aligner à gauche', () => api.fmt('justifyLeft'), <AlignLeft size={15} />)}
                {tool('Centrer', () => api.fmt('justifyCenter'), <AlignCenter size={15} />)}
                {tool('Aligner à droite', () => api.fmt('justifyRight'), <AlignRight size={15} />)}
                {tool('Justifier', () => api.fmt('justifyFull'), <AlignJustify size={15} />)}
                {tool('Retrait +', () => api.fmt('indent'), <IndentIncrease size={15} />)}
                {tool('Retrait −', () => api.fmt('outdent'), <IndentDecrease size={15} />)}
                {tool('Alinéa (retrait de première ligne)', () => api.setFirstLineIndent(), <Pilcrow size={15} />)}
              </div>
              <div className="skrid-ribbon-group">
                {tool('Liste à puces', () => api.fmt('insertUnorderedList'), <List size={15} />)}
                {tool('Liste numérotée', () => api.fmt('insertOrderedList'), <ListOrdered size={15} />)}
                {tool('Liste à cocher (double-clic pour cocher)', () => api.toggleTaskList(), <ListChecks size={15} />)}
              </div>
              <div className="skrid-ribbon-group">
                {tool('Annuler (Ctrl+Z)', () => api.undo(), <Undo2 size={15} />)}
                {tool('Rétablir (Ctrl+Y)', () => api.redo(), <Redo2 size={15} />)}
              </div>
            </>
          )}
          {tab === 'insertion' && (
            <>
              <div className="skrid-ribbon-group">
                {tool('Insérer une image', () => api.insertImage(), <ImageIcon size={15} />)}
                {tool('Insérer un tableau', () => setTablePop(true), <Table2 size={15} />)}
                {tool('Insérer un lien', () => {
                  const s = window.getSelection()
                  setLinkUrl(s && !s.isCollapsed ? String(s) : '')
                  setLinkPop(true)
                }, <Link2 size={15} />)}
                {tool('Supprimer le lien', () => api.fmt('unlink'), <Unlink2 size={15} />)}
                {tool('Ligne horizontale', () => api.fmt('insertHorizontalRule'), <Minus size={15} />)}
                {tool('Saut de page (Ctrl+Entrée)', () => api.insertPageBreak(), <FileDown size={15} />)}
              </div>
              <div className="skrid-ribbon-group">
                {tool('Rechercher / remplacer (Ctrl+F)', () => api.openFind(), <Search size={15} />)}
                {tool('Ajouter un commentaire sur la sélection (💬)', () => api.addComment(), <MessageSquare size={15} />)}
                {tool('Note de bas de page (¹)', () => api.insertFootnote(), <span aria-hidden>¹</span>)}
                {tool('Insérer un sommaire (☰)', () => api.insertToc(), <span aria-hidden>☰</span>)}
              </div>
              <div className="skrid-ribbon-group">
                {tool('Insérer un graphique (📊)', () => api.openChart(), <BarChart3 size={15} />)}
                {tool('Insérer un émoji (🙂)', () => api.openEmoji(), <Smile size={15} />)}
                {tool('Caractères spéciaux français (Ω)', () => api.openChars(), <Omega size={15} />)}
              </div>
            </>
          )}
          {tab === 'styles' && (
            <>
              <div className="skrid-ribbon-group">
                <select className="skrid-select" aria-label="Style de bloc" value="" onChange={(e) => e.target.value && api.fmt('formatBlock', e.target.value)}>
                  <option value="" disabled>
                    ¶ Bloc…
                  </option>
                  <option value="p">¶ Paragraphe</option>
                  <option value="h1">H1 Titre</option>
                  <option value="h2">H2 Sous-titre</option>
                  <option value="h3">H3</option>
                  <option value="h4">H4</option>
                  <option value="blockquote">❝ Citation</option>
                  <option value="pre">{'</>'} Bloc code</option>
                </select>
                {tool('Exposant x²', () => api.fmt('superscript'), <span aria-hidden>x²</span>)}
                {tool('Indice x₂', () => api.fmt('subscript'), <span aria-hidden>x₂</span>)}
              </div>
              <div className="skrid-ribbon-group">
                {tool('Effacer la mise en forme', () => api.fmt('removeFormat'), <Eraser size={15} />)}
                {tool('Police par défaut (Alegreya)', () => api.fmt('fontName', "'Alegreya', Georgia, serif"), <Type size={15} />)}
              </div>
            </>
          )}
          {tab === 'ecriture' && (
            <div className="skrid-ribbon-group">
              <label className="skrid-target-label">
                <Target size={15} aria-hidden />
                Objectif de mots
                <input
                  className="skrid-input skrid-target-in"
                  aria-label="Objectif de mots de la page"
                  type="number"
                  min={0}
                  max={999999}
                  value={api.wordTarget}
                  onChange={(e) => api.setWordTarget(Number(e.target.value))}
                />
              </label>
              <span className="skrid-ribbon-hint">{api.wordStats}</span>
            </div>
          )}
          {tab === 'ecriture' && (
            <div className="skrid-ribbon-group">
              {tool('Mode focus 🎯 (chrome masqué)', () => api.toggleFocus(), <Target size={15} />, api.mode === 'focus')}
              {tool('Mode lecture 📖 (A−/A+, Échap quitte)', () => api.toggleRead(), <Eye size={15} />, api.mode === 'read')}
              {tool('Mode machine à écrire ⌨️ (curseur fixe)', () => api.toggleTw(), <Keyboard size={15} />, api.typewriter)}
              {tool('Aide-mémoire des raccourcis (?)', () => api.openHelp(), <span aria-hidden>?</span>)}
            </div>
          )}
          {tab === 'export' && (
            <div className="skrid-ribbon-group">
              {tool('Exporter la page en PDF', () => api.exportChapter('pdf'), <FileDown size={15} />)}
              {tool('Exporter la page en HTML', () => api.exportChapter('html'), <FileDown size={15} />)}
              {tool('Exporter la page en Markdown', () => api.exportChapter('md'), <FileDown size={15} />)}
              {tool('Exporter la page en .doc (Word)', () => api.exportChapter('doc'), <FileDown size={15} />)}
              {tool('Options PDF', () => api.openPdfOptions(), <Settings2 size={15} />)}
              {tool('Historique des versions de la page', () => api.openVersions(), <History size={15} />)}
              {tool('Importer un document (.docx, .doc, .html)', () => api.importDocument(), <FileUp size={15} />)}
            </div>
          )}
        </div>
      )}
      {linkPop && (
        <div className="skrid-pop" data-pop="sklink">
          <input
            className="skrid-input"
            aria-label="URL du lien"
            autoFocus
            type="url"
            placeholder="https://…"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') api.doLink(linkUrl)
              if (e.key === 'Escape') setLinkPop(false)
            }}
          />
          <button type="button" className="skrid-btn" onClick={() => api.doLink(linkUrl)}>
            OK
          </button>
        </div>
      )}
      {tablePop && (
        <div className="skrid-pop" data-pop="sktable">
          <input className="skrid-input skrid-tbl-in" aria-label="Nombre de lignes du tableau" autoFocus type="number" min={1} max={20} value={tRows} onChange={(e) => setTRows(e.target.value)} />
          <span aria-hidden>×</span>
          <input className="skrid-input skrid-tbl-in" aria-label="Nombre de colonnes du tableau" type="number" min={1} max={10} value={tCols} onChange={(e) => setTCols(e.target.value)} />
          <button
            type="button"
            className="skrid-btn"
            onClick={() => {
              api.doTable(Number(tRows), Number(tCols))
              setTablePop(false)
            }}
          >
            Insérer
          </button>
        </div>
      )}
    </div>
  )
}
