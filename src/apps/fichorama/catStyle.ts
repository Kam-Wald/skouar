import { PALETTE } from '../../shared/ColorSwatches'

export const CAT_DEFAULT_ICONS = ['star', 'heart', 'film', 'book', 'gamepad', 'utensils', 'plane', 'music', 'camera', 'dumbbell', 'briefcase', 'gift']

// Correspondance thématique : le nom de la catégorie oriente le picto proposé.
const THEME_KEYWORDS: [RegExp, string][] = [
  [/mus[ée]e|exposition|galerie d[’']art/i, 'landmark'],
  [/film|s[ée]rie|cin[ée]ma|movie|netflix/i, 'film'],
  [/livre|lecture|roman|bd|manga|comic|biblioth/i, 'book'],
  [/musique|album|podcast|chanson|playlist/i, 'music'],
  [/jeu|game|gaming|console|steam/i, 'gamepad'],
  [/resto|restaurant|recette|cuisine|food|chef|gourmand/i, 'utensils'],
  [/voyage|travel|trip|vacances|avion/i, 'plane'],
  [/sport|gym|fitness|muscu|v[ée]lo|marathon/i, 'dumbbell'],
  [/photo|image|dessin|peinture|art/i, 'camera'],
  [/travail|boulot|projet|job|bureau|office/i, 'briefcase'],
  [/cadeau|gift|anniv|no[ëe]l/i, 'gift'],
  [/sant[ée]|m[ée]decin|pharma|bien-?[êe]tre/i, 'health'],
  [/maison|logement| appart|d[ée]co|jardin/i, 'home'],
  [/voiture|auto|garage|moto/i, 'car'],
  [/argent|budget|finance|compta|banque|[ée]pargne/i, 'piggy'],
  [/enfant|b[ée]b[ée]|famille|naissance/i, 'baby'],
  [/animal|chat|chien|animalerie/i, 'paw'],
  [/voyage|randonn/i, 'mountain'],
  [/course|shopping|achats|liste/i, 'cart'],
  [/id[ée]e|projet perso|apprentissage|cours/i, 'bulb'],
  [/s[ée]curit[ée]|outils|bricolage/i, 'wrench']
]

export function themeIconFor(name: string): string | null {
  for (const [pattern, icon] of THEME_KEYWORDS) {
    if (pattern.test(name)) return icon
  }
  return null
}

export function defaultCatStyle(id: string): { icon: string; color: string } {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return { icon: themeIconFor(id) ?? CAT_DEFAULT_ICONS[h % CAT_DEFAULT_ICONS.length], color: PALETTE[h % PALETTE.length] }
}
