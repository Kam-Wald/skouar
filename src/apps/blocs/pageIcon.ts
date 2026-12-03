// Icônes de page façon Notion : picto Lucide OU emoji, avec couleur personnalisable.
// Stocké sur Page sous forme `lucide:<nom>` ou l'emoji brut, plus Page.iconColor.

export const PAGE_ICON_COLORS = [
  '#9b9a97', '#e03e3e', '#d9730d', '#dfab01', '#448361',
  '#337ea9', '#9065b0', '#c14c8a', '#5f6b7a', '#212529'
]

export const PAGE_EMOJIS = [
  '📄', '📝', '📌', '⭐', '🎯', '💡', '📚', '🗂️', '🗓️', '✅',
  '🚀', '🔥', '💼', '🏠', '🎨', '🎧', '🎬', '📷', '🧭', '💰',
  '🛒', '🏋️', '🍽️', '✈️', '🔑', '🌱', '🐱', '🐶', '🦄', '⚡',
  '🧠', '🔬', '🎲', '🛠️', '📦', '🗺️', '⏰', '🔔', '❤️', '👍',
  '🤔', '🎁', '🌙', '☀️', '🌊', '⛰️', '🍀', '🎵', '🧩', '🏆'
]

export type PageIconKind = 'lucide' | 'emoji'

export function iconKind(icon?: string | null): PageIconKind | null {
  if (!icon) return null
  return icon.startsWith('lucide:') ? 'lucide' : 'emoji'
}

export function lucideName(icon?: string | null): string | null {
  return icon?.startsWith('lucide:') ? icon.slice(7) : null
}

export function isValidIcon(icon?: string | null): boolean {
  if (!icon) return false
  if (icon.startsWith('lucide:')) return icon.length > 7
  // Emoji ou glyphe : 1 à 8 points de code, sans balise HTML
  return [...icon].length <= 8 && !/[<>&]/.test(icon)
}

export const DEFAULT_ICON_COLOR = '#9b9a97'
