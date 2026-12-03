export interface EditLock {
  granted: boolean
  release: () => void
}

export async function acquireEditLock(projectId: string): Promise<EditLock> {
  const lm = (navigator as Navigator & { locks?: LockManager }).locks
  if (!lm || typeof lm.request !== 'function') return { granted: true, release: () => {} }
  return new Promise<EditLock>((resolve) => {
    void lm.request(`skouar-tres-edit:${projectId}`, { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve({ granted: false, release: () => {} })
        return
      }
      return new Promise<void>((release) => resolve({ granted: true, release }))
    }).catch(() => resolve({ granted: true, release: () => {} }))
  })
}
