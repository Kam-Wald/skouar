import { describe, it, expect } from 'vitest'
import { DAY, consultPdfLines, sparkline } from '../src/apps/suricate/logic'

describe('Suricate — SU6 logique pure (sparkline + consultPdfLines)', () => {
  const now = Date.now()

  it('sparkline : vide, constant, croissant', () => {
    expect(sparkline([])).toBe('')
    expect(sparkline([5, 5, 5])).toBe('   ')
    const s = sparkline([5, 4.8, 4.6])
    expect(s.length).toBe(3)
    expect(s[0]).toBe('@')
    expect(s[2]).toBe(' ')
  })

  it('consultPdfLines : sections, période, contexte, PJ choisies, courbe, traitements, signaux', () => {
    const animal = { id: 'a1', name: 'Moustique', species: 'chat', breed: 'Européen', birth: '2022-03-15', refWeight: 5, summary: 'Allergique au poulet', alertConfig: { suddenLossPct: 5, cumulativeLossPct: 10 } }
    const data = {
      medEvents: [
        { id: 'e1', at: now - 10 * DAY, kind: 'visite', motive: 'Contrôle annuel', clinic: 'Clinique du Port', result: 'Bon état', prescription: 'Vermifuge mensuel', weightMeasured: 4.6, nextAppt: now + 200 * DAY },
        { id: 'e0', at: now - 400 * DAY, kind: 'visite', motive: 'Vieux contrôle' }
      ],
      measures: [
        { id: 'm1', at: now - 20 * DAY, kind: 'poids', value: 5.0 },
        { id: 'm2', at: now - 5 * DAY, kind: 'poids', value: 4.6, note: 'un peu maussade' },
        { id: 'm0', at: now - 400 * DAY, kind: 'poids', value: 5.2 }
      ],
      treatments: [{ id: 't1', name: 'Vermifuge', active: true, dosage: '1 comprimé/jour', start: now - 3 * DAY }],
      journals: [{ id: 'j1', at: now - DAY, text: 'Il a vomi ce matin' }],
      checks: [
        { day: new Date(now).toISOString().slice(0, 10), results: { c1: false } },
        { day: new Date(now - DAY).toISOString().slice(0, 10), results: { c1: false } }
      ],
      checkItems: [{ id: 'c1', animalId: 'a1', label: 'Appétit normal', critical: true }],
      contacts: [{ name: 'Clinique Urgence 24/7', usage: 'urgence', phone: '0600000002', priority: 0 }],
      files: [
        { id: 'f1', name: 'ordonnance.pdf', kind: 'pdf', at: now - 2 * DAY },
        { id: 'f2', name: 'radio.jpg', kind: 'image', at: now - 2 * DAY }
      ]
    }
    const lines = consultPdfLines(animal, data, { days: 90, contextNote: 'Toux le matin depuis 3 jours', fileIds: ['f1'] }, now)
    const texts = lines.map((l) => l.text)

    expect(texts[0]).toContain('Consultation vétérinaire')
    expect(texts[0]).toContain('Moustique')
    expect(texts.some((t) => t.includes('Identité'))).toBe(true)
    expect(texts.some((t) => t.includes('Européen'))).toBe(true)
    expect(texts.some((t) => t.includes('poids de référence : 5 kg'))).toBe(true)
    expect(texts.some((t) => t.includes('Allergique au poulet'))).toBe(true)
    expect(texts.some((t) => t.includes('période couverte') && t.includes('90 jours'))).toBe(true)
    expect(texts.some((t) => t.includes('note de contexte : Toux le matin depuis 3 jours'))).toBe(true)
    // historique : récent oui, vieux non
    expect(texts.some((t) => t.includes('Contrôle annuel'))).toBe(true)
    expect(texts.some((t) => t.includes('Vermifuge mensuel'))).toBe(true)
    expect(texts.some((t) => t.includes('Vieux contrôle'))).toBe(false)
    // mesures : la vieille hors période
    expect(texts.some((t) => t.includes('poids : 4,6 kg') && t.includes('-8,0 %'))).toBe(true)
    expect(texts.some((t) => t.includes('5,2'))).toBe(false)
    // courbe sparkline présente (ligne font mono dédiée)
    const spark = lines.find((l) => l.font === 3)
    expect(spark).toBeTruthy()
    expect(spark!.text.length).toBe(2)
    // traitements en cours
    expect(texts.some((t) => t.includes('Vermifuge — 1 comprimé/jour'))).toBe(true)
    // signaux observés : journal + point critique
    expect(texts.some((t) => t.includes('Il a vomi ce matin'))).toBe(true)
    expect(texts.some((t) => t.includes('Appétit normal') && t.includes('2 jours de suite'))).toBe(true)
    // contacts + PJ choisie seulement
    expect(texts.some((t) => t.includes('Clinique Urgence 24/7') && t.includes('URGENCE'))).toBe(true)
    expect(texts.some((t) => t.includes('ordonnance.pdf'))).toBe(true)
    expect(texts.some((t) => t.includes('radio.jpg'))).toBe(false)
  })
})
