import { describe, it, expect } from 'vitest'
import { SEV_RANK, gardePdfLines } from '../src/apps/suricate/logic'

describe('Suricate — SU5 logique pure (gardePdfLines)', () => {
  const data = {
    animals: [
      { id: 'a1', name: 'Moustique', species: 'chat', refWeight: 5, summary: 'Allergique au poulet', alertConfig: { suddenLossPct: 5, cumulativeLossPct: 10 } },
      { id: 'a2', name: 'Rex', species: 'chien' }
    ],
    contacts: [
      { name: 'Vétérinaire du Port', usage: 'routine', phone: '02 00 00 00 01', priority: 1 },
      { name: 'Clinique Urgence 24/7', usage: 'urgence', phone: '06 00 00 00 02', address: '1 rue des Lilas', priority: 0 }
    ],
    checkItems: [
      { animalId: null, label: 'Appétit normal', critical: true },
      { animalId: 'a1', label: 'Griffes OK' }
    ],
    gardeItems: [
      { section: 'soir', text: 'Coucher les animaux', order: 1 },
      { section: 'matin', text: 'Donner les croquettes', order: 0, animalId: 'a2' }
    ],
    foodRules: [
      { text: 'Raisins toxiques', severity: 'interdit' },
      { text: 'Lait en petite quantité', severity: 'précaution' }
    ],
    alerts: [
      { signal: 'Convulsions', delay: 'URGENCE — appeler immédiatement' },
      { signal: 'Boiterie', delay: 'Appeler si persiste plus de 24 h' }
    ]
  }

  const lines = gardePdfLines(data, Date.now())
  const texts = lines.map((l) => l.text)

  it('titre + date + toutes les sections', () => {
    expect(texts[0]).toContain('Document de garde')
    expect(texts[0]).toContain('Moustique')
    expect(texts[0]).toContain('Rex')
    const heads = texts.filter((t) => lines[texts.indexOf(t)].size === 15).map((t) => t)
    expect(heads.some((h) => h.includes('Contacts'))).toBe(true)
    expect(heads.some((h) => h.includes('Gestes qui sauvent'))).toBe(true)
    expect(heads.some((h) => h.includes('Checklists'))).toBe(true)
    expect(heads.some((h) => h.includes('Routine de garde'))).toBe(true)
    expect(heads.some((h) => h.includes('interdits'))).toBe(true)
    expect(heads.some((h) => h.includes('Particularités'))).toBe(true)
  })

  it('contacts : urgence d’abord avec son téléphone', () => {
    const iUrg = texts.findIndex((t) => t.includes('Clinique Urgence 24/7'))
    const iRout = texts.findIndex((t) => t.includes('Vétérinaire du Port'))
    expect(iUrg).toBeGreaterThanOrEqual(0)
    expect(iRout).toBeGreaterThanOrEqual(0)
    expect(iUrg).toBeLessThan(iRout)
    expect(texts[iUrg]).toContain('URGENCE 24h/24')
    expect(texts[iUrg]).toContain('06 00 00 00 02')
  })

  it('gestes qui sauvent : uniquement les signaux urgents', () => {
    expect(texts.some((t) => t.includes('Convulsions') && t.includes('URGENCE'))).toBe(true)
    expect(texts.some((t) => t.includes('Boiterie'))).toBe(false)
  })

  it('checklists générales + par animal, routine par section avec nom d’animal', () => {
    expect(texts.some((t) => t === '- [ ] Appétit normal (critique)')).toBe(true)
    expect(texts.some((t) => t === '- [ ] Griffes OK')).toBe(true)
    expect(texts.some((t) => t === '- Rex — Donner les croquettes')).toBe(true)
    expect(texts.some((t) => t === '- Coucher les animaux')).toBe(true)
  })

  it('règles alimentaires triées : interdit avant précaution, taggées', () => {
    const iI = texts.findIndex((t) => t.includes('[INTERDIT] Raisins toxiques'))
    const iP = texts.findIndex((t) => t.includes('[Précaution] Lait en petite quantité'))
    expect(iI).toBeGreaterThanOrEqual(0)
    expect(iP).toBeGreaterThan(iI)
  })

  it('particularités : espèce, poids de réf, seuils, résumé', () => {
    const m = texts.find((t) => t.startsWith('- Moustique :'))
    expect(m).toBeTruthy()
    expect(m).toContain('chat')
    expect(m).toContain('5 kg')
    expect(m).toContain('> 5 % (brutale)')
    expect(m).toContain('Allergique au poulet')
  })

  it('SEV_RANK : interdit < précaution < ok', () => {
    expect(SEV_RANK.interdit).toBeLessThan(SEV_RANK['précaution'])
    expect(SEV_RANK['précaution']).toBeLessThan(SEV_RANK.ok)
  })
})
