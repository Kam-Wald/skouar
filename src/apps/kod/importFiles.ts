import { isImageName, safeFileName } from './lib'

export const IMPORT_MAX_BYTES = 8 * 1024 * 1024

export interface PlannedImport {
  name: string
  size: number
  image: boolean
  skipped: boolean
  skipReason?: string
}

export function dedupeName(taken: Set<string>, rawName: string): string {
  const name0 = safeFileName(rawName)
  if (!taken.has(name0.toLowerCase())) return name0
  let k = 2
  let name = name0
  while (taken.has(name.toLowerCase())) {
    name = name0.replace(/(\.[^.]+)?$/, ` (${k})$1`)
    k++
  }
  return name
}

export function planImports(files: { name: string; size: number }[], existingRootNames: string[]): PlannedImport[] {
  const taken = new Set(existingRootNames.map((n) => n.toLowerCase()))
  return files.map((f) => {
    if (f.size > IMPORT_MAX_BYTES) {
      return { name: safeFileName(f.name), size: f.size, image: isImageName(f.name), skipped: true, skipReason: '> 8 Mo' }
    }
    const name = dedupeName(taken, f.name)
    taken.add(name.toLowerCase())
    return { name, size: f.size, image: isImageName(f.name), skipped: false }
  })
}
