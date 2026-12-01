import type { Detection, SourceKind } from './detect'

export type QualityLevel = 'light' | 'balanced' | 'strong'

export const QUALITY_LABELS: Record<QualityLevel, string> = {
  light: 'Léger',
  balanced: 'Équilibré',
  strong: 'Fort'
}

export interface TargetDef {
  id: string
  label: string
  ext: string
  mime: string
  /** transformations annoncées avant conversion (fidélité) */
  announcements: string[]
  /** réglage de compression utile (affiche « Compresser en même temps » + niveaux) */
  quality?: boolean
  /** l'encodeur permet une recherche de taille cible */
  sizeTarget?: boolean
  /** l'option « Retirer EXIF et localisation » s'applique */
  stripMeta?: boolean
  /** le format de sortie accepte la transparence */
  keepsAlpha?: boolean
  /** conversion avec perte */
  lossy?: boolean
}

export interface SourceFormatDef {
  format: string
  kind: SourceKind
  label: string
  targets: TargetDef[]
  /** action « Compresser » distincte : réencodage dans le même format */
  recompress?: TargetDef
}

const img = (id: string, label: string, ext: string, mime: string, extra: Partial<TargetDef> = {}): TargetDef => ({
  id,
  label,
  ext,
  mime,
  announcements: [],
  ...extra
})

