import { describe, it, expect } from 'vitest'
import { parseTar, assertSafeName, applyExpansionLimits, ArchiveRefused, gunzip, MAX_TOTAL_UNCOMPRESSED } from '../src/apps/tassou/archives'
import { zipFiles, unzipFiles } from '../src/shared/zip'

const tarEntry = (name: string, content: string): Uint8Array => {
  const head = new Uint8Array(512)
  const te = new TextEncoder()
  head.set(te.encode(name), 0)
  const size = te.encode(content).length
  head.set(te.encode(size.toString(8).padStart(11, '0') + '\0'), 124)
  head.set(te.encode('ustar\0' + '00'), 257)
  head[156] = 0x30
  const data = te.encode(content)
  const pad = (512 - (size % 512)) % 512
  const out = new Uint8Array(512 + size + pad)
  out.set(head, 0)
  out.set(data, 512)
  return out
}

describe('Tassou — archives (pur)', () => {
  it('parse un TAR avec arborescence', () => {
    const tar = new Uint8Array(1024 * 3)
    const e1 = tarEntry('dossier/a.txt', 'AAA')
    const e2 = tarEntry('dossier/sous/b.txt', 'BBBBB')
    tar.set(e1, 0)
    tar.set(e2, 1024)
    const entries = parseTar(tar)
    expect(entries.map((e) => e.name)).toEqual(['dossier/a.txt', 'dossier/sous/b.txt'])
    expect(new TextDecoder().decode(entries[1].data)).toBe('BBBBB')
  })
  it('refuse les chemins dangereux', () => {
    expect(() => assertSafeName('../secret.txt')).toThrow(ArchiveRefused)
    expect(() => assertSafeName('/etc/passwd')).toThrow(ArchiveRefused)
    expect(() => assertSafeName('C:\\x')).toThrow(ArchiveRefused)
    expect(() => assertSafeName('a/b/c.txt')).not.toThrow()
  })
  it('applique les plafonds d’expansion', () => {
    expect(() => applyExpansionLimits([{ name: 'a', data: new Uint8Array(MAX_TOTAL_UNCOMPRESSED + 1) }])).toThrow(ArchiveRefused)
    expect(() => applyExpansionLimits(Array.from({ length: 1001 }, (_, i) => ({ name: `f${i}`, data: new Uint8Array(1) })))).toThrow(ArchiveRefused)
    expect(() => applyExpansionLimits([{ name: 'ok.txt', data: new Uint8Array(10) }])).not.toThrow()
  })
  it('ZIP sain : zip → unzip → rezip conserve le contenu', async () => {
    const blob = await zipFiles([
      { name: 'dossier/note.txt', data: 'Bonjour é\n' },
      { name: 'b.bin', data: new Uint8Array([1, 2, 3, 250]) }
    ])
    const entries = await unzipFiles(blob)
    expect(entries).toHaveLength(2)
    const back = await zipFiles(entries)
    const entries2 = await unzipFiles(back)
    expect(new TextDecoder().decode(entries2[0].data)).toBe('Bonjour é\n')
    expect(Array.from(entries2[1].data)).toEqual([1, 2, 3, 250])
  })
  it('gunzip roundtrip via CompressionStream', async () => {
    const CS = (globalThis as { CompressionStream?: new (f: string) => { readable: ReadableStream; writable: WritableStream } }).CompressionStream
    if (!CS) return
    const cs = new CS('gzip')
    const stream = new Blob([new TextEncoder().encode('contenu gz éà')]).stream().pipeThrough(cs)
    const gz = new Uint8Array(await new Response(stream).arrayBuffer())
    const out = await gunzip(gz)
    expect(new TextDecoder().decode(out)).toBe('contenu gz éà')
  })
})
