export interface FnMeta {
  name: string
  sig: string
  desc: string
}

export const FUNC_META: Record<string, { sig: string; desc: string }> = {
  SOMME: { sig: 'SOMME(plage; …)', desc: 'Somme des valeurs numériques' },
  MOYENNE: { sig: 'MOYENNE(plage; …)', desc: 'Moyenne des valeurs numériques' },
  MIN: { sig: 'MIN(plage; …)', desc: 'Valeur minimale' },
  MAX: { sig: 'MAX(plage; …)', desc: 'Valeur maximale' },
  NB: { sig: 'NB(plage; …)', desc: 'Nombre de cellules numériques' },
  NBVAL: { sig: 'NBVAL(plage; …)', desc: 'Nombre de cellules non vides' },
  SI: { sig: 'SI(condition; alors; sinon)', desc: 'Valeur selon une condition' },
  'SI.CONDITIONS': { sig: 'SI.CONDITIONS(cond1; val1; …)', desc: 'Première condition vraie' },
  ET: { sig: 'ET(cond1; cond2; …)', desc: 'VRAI si toutes les conditions sont vraies' },
  OU: { sig: 'OU(cond1; cond2; …)', desc: 'VRAI si une condition est vraie' },
  NON: { sig: 'NON(cond)', desc: 'Négation logique' },
  RECHERCHEV: { sig: 'RECHERCHEV(valeur; table; col; approx?)', desc: 'Recherche une valeur dans un tableau' },
  'SOMME.SI': { sig: 'SOMME.SI(plage; critère; somme?)', desc: 'Somme selon un critère (jokers * ?)' },
  'NB.SI': { sig: 'NB.SI(plage; critère)', desc: 'Compte selon un critère' },
  'MOYENNE.SI': { sig: 'MOYENNE.SI(plage; critère; moyenne?)', desc: 'Moyenne selon un critère' },
  'SOMME.SI.ET': { sig: 'SOMME.SI.ET(somme; plage1; crit1; …)', desc: 'Somme selon plusieurs critères' },
  'NB.SI.ET': { sig: 'NB.SI.ET(plage1; crit1; …)', desc: 'Compte selon plusieurs critères' },
  'MOYENNE.SI.ET': { sig: 'MOYENNE.SI.ET(moyenne; plage1; crit1; …)', desc: 'Moyenne selon plusieurs critères' },
  ARRONDI: { sig: 'ARRONDI(x; n)', desc: 'Arrondi à n décimales' },
  'ARRONDI.SUP': { sig: 'ARRONDI.SUP(x; n)', desc: 'Arrondi supérieur' },
  'ARRONDI.INF': { sig: 'ARRONDI.INF(x; n)', desc: 'Arrondi inférieur' },
  ENT: { sig: 'ENT(x)', desc: 'Partie entière inférieure' },
  MOD: { sig: 'MOD(x; diviseur)', desc: 'Reste de la division' },
  ABS: { sig: 'ABS(x)', desc: 'Valeur absolue' },
  PUISSANCE: { sig: 'PUISSANCE(x; n)', desc: 'x puissance n' },
  ESTNUM: { sig: 'ESTNUM(x)', desc: 'VRAI si c’est un nombre' },
  ESTTEXTE: { sig: 'ESTTEXTE(x)', desc: 'VRAI si c’est du texte' },
  ESTVIDE: { sig: 'ESTVIDE(x)', desc: 'VRAI si la cellule est vide' },
  ESTERREUR: { sig: 'ESTERREUR(x)', desc: 'VRAI si c’est une erreur' },
  TEXTE: { sig: 'TEXTE(valeur; format)', desc: 'Formate (JJ/MM/AAAA, HH:MM…)' },
  AUJOURDHUI: { sig: 'AUJOURDHUI()', desc: 'Date du jour' },
  DATE: { sig: 'DATE(année; mois; jour)', desc: 'Date à partir de ses composantes' },
  JOUR: { sig: 'JOUR(date)', desc: 'Jour du mois' },
  MOIS: { sig: 'MOIS(date)', desc: 'Mois' },
  ANNEE: { sig: 'ANNEE(date)', desc: 'Année' },
  JOINDRE: { sig: 'JOINDRE(séparateur; texte1; …)', desc: 'Concatène avec un séparateur' },
  CONCAT: { sig: 'CONCAT(texte1; …)', desc: 'Concatène des textes' },
  NBCAR: { sig: 'NBCAR(texte)', desc: 'Nombre de caractères' },
  GAUCHE: { sig: 'GAUCHE(texte; n)', desc: 'n premiers caractères' },
  DROITE: { sig: 'DROITE(texte; n)', desc: 'n derniers caractères' },
  STXT: { sig: 'STXT(texte; début; n)', desc: 'Extrait de n caractères' }
}

export function fnPrefixAt(text: string): string {
  if (!text.startsWith('=')) return ''
  const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(text)
  if (!m) return ''
  const w = m[1]
  if (/^[A-Za-z]+\d+$/.test(w)) return ''
  const before = text.slice(0, m.index)
  if (/[0-9.)\]]$/.test(before)) return ''
  return w.toUpperCase()
}

export function suggestFns(prefix: string): FnMeta[] {
  if (!prefix) return []
  return Object.entries(FUNC_META)
    .filter(([n]) => n.startsWith(prefix) && n !== prefix)
    .map(([name, meta]) => ({ name, sig: meta.sig, desc: meta.desc }))
    .slice(0, 8)
}

export function completeFn(text: string, name: string): string {
  const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(text)
  const base = m ? text.slice(0, m.index) : text
  return `${base}${name}(`
}

export function insertRef(text: string, key: string, prev: string | null, shift: boolean): string {
  if (shift && prev) {
    const t = text.endsWith(prev) ? text.slice(0, text.length - prev.length) : text
    return `${t}${prev}:${key}`
  }
  return text + key
}
