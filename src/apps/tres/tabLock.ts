export interface EditLock {
  granted: boolean
  release: () => void
}

export async function acquireEditLock(projectId: string): Promise<EditLock> {
  const lm = (navigator as Navigator & { locks?: LockManager }).locks
  if (!lm || typeof lm.request !== 'function') return { granted: true, release: () => {} }
  let releaseFn: () => void = () => {}
  try {
    const held = await lm.request(`skouar-tres-edit:${projectId}`, { ifAvailable: true }, () => new Promise<void>((res) => { releaseFn = res }))
    if (held === undefined) return { granted: false, release: () => {} }
    return { granted: true, release: () => releaseFn() }
  } catch {
    return { granted: true, release: () => {} }
  }
}
