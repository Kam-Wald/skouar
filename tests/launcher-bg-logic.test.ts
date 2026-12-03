// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { existsSync, statSync, readFileSync } from 'node:fs'
import { BG_PRESETS, getPreset, launcherBgCss, livelyVeil, loadLauncherBgId, presetSwatch, saveLauncherBgId } from '../src/shared/launcherBg'

beforeEach(() => {
  localStorage.clear()
})

describe('launcher — presets de fond (logique)', () => {
  it('17 presets : 10 statiques (5 unis, 3 dégradés, 2 motifs) + 7 lively, ids uniques', () => {
    expect(BG_PRESETS.length).toBe(17)
    const statics = BG_PRESETS.filter((p) => p.kind === 'static')
    const lively = BG_PRESETS.filter((p) => p.kind === 'lively')
    expect(statics.length).toBe(10)
    expect(lively.length).toBe(7)
    expect(new Set(BG_PRESETS.map((p) => p.id)).size).toBe(17)
    for (const p of statics) {
      if (p.kind !== 'static') continue
      expect(p.light).not.toBe(p.dark)
      expect(p.light.length).toBeGreaterThan(3)
      expect(p.dark.length).toBeGreaterThan(3)
    }
    for (const p of lively) {
      if (p.kind !== 'lively') continue
      expect(p.src).toContain('launcher-bg/lively/')
      expect(p.src.endsWith('.webm')).toBe(true)
      expect(['light', 'medium', 'dark']).toContain(p.native)
    }
  })

  it('persistance par id : save/load roundtrip, id inconnu → défaut, ancien format objet → défaut', () => {
    expect(loadLauncherBgId()).toBe(BG_PRESETS[0].id)
    saveLauncherBgId('lively-03')
    expect(localStorage.getItem('skouar:launcherBg')).toBe('lively-03')
    expect(loadLauncherBgId()).toBe('lively-03')
    saveLauncherBgId('inconnu')
    expect(loadLauncherBgId()).toBe(BG_PRESETS[0].id)
    localStorage.setItem('skouar:launcherBg', JSON.stringify({ type: 'gradient', c1: '#111', c2: '#222', angle: 90 }))
    expect(loadLauncherBgId()).toBe(BG_PRESETS[0].id)
  })

  it('launcherBgCss : scrim de lisibilité + variante du mode ; lively → fond de repli', () => {
    const dark = launcherBgCss('encre', 'dark')
    const light = launcherBgCss('encre', 'light')
    expect(dark).toContain('var(--launcher-scrim)')
    expect(dark).toContain('#171819')
    expect(light).toContain('#f6f3ed')
    expect(launcherBgCss('lively-01', 'dark')).toContain('#111827')
    expect(getPreset('xxx').id).toBe(BG_PRESETS[0].id)
  })

  it('livelyVeil : ±20–30 % de luminosité seulement quand le mode diffère du natif', () => {
    const mk = (native: 'light' | 'medium' | 'dark') => ({ kind: 'lively' as const, id: 'x', name: 'x', src: 'x.webm', native, fallback: { light: '', dark: '' } })
    expect(livelyVeil(mk('dark'), 'dark')).toBe('')
    expect(livelyVeil(mk('dark'), 'light')).toBe('brightness(1.28)')
    expect(livelyVeil(mk('light'), 'dark')).toBe('brightness(0.72)')
    expect(livelyVeil(mk('medium'), 'dark')).toBe('brightness(0.8)')
    expect(livelyVeil(mk('medium'), 'light')).toBe('brightness(1.2)')
    expect(livelyVeil(mk('light'), 'light')).toBe('')
  })

  it('presetSwatch : aperçu par mode, lively = vignette locale', () => {
    expect(presetSwatch('encre', 'dark')).toContain('#171819')
    expect(presetSwatch('lively-02', 'dark')).toContain('launcher-bg/previews/lively-02.webp')
  })

  it('chaque preset lively a sa vidéo WebM dans public/launcher-bg/lively/ (1–3 Mo)', () => {
    const pub = process.cwd() + '/public/launcher-bg/lively/'
    for (const p of BG_PRESETS) {
      if (p.kind !== 'lively') continue
      const f = pub + p.id + '.webm'
      expect(existsSync(f), f).toBe(true)
      const preview = p.preview.split('/').at(-1)
      expect(existsSync(process.cwd() + '/public/launcher-bg/previews/' + preview)).toBe(true)
      const size = statSync(f).size
      expect(size).toBeGreaterThanOrEqual(1024 * 1024)
      expect(size).toBeLessThanOrEqual(3 * 1024 * 1024)
    }
  })

  it('les vidéos restent hors du précache PWA (globPatterns sans webm) et restent derrière le contenu', () => {
    const root = process.cwd()
    const viteConf = readFileSync(root + '/vite.config.ts', 'utf8')
    expect(viteConf).toContain("globPatterns")
    expect(viteConf).not.toMatch(/globPatterns[^\]]*webm/)
    const css = readFileSync(root + '/src/styles/02-launcher.css', 'utf8')
    expect(css).toMatch(/\.launcher\s*\{[^}]*isolation:\s*isolate/)
    expect(css).toMatch(/\.launcher-video\s*\{[^}]*z-index:\s*-2/)
  })
})
