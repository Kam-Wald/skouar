import { langOf } from './highlight'

export const TEXT_EXTS = new Set(['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'json', 'html', 'htm', 'css', 'scss', 'less', 'md', 'txt', 'py', 'rb', 'sh', 'yml', 'yaml', 'toml', 'ini', 'xml', 'svg', 'sql', 'java', 'c', 'h', 'cpp', 'cs', 'go', 'rs', 'php', 'lua', 'vue', 'svelte', 'env', 'gitignore', 'log', 'csv'])

export const fileGlyph = (name: string): string => {
  const lang = langOf(name)
  const map: Record<string, string> = {
    javascript: '🟨',
    typescript: '🟦',
    json: '🧷',
    html: '🌐',
    css: '🎨',
    markdown: '🆓',
    python: '🐍',
    bash: '⚙️',
    yaml: '📋',
    sql: '🗄️',
    text: '📄'
  }
  return map[lang] ?? '📄'
}

export const IMG_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico'])

export const isImageName = (name: string): boolean => IMG_EXTS.has((name.split('.').pop() ?? '').toLowerCase())

export const fileToDataURL = (f: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const rd = new FileReader()
    rd.onload = () => res(String(rd.result))
    rd.onerror = () => rej(rd.error)
    rd.readAsDataURL(f)
  })

export const fileToText = (f: Blob): Promise<string> =>
  new Promise((res, rej) => {
    const rd = new FileReader()
    rd.onload = () => res(String(rd.result))
    rd.onerror = () => rej(rd.error)
    rd.readAsText(f)
  })

export const isCodeName = (name: string): boolean => {
  if (TEXT_EXTS.has((name.split('.').pop() ?? '').toLowerCase())) return true
  if (isImageName(name)) return true
  return ['Dockerfile', 'Makefile', '.gitignore', '.env', 'LICENSE', 'README'].includes(name)
}

export const BIG_FILE_BYTES = 5 * 1024 * 1024

export const PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' }

export const safeFileName = (name: string): string => name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'sans-nom'
