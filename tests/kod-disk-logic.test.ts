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

type FakeFile = {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  createWritable?(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>
  _set(text: string, mtime: number): void
}

function mkFile(name: string, text: string, mtime: number, log?: string[]): FakeFile {
  let cur = { text, mtime }
  return {
    kind: 'file',
    name,
    getFile: async () => new File([cur.text], name, { lastModified: cur.mtime }),
    createWritable: async () => ({
      write: async (d: string) => {
        if (log) log.push(d)
        cur = { text: d, mtime: cur.mtime }
      },
      close: async () => {}
    }),
    _set: (t, m) => {
      cur = { text: t, mtime: m }
    }
  }
}

type FakeDir = { kind: 'directory'; name: string; values(): AsyncGenerator<FakeFile | FakeDir> }

function mkDir(name: string, children: (FakeFile | FakeDir)[]): FakeDir {
  return {
    kind: 'directory',
    name,
    values: async function* () {
      for (const c of children) yield c
    }
  }
}

describe('Kod — disque réel (logique pure, CDC §5)', () => {
  it('scanDir : récursif, ignore node_modules/.git, filtre isCodeName, mtime, tri dossiers d\'abord (fr)', async () => {
    const { scanDir } = await import('../src/apps/kod/disk')
    const root = mkDir('demo', [
      mkFile('zeta.ts', 'z', 30),
      mkDir('node_modules', [mkFile('dep.ts', 'x', 1)]),
      mkDir('.git', [mkFile('HEAD', 'x', 1)]),
      mkDir('sub', [mkFile('b.md', 'b', 20), mkFile('a.py', 'a', 10)]),
      mkFile('image.png', 'PNG', 40),
      mkFile('data.bin', 'bin', 50)
    ])
    const tree = await scanDir(root as never, '')
    const names = tree.map((e) => e.name)
    expect(names).toEqual(['sub', 'image.png', 'zeta.ts'])
    expect(tree[0].children?.map((c) => c.name)).toEqual(['a.py', 'b.md'])
    expect(tree[1].kind).toBe('file')
    expect(tree[1].handle).toBeTruthy()
    expect(tree[1].mtime).toBe(40)
    expect(tree[2].key).toBe('real:zeta.ts')
    expect(tree[2].path).toBe('zeta.ts')
    const sub = tree[0]
    expect(sub.children?.[1].path).toBe('sub/b.md')
    expect(sub.children?.[1].key).toBe('real:sub/b.md')
  })

  it('flattenDisk : liste plate des fichiers uniquement', async () => {
    const { flattenDisk, scanDir } = await import('../src/apps/kod/disk')
    const root = mkDir('r', [mkDir('d', [mkFile('x.ts', 'x', 1), mkDir('e', [mkFile('y.ts', 'y', 2)])]), mkFile('z.ts', 'z', 3)])
    const flat = flattenDisk(await scanDir(root as never, ''))
    expect(flat.map((f) => f.path).sort()).toEqual(['d/e/y.ts', 'd/x.ts', 'z.ts'])
  })

  it('diffMtimes : changed / added / removed', async () => {
    const { diffMtimes } = await import('../src/apps/kod/disk')
    const d = diffMtimes({ a: 1, b: 2, c: 3 }, { a: 1, b: 20, d: 4 })
    expect(d.changed).toEqual(['b'])
    expect(d.added).toEqual(['d'])
    expect(d.removed).toEqual(['c'])
  })

  it('planExternal : buffer propre → reload, buffer sale → conflict, sinon none (CDC §5.B)', async () => {
    const { planExternal } = await import('../src/apps/kod/disk')
    expect(planExternal(false, true)).toBe('reload')
    expect(planExternal(true, true)).toBe('conflict')
    expect(planExternal(false, false)).toBe('none')
    expect(planExternal(true, false)).toBe('none')
  })

  it('diskKey / diskBaseName / diskDirKey', async () => {
    const { diskKey, diskBaseName, diskDirKey } = await import('../src/apps/kod/disk')
    expect(diskKey('sub/a.ts')).toBe('real:sub/a.ts')
    expect(diskBaseName('sub/a.ts')).toBe('a.ts')
    expect(diskBaseName('a.ts')).toBe('a.ts')
    expect(diskDirKey('sub')).toBe('disk:sub')
  })

  it('readHandleText : texte via FileReader, image en data-URL', async () => {
    const { readHandleText } = await import('../src/apps/kod/disk')
    const f = mkFile('a.ts', 'const x = 1\n', 1)
    expect(await readHandleText(f as never, 'a.ts')).toBe('const x = 1\n')
    const img = mkFile('p.png', 'PNGDATA', 2)
    const url = await readHandleText(img as never, 'p.png')
    expect(url.startsWith('data:')).toBe(true)
    expect(url).toContain('base64')
  })

  it('writeHandle : createWritable → write → close', async () => {
    const { writeHandle, readHandleText } = await import('../src/apps/kod/disk')
    const log: string[] = []
    const f = mkFile('a.ts', 'old', 1, log)
    await writeHandle(f as never, 'new content')
    expect(log).toEqual(['new content'])
    expect(await readHandleText(f as never, 'a.ts')).toBe('new content')
  })
})
