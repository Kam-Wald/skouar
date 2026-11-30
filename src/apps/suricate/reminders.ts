import { notify } from '../../shared/notify'
import { dueReminders } from './logic'
import { notifyOS } from './fx'
import { listAll, type SrReminder } from './store'

export async function tickReminders(notified: Set<string>, now = Date.now()): Promise<number> {
  const rems = await listAll<SrReminder>('reminders')
  const due = dueReminders(rems, now, 90000)
  let n = 0
  for (const r of due) {
    if (notified.has(r.id)) continue
    notified.add(r.id)
    n++
    if (!notifyOS('🔔 Rappel — Skouar', r.message)) notify(`🔔 Rappel : ${r.message}`)
  }
  return n
}
