const KEY = 'skouar:launcherBg'
const BASE = import.meta.env.BASE_URL

export type BgMode = 'light' | 'dark'
export type LivelyNative = 'light' | 'medium' | 'dark'

export interface StaticBgPreset {
  kind: 'static'
  id: string
  name: string
  /** fond CSS complet par mode (sans scrim) */
  light: string
  dark: string
}

export interface LivelyBgPreset {
  kind: 'lively'
  id: string
  name: string
  src: string
  preview: string
  native: LivelyNative
  /** fond de repli (statique) derrière la vidéo */
  fallback: { light: string; dark: string }
}

export type BgPreset = StaticBgPreset | LivelyBgPreset

const solid = (dark: string, light: string): { light: string; dark: string } => ({ light, dark })

/** 10 presets statiques : 5 unis, 3 dégradés, 2 motifs — chaque preset a sa version claire ET sombre */
export const BG_PRESETS: BgPreset[] = [
  { kind: 'static', id: 'encre', name: 'Encre', ...solid('#171819', '#f6f3ed') },
  { kind: 'static', id: 'ardoise', name: 'Ardoise', ...solid('#1e293b', '#dbe3ee') },
  { kind: 'static', id: 'foret', name: 'Forêt', ...solid('#052e16', '#cdeedd') },
  { kind: 'static', id: 'bordeaux', name: 'Bordeaux', ...solid('#4c0519', '#f8dce6') },
  { kind: 'static', id: 'sable', name: 'Sable', ...solid('#422006', '#f6e9c4') },
  {
    kind: 'static',
    id: 'aube',
    name: 'Aube',
    light: 'linear-gradient(135deg, #c3d0fb, #f9d3e7)',
    dark: 'linear-gradient(135deg, #1e1b4b, #0b0f19)'
  },
  {
    kind: 'static',
    id: 'sunset',
    name: 'Crépuscule',
    light: 'linear-gradient(135deg, #fbcf9f, #f5b8d4)',
    dark: 'linear-gradient(135deg, #7c2d12, #831843)'
  },
  {
    kind: 'static',
    id: 'ocean',
    name: 'Océan',
    light: 'linear-gradient(140deg, #9be7f5, #b3dcfb)',
    dark: 'linear-gradient(140deg, #082f49, #164e63)'
  },
  {
    kind: 'static',
    id: 'points',
    name: 'Points',
    light: 'radial-gradient(circle, rgba(71,85,105,0.5) 1.5px, transparent 1.7px) 0 0 / 22px 22px, #e7edf6',
    dark: 'radial-gradient(circle, rgba(148,163,184,0.35) 1.5px, transparent 1.7px) 0 0 / 22px 22px, #0b0f19'
  },
  {
    kind: 'static',
    id: 'grille',
    name: 'Grille',
    light:
      'linear-gradient(rgba(15,23,42,0.16) 1px, transparent 1px) 0 0 / 28px 28px, linear-gradient(90deg, rgba(15,23,42,0.16) 1px, transparent 1px) 0 0 / 28px 28px, #e7edf6',
    dark: 'linear-gradient(rgba(148,163,184,0.16) 1px, transparent 1px) 0 0 / 28px 28px, linear-gradient(90deg, rgba(148,163,184,0.16) 1px, transparent 1px) 0 0 / 28px 28px, #0b0f19'
  },
  // 7 presets « lively » : vidéos en boucle chargées à la demande (public/launcher-bg/lively/)
  ...([
    ['lively-01', 'Néons'],
    ['lively-02', 'Cosmos'],
    ['lively-03', 'Refuge'],
    ['lively-04', 'Irisé'],
    ['lively-05', 'Aurore'],
    ['lively-06', 'Sélène'],
    ['lively-07', 'Braise']
  ] as const).map(([id, name]): LivelyBgPreset => ({
    kind: 'lively',
    id,
    name,
    preview: `${BASE}launcher-bg/previews/${id}.webp`,
    src: `${BASE}launcher-bg/lively/${id}.webm`,
    native: 'medium',
    fallback: solid('#111827', '#dbe3ee')
  }))
]

export function getPreset(id: string | null): BgPreset {
  return BG_PRESETS.find((p) => p.id === id) ?? BG_PRESETS[0]
}

export function loadLauncherBgId(): string {
  const v = localStorage.getItem(KEY)
  if (v && BG_PRESETS.some((p) => p.id === v)) return v
  return BG_PRESETS[0].id
}

export function saveLauncherBgId(id: string | null): void {
  if (id && BG_PRESETS.some((p) => p.id === id)) localStorage.setItem(KEY, id)
  else localStorage.setItem(KEY, BG_PRESETS[0].id)
  window.dispatchEvent(new CustomEvent('skouar:settings'))
}

/** persiste le preset par défaut au premier lancement, pour que la sélection soit toujours persistée */
export function ensureLauncherBgPersisted(): void {
  if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, BG_PRESETS[0].id)
}

const scrim = 'linear-gradient(var(--launcher-scrim), var(--launcher-scrim))'

/** CSS de fond d'un preset statique (scrim de lisibilité inclus) pour le mode donné */
export function launcherBgCss(id: string | null, mode: BgMode): string {
  const p = getPreset(id)
  if (p.kind === 'lively') return `${scrim}, ${p.fallback[mode]}`
  return `${scrim}, ${p[mode]}`
}

/** voile de luminosité (±20–30 %) à appliquer sur la vidéo quand le mode actif diffère du mode natif */
export function livelyVeil(p: LivelyBgPreset, mode: BgMode): string {
  if (p.native === mode) return ''
  if (mode === 'dark') return p.native === 'light' ? 'brightness(0.72)' : 'brightness(0.8)'
  return p.native === 'dark' ? 'brightness(1.28)' : 'brightness(1.2)'
}

/** aperçu (pastille) d'un preset dans le sélecteur */
export function presetSwatch(id: string | null, mode: BgMode): string {
  const p = getPreset(id)
  if (p.kind === 'lively') return `url(${p.preview}) center / cover no-repeat ${p.fallback[mode]}`
  return p[mode]
}