export const MATRIX: SourceFormatDef[] = [
  {
    format: 'jpeg',
    kind: 'image',
    label: 'JPEG',
    targets: [
      img('png', 'PNG', 'png', 'image/png', { announcements: ['Peut grossir : PNG sans perte, souvent plus lourd qu’un JPEG photo.'] }),
      img('webp', 'WebP', 'webp', 'image/webp', { quality: true, sizeTarget: true, stripMeta: true, keepsAlpha: true })
    ],
    recompress: img('jpeg', 'Compresser (JPEG)', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, stripMeta: true, lossy: true, announcements: ['Réencodage avec perte.'] })
  },
  {
    format: 'png',
    kind: 'image',
    label: 'PNG',
    targets: [
      img('jpeg', 'JPEG', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, stripMeta: true, lossy: true, announcements: ['Transparence aplatie (fond blanc par défaut, noir ou personnalisé). Réencodage avec perte.'] }),
      img('webp', 'WebP', 'webp', 'image/webp', { quality: true, sizeTarget: true, stripMeta: true, keepsAlpha: true })
    ]
  },
  {
    format: 'webp',
    kind: 'image',
    label: 'WebP',
    targets: [
      img('jpeg', 'JPEG', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, stripMeta: true, lossy: true, announcements: ['Transparence aplatie si présente. Réencodage avec perte.'] }),
      img('png', 'PNG', 'png', 'image/png', { announcements: ['Peut grossir : PNG sans perte.'] })
    ],
    recompress: img('webp', 'Compresser (WebP)', 'webp', 'image/webp', { quality: true, sizeTarget: true, stripMeta: true, lossy: true, keepsAlpha: true, announcements: ['Réencodage avec perte.'] })
  },
  {
    format: 'bmp',
    kind: 'image',
    label: 'BMP',
    targets: [
      img('jpeg', 'JPEG', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] }),
      img('png', 'PNG', 'png', 'image/png', { announcements: ['Peut rester lourd : PNG sans perte.'] }),
      img('webp', 'WebP', 'webp', 'image/webp', { quality: true, sizeTarget: true, keepsAlpha: true })
    ]
  },
  {
    format: 'gif',
    kind: 'image',
    label: 'GIF',
    targets: [
      img('jpeg', 'JPEG (1ʳᵉ image)', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, lossy: true, announcements: ['Première image extraite — l’animation est perdue.'] }),
      img('png', 'PNG (1ʳᵉ image)', 'png', 'image/png', { announcements: ['Première image extraite — l’animation est perdue.'] }),
      img('webp', 'WebP (1ʳᵉ image)', 'webp', 'image/webp', { quality: true, sizeTarget: true, keepsAlpha: true, announcements: ['Première image extraite — l’animation est perdue.'] })
    ]
  },
  {
    format: 'svg',
    kind: 'image',
    label: 'SVG',
    targets: [
      img('png', 'PNG', 'png', 'image/png', { announcements: ['Rendu sans scripts ni ressources externes.'], keepsAlpha: true }),
      img('jpeg', 'JPEG', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, lossy: true, announcements: ['Rendu sans scripts ni ressources externes. Transparence aplatie.'] }),
      img('webp', 'WebP', 'webp', 'image/webp', { quality: true, sizeTarget: true, keepsAlpha: true, announcements: ['Rendu sans scripts ni ressources externes.'] })
    ]
  },
  {
    format: 'heic',
    kind: 'image',
    label: 'HEIC',
    targets: [img('jpeg', 'JPEG', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, stripMeta: true, lossy: true, announcements: ['Décodage HEIC local, puis réencodage avec perte.'] })]
  },
  {
    format: 'avif',
    kind: 'image',
    label: 'AVIF',
    targets: [
      img('jpeg', 'JPEG', 'jpg', 'image/jpeg', { quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] }),
      img('png', 'PNG', 'png', 'image/png', {}),
      img('webp', 'WebP', 'webp', 'image/webp', { quality: true, sizeTarget: true, keepsAlpha: true })
    ]
  },
  {
    format: 'mp3',
    kind: 'audio',
    label: 'MP3',
    targets: [
      { id: 'wav', label: 'WAV', ext: 'wav', mime: 'audio/wav', announcements: ['WAV non compressé : le fichier peut grossir fortement.'] },
      { id: 'ogg', label: 'OGG (Vorbis)', ext: 'ogg', mime: 'audio/ogg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] },
      { id: 'mp3', label: 'Compresser (MP3)', ext: 'mp3', mime: 'audio/mpeg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] }
    ]
  },
  {
    format: 'wav',
    kind: 'audio',
    label: 'WAV',
    targets: [
      { id: 'mp3', label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte. Le signal disponible est compressé.'] },
      { id: 'ogg', label: 'OGG (Vorbis)', ext: 'ogg', mime: 'audio/ogg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] },
      { id: 'wav', label: 'WAV (requalifié)', ext: 'wav', mime: 'audio/wav', announcements: ['Changement de paramètres (fréquence / canaux / profondeur).'] }
    ]
  },
  {
    format: 'ogg',
    kind: 'audio',
    label: 'OGG',
    targets: [
      { id: 'wav', label: 'WAV', ext: 'wav', mime: 'audio/wav', announcements: ['WAV non compressé : le fichier peut grossir.'] },
      { id: 'mp3', label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] },
      { id: 'ogg', label: 'Compresser (OGG)', ext: 'ogg', mime: 'audio/ogg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] }
    ]
  },
  {
    format: 'm4a',
    kind: 'audio',
    label: 'M4A',
    targets: [
      { id: 'wav', label: 'WAV', ext: 'wav', mime: 'audio/wav', announcements: ['WAV non compressé : le fichier peut grossir.'] },
      { id: 'mp3', label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] },
      { id: 'ogg', label: 'OGG (Vorbis)', ext: 'ogg', mime: 'audio/ogg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] }
    ]
  },
  {
    format: 'aac',
    kind: 'audio',
    label: 'AAC',
    targets: [
      { id: 'wav', label: 'WAV', ext: 'wav', mime: 'audio/wav', announcements: ['WAV non compressé : le fichier peut grossir.'] },
      { id: 'mp3', label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] },
      { id: 'ogg', label: 'OGG (Vorbis)', ext: 'ogg', mime: 'audio/ogg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte.'] }
    ]
  },
  {
    format: 'flac',
    kind: 'audio',
    label: 'FLAC',
    targets: [
      { id: 'mp3', label: 'MP3', ext: 'mp3', mime: 'audio/mpeg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte (FLAC est sans perte).'] },
      { id: 'ogg', label: 'OGG (Vorbis)', ext: 'ogg', mime: 'audio/ogg', quality: true, sizeTarget: true, lossy: true, announcements: ['Réencodage avec perte (FLAC est sans perte).'] },
      { id: 'wav', label: 'WAV', ext: 'wav', mime: 'audio/wav', announcements: ['WAV non compressé : le fichier peut grossir.'] }
    ]
  },
  {
    format: 'txt',
    kind: 'document',
    label: 'TXT',
    targets: [
      { id: 'md', label: 'Markdown', ext: 'md', mime: 'text/markdown', announcements: [] },
      { id: 'html', label: 'HTML', ext: 'html', mime: 'text/html', announcements: [] },
      { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', announcements: ['Mise en page locale simplifiée.'] }
    ]
  },
  {
    format: 'md',
    kind: 'document',
    label: 'Markdown',
    targets: [
      { id: 'html', label: 'HTML', ext: 'html', mime: 'text/html', announcements: [] },
      { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', announcements: ['Mise en page locale simplifiée.'] },
      { id: 'txt', label: 'TXT (texte brut)', ext: 'txt', mime: 'text/plain', announcements: ['Sortie en texte brut : la mise en forme Markdown est retirée.'] }
    ]
  },
  {
    format: 'html',
    kind: 'document',
    label: 'HTML',
    targets: [{ id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', announcements: ['Rendu du sous-ensemble HTML/CSS supporté, sans scripts ni ressources externes.'] }]
  },
  {
    format: 'pdf',
    kind: 'document',
    label: 'PDF',
    targets: [
      { id: 'jpeg', label: 'JPEG par page (150/300 dpi)', ext: 'jpg', mime: 'image/jpeg', lossy: true, announcements: ['Rastérisation : texte, liens et formulaires deviennent statiques. Une image par page, ZIP si plusieurs pages.'] },
      { id: 'png', label: 'PNG par page (150/300 dpi)', ext: 'png', mime: 'image/png', announcements: ['Rastérisation : texte, liens et formulaires deviennent statiques. Une image par page, ZIP si plusieurs pages.'] }
    ]
  },
  {
    format: 'csv',
    kind: 'document',
    label: 'CSV',
    targets: [{ id: 'json', label: 'JSON', ext: 'json', mime: 'application/json', announcements: ['Cellules conservées comme chaînes (zéros initiaux et identifiants protégés).'] }]
  },
  {
    format: 'json',
    kind: 'document',
    label: 'JSON',
    targets: [{ id: 'csv', label: 'CSV', ext: 'csv', mime: 'text/csv', announcements: ['Structures imbriquées refusées si la conversion perdrait des données. Protection contre les formules de tableur.'] }]
  },
  {
    format: 'zip',
    kind: 'archive',
    label: 'ZIP',
    targets: [
      { id: 'zip', label: 'ZIP recompressé', ext: 'zip', mime: 'application/zip', announcements: ['Repack avec compression effective.'] },
      { id: 'zip-contents', label: 'Convertir les fichiers du ZIP', ext: 'zip', mime: 'application/zip', announcements: ['Les entrées compatibles sont converties, les sous-dossiers préservés ; les entrées exclues ou en échec restent dans l’archive source.'] }
    ],
    recompress: { id: 'zip', label: 'Recompresser l’archive (ZIP)', ext: 'zip', mime: 'application/zip', announcements: ['Repack avec compression effective.'] }
  },
  {
    format: 'tar',
    kind: 'archive',
    label: 'TAR',
    targets: [{ id: 'zip', label: 'ZIP', ext: 'zip', mime: 'application/zip', announcements: ['Arborescence préservée.'] }]
  },
  {
    format: 'gz',
    kind: 'archive',
    label: 'GZ',
    targets: [{ id: 'zip', label: 'ZIP', ext: 'zip', mime: 'application/zip', announcements: ['Le contenu décompressé est repacké en ZIP.'] }]
  },
  {
    format: 'tgz',
    kind: 'archive',
    label: 'TAR.GZ',
    targets: [{ id: 'zip', label: 'ZIP', ext: 'zip', mime: 'application/zip', announcements: ['TAR compressé en GZ : arborescence préservée dans le ZIP produit.'] }]
  }
]

export interface Caps {
  webpEncode: boolean
  avifDecode: boolean
  mp3Encode: boolean
  oggEncode: boolean
  heicDecode: boolean
  compressionStream: boolean
}

export const DEFAULT_CAPS: Caps = {
  webpEncode: true,
  avifDecode: false,
  mp3Encode: false,
  oggEncode: false,
  heicDecode: false,
  compressionStream: true
}

export interface MatrixResult {
  source: SourceFormatDef | null
  targets: TargetDef[]
  /** cibles retirées car indisponibles sur cet appareil */
  unavailable: string[]
}

export function matrixFor(det: Detection, caps: Caps = DEFAULT_CAPS): MatrixResult {
  const source = MATRIX.find((s) => s.format === det.format) ?? null
  if (!source) return { source: null, targets: [], unavailable: [] }
  const unavailable: string[] = []
  const targets = source.targets.filter((t) => {
    if (t.id === 'webp' && !caps.webpEncode) unavailable.push('WebP (encodage indisponible sur cet appareil)')
    if (det.format === 'avif' && !caps.avifDecode) unavailable.push('AVIF (décodage indisponible sur cet appareil)')
    if (t.id === 'mp3' && !caps.mp3Encode) unavailable.push('MP3 (encodage indisponible sur cet appareil)')
    if (t.id === 'ogg' && !caps.oggEncode) unavailable.push('OGG (encodage indisponible sur cet appareil — v2)')
    if (det.format === 'heic' && !caps.heicDecode) unavailable.push('HEIC (décodeur indisponible sur cet appareil)')
    if (t.id === 'webp' && !caps.webpEncode) return false
    if (t.id === 'mp3' && !caps.mp3Encode) return false
    if (t.id === 'ogg' && !caps.oggEncode) return false
    return true
  })
  if (det.format === 'avif' && !caps.avifDecode) return { source, targets: [], unavailable: [...unavailable, 'AVIF (décodage indisponible sur cet appareil)'] }
  if (det.format === 'heic' && !caps.heicDecode) return { source, targets: [], unavailable: [...unavailable, 'HEIC (décodeur indisponible sur cet appareil)'] }
  return { source, targets, unavailable }
}

export function findTarget(source: SourceFormatDef | null, targetId: string): TargetDef | null {
  if (!source) return null
  const inTargets = source.targets.find((t) => t.id === targetId)
  if (inTargets) return inTargets
  if (source.recompress && source.recompress.id === targetId) return source.recompress
  return null
}
