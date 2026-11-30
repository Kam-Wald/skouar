import { describe, it, expect } from 'vitest'
import {
  DEFAULT_EXPPREF,
  webmSupported,
  batchZipName,
  webmName,
  montageFileName,
  exportName,
  batchName,
  TEMPLATES,
  applyTemplate,
  DEFAULT_EDIT
} from '../src/apps/skeud/logic'

describe('skeud SK6 — logique pure Exporter & transverses (CDC §7.E/§8.B–C)', () => {
  it('DEFAULT_EXPPREF : PNG sans perte par défaut', () => {
    expect(DEFAULT_EXPPREF).toEqual({ type: 'image/png', quality: 0.92 })
  })

  it('webmSupported : false dans jsdom (pas de MediaRecorder)', () => {
    expect(webmSupported()).toBe(false)
  })

  it('batchZipName / webmName / montageFileName', () => {
    expect(batchZipName(2)).toBe('skeud-lot-2images.zip')
    expect(batchZipName(12)).toBe('skeud-lot-12images.zip')
    expect(webmName('photo.png')).toBe('photo.webm')
    expect(montageFileName(3)).toBe('Montage 3.png')
  })

  it('exportName/batchName : extension remplacée, lot numéroté avec padding', () => {
    expect(exportName('photo.PNG', 'webp')).toBe('photo.webp')
    expect(exportName('sans-ext', 'png')).toBe('sans-ext.png')
    expect(batchName('a.jpg', 'webp', 0, 10)).toBe('a-skeud-01.webp')
    expect(batchName('a.jpg', 'webp', 9, 10)).toBe('a-skeud-10.webp')
  })

  it('applyTemplate « Carte postale » : recadrage 3:2 centré, taille 1500, polaroid + légende', () => {
    const st = applyTemplate({ ...DEFAULT_EDIT }, 800, 600, TEMPLATES.find((t) => t.id === 'carte')!, 'L1')
    expect(st.crop).toEqual({ x: 0, y: 33, w: 800, h: 533 })
    expect(st.size).toEqual({ w: 1500, h: 1000 })
    expect(st.frame.polaroid).toBe(true)
    expect(st.layers.length).toBe(1)
    if (st.layers[0].kind === 'text') expect(st.layers[0].text).toBe('Bons baisers !')
  })

  it('applyTemplate « Story 9:16 » sur image paysage : recadrage vertical centré', () => {
    const st = applyTemplate({ ...DEFAULT_EDIT }, 800, 600, TEMPLATES.find((t) => t.id === 'story')!, 'L1')
    // aspect 9/16 -> ch = 800/(9/16) = 1422 > 600 -> ch = 600, cw = 600*9/16 = 337.5 -> 338 (round)
    expect(st.crop!.h).toBe(600)
    expect(st.crop!.w).toBe(338)
    expect(st.crop!.x).toBe(Math.round((800 - 338) / 2))
    expect(st.size!.w).toBe(1080)
  })
})
