// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import 'fake-indexeddb/auto'

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((q: string) => ({
      matches: false, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia
  }
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

describe('Kod — sticky scroll & typewriter (logique pure, CDC §6.I/§6.J)', () => {
  it('stickyLine : signature englobante (indentation inférieure), lignes vides ignorées', async () => {
    const { stickyLine, indentOf } = await import('../src/apps/kod/sticky')
    const lines = ['function f() {', '  const a = 1', '  return a', '}']
    expect(stickyLine(lines, 2)).toBe(0)
    expect(stickyLine(lines, 0)).toBe(null)
    expect(stickyLine(lines, 3)).toBe(0)
    const withBlank = ['class A {', '', '  m() {', '    x()']
    expect(stickyLine(withBlank, 3)).toBe(2)
    expect(stickyLine(['a', 'b', 'c', 'd'], 3)).toBe(2)
    expect(indentOf('    x')).toBe(4)
    expect(indentOf('\tx')).toBe(2)
    expect(indentOf('x')).toBe(0)
  })

  it('firstVisibleLine / typewriterScrollTop', async () => {
    const { firstVisibleLine, typewriterScrollTop, lineHeightOf } = await import('../src/apps/kod/sticky')
    expect(lineHeightOf(13)).toBeCloseTo(20.15)
    expect(firstVisibleLine(60.45, 13)).toBe(3)
    expect(firstVisibleLine(0, 13)).toBe(0)
    expect(typewriterScrollTop(3, 13, 0)).toBeCloseTo(60.45)
    expect(typewriterScrollTop(3, 13, 400)).toBe(0)
    expect(typewriterScrollTop(10, 13, 400)).toBeCloseTo(10 * 20.15 - 160)
  })
})
