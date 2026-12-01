import { createAppDb, kvOf } from '../../shared/db'

export const db = createAppDb('skouar-tassou', [
  { version: 1, stores: { kv: 'id', profiles: 'id', recentJobs: 'id, createdAt' } }
])

export const kv = kvOf(db)

export const HISTORY_LIMIT = 50

export type ProfileSourceKind = 'image' | 'audio' | 'document' | 'archive' | 'any'

export interface Profile {
  id: string
  name: string
  sourceKind: ProfileSourceKind
  targetId: string
  options: Record<string, unknown>
  builtin?: boolean
  createdAt: number
}

export interface RecentJob {
  id: string
  createdAt: number
  name: string
  fromFormat: string
  toFormat: string
  fromSize: number
  toSize: number
  status: 'done' | 'error'
  note?: string
}

export interface TassouSettings {
  namingPrefix: string
  namingSuffix: string
  numbering: boolean
  stripMeta: boolean
  lastTarget: Record<string, string>
}

export const DEFAULT_SETTINGS: TassouSettings = {
  namingPrefix: '',
  namingSuffix: '',
  numbering: true,
  stripMeta: true,
  lastTarget: {}
}
