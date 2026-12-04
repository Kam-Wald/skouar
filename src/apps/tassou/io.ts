import type Dexie from 'dexie'
import { kvOf } from '../../shared/db'
import type { Profile, RecentJob, TassouSettings } from './store'

export const IO_VERSION = 1

export interface TassouBackup {
  app: 'tassou'
  version: number
  exportedAt: number
  profiles: Profile[]
  recentJobs: RecentJob[]
  settings: Partial<TassouSettings>
}

export function exportData(profiles: Profile[], recentJobs: RecentJob[], settings: Partial<TassouSettings>): string {
  const data: TassouBackup = { app: 'tassou', version: IO_VERSION, exportedAt: Date.now(), profiles, recentJobs, settings }
  return JSON.stringify(data, null, 2)
}

export function parseBackup(json: string): TassouBackup {
  let v: unknown
  try {
    v = JSON.parse(json)
  } catch {
    throw new Error('JSON illisible')
  }
  const b = v as Partial<TassouBackup> | null
  if (!b || typeof b !== 'object' || b.app !== 'tassou' || !Array.isArray(b.profiles) || !Array.isArray(b.recentJobs)) {
    throw new Error('Fichier non reconnu : pas une sauvegarde Tassou')
  }
  return b as TassouBackup
}

export async function importData(db: Dexie, json: string): Promise<{ profiles: number; recentJobs: number }> {
  const b = parseBackup(json)
  await db.transaction('rw', ['profiles', 'recentJobs', 'kv'], async () => {
    await db.table<Profile, string>('profiles').clear()
    await db.table<RecentJob, string>('recentJobs').clear()
    if (b.profiles.length) await db.table<Profile, string>('profiles').bulkPut(b.profiles)
    if (b.recentJobs.length) await db.table<RecentJob, string>('recentJobs').bulkPut(b.recentJobs)
    if (b.settings && typeof b.settings === 'object' && !Array.isArray(b.settings)) await kvOf(db).saveKV('settings', b.settings)
  })
  return { profiles: b.profiles.length, recentJobs: b.recentJobs.length }
}

export function backupFileName(d = new Date()): string {
  return `tassou-sauvegarde-${d.toISOString().slice(0, 10)}.json`
}
