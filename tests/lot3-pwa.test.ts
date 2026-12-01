import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

describe('lot 3 — PWA hors ligne : le worker PDF.js doit être dans le précache Workbox', () => {
  it('vite.config : globPatterns couvre les .mjs (worker pdfjs)', () => {
    const cfg = readFileSync('vite.config.ts', 'utf8')
    const m = cfg.match(/globPatterns:\s*\[([^\]]*)\]/)
    expect(m).toBeTruthy()
    expect(m![1]).toContain('mjs')
  })

  it('Marge : le worker pdfjs est importé via ?url (émis en asset) et branché sur GlobalWorkerOptions', () => {
    const pdf = readFileSync('src/apps/marge/pdf.ts', 'utf8')
    expect(pdf).toMatch(/pdf\.worker\.min\.mjs\?url/)
    expect(pdf).toMatch(/GlobalWorkerOptions\.workerSrc\s*=\s*workerUrl/)
  })

  it('les ressources pdfjs publiques (cmaps, polices) sont dans le périmètre du précache', () => {
    const cfg = readFileSync('vite.config.ts', 'utf8')
    const m = cfg.match(/globPatterns:\s*\[([^\]]*)\]/)![1]
    for (const ext of ['bcmap', 'pfb', 'ttf']) expect(m).toContain(ext)
    expect(readdirSync('public/pdfjs/cmaps').filter((f) => f.endsWith('.bcmap')).length).toBeGreaterThan(100)
    expect(readdirSync('public/pdfjs/standard_fonts').filter((f) => f.endsWith('.pfb')).length).toBeGreaterThanOrEqual(10)
  })
})
