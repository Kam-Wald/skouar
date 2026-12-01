import type { Detection } from './detect'
import type { ProfileSourceKind } from './store'

export interface BuiltinProfile {
  id: string
  name: string
  label: string
  sourceKind: ProfileSourceKind
  targetId: string
  options: Record<string, unknown>
}

export const BUILTIN_PROFILES: BuiltinProfile[] = [
  {
    id: 'web',
    name: 'Web',
    label: 'Image → WebP, Équilibré, EXIF retirés',
    sourceKind: 'image',
    targetId: 'webp',
    options: { quality: 'balanced', stripMeta: true }
  },
  {
    id: 'email',
    name: 'Email',
    label: 'Image → JPEG, Fort, taille cible 1 Mo, EXIF retirés',
    sourceKind: 'image',
    targetId: 'jpeg',
    options: { quality: 'strong', sizeTargetKo: 1024, stripMeta: true }
  },
  {
    id: 'archive-skouar',
    name: 'Archive Skouar',
    label: 'ZIP → ZIP recompressé, Fort',
    sourceKind: 'archive',
    targetId: 'zip',
    options: { quality: 'strong' }
  },
  {
    id: 'audio-leger',
    name: 'Audio léger',
    label: 'Audio → MP3 à 128 kb/s',
    sourceKind: 'audio',
    targetId: 'mp3',
    options: { bitrate: 128, quality: 'balanced' }
  },
  {
    id: 'karneto',
    name: 'Bibliothèque Karneto',
    label: 'Image → JPEG, sous 8 Mo si atteignable',
    sourceKind: 'image',
    targetId: 'jpeg',
    options: { sizeTargetKo: 8 * 1024, quality: 'balanced', stripMeta: true }
  }
]

export function profileAppliesTo(p: BuiltinProfile, det: Detection): boolean {
  if (p.sourceKind === 'any') return true
  return det.kind === p.sourceKind
}

export interface UseCase {
  id: string
  name: string
  label: string
  explanation: string
  profileId: string
}

export const USE_CASES: UseCase[] = [
  { id: 'email', name: 'Pour un email', label: 'Profil Email (JPEG, 1 Mo max)', explanation: 'Une photo sous 1 Mo, métadonnées retirées : envoi rapide sans pièce jointe refusée.', profileId: 'email' },
  { id: 'web', name: 'Pour le web', label: 'Profil Web (WebP, Équilibré)', explanation: 'Le poids le plus faible pour une qualité visuelle conservée, transparence gardée.', profileId: 'web' },
  { id: 'print', name: 'Pour imprimer', label: 'PNG/JPEG haute fidélité, EXIF retirés', explanation: 'Conserve les dimensions et la résolution de la source pour un tirage fidèle.', profileId: 'web' },
  { id: 'max', name: 'Pour alléger au maximum', label: 'Taille cible basse, qualité minimale acceptable', explanation: 'Le plus petit poids atteignable en respectant le seuil de qualité retenu.', profileId: 'karneto' }
]
