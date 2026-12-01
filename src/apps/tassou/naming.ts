const EXT_RE = /\.[a-z0-9]{1,10}$/i

export function cleanBaseName(name: string): string {
  const base = name.replace(EXT_RE, '').trim()
  const cleaned = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim()
  return cleaned && !/^\.+$/.test(cleaned) ? cleaned : 'conversion'
}

export function outputName(
  sourceName: string,
  targetExt: string,
  opts: { prefix?: string; suffix?: string; numbering?: boolean; taken?: Set<string> }
): string {
  const base = cleanBaseName(sourceName)
  const prefix = (opts.prefix ?? '').trim()
  const suffix = (opts.suffix ?? '').trim()
  let name = `${prefix}${prefix && !prefix.endsWith('-') && !prefix.endsWith(' ') ? '-' : ''}${base}${suffix ? (suffix.startsWith('-') || suffix.startsWith(' ') ? '' : '-') + suffix : ''}`
  if (opts.numbering) {
    let i = 2
    const taken = opts.taken ?? new Set<string>()
    while (taken.has(`${name}.${targetExt}`)) {
      name = `${base}${suffix ? (suffix.startsWith('-') || suffix.startsWith(' ') ? '' : '-') + suffix : ''}-${i}`
      i++
    }
  }
  return `${name}.${targetExt}`
}
