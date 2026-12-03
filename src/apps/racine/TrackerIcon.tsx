import { Activity, BatteryCharging, CalendarDays, ClipboardPen, HeartPulse, ListChecks, Moon, Pill, Scale, Smile, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { EventType } from './store'

const trackerIcons: Partial<Record<EventType, LucideIcon>> = {
  moral: Smile, energie: BatteryCharging, poids: Scale, crise: TriangleAlert, sommeil: Moon,
  symptome: Activity, habitude: ListChecks, traitement: Pill, constante: HeartPulse, note: ClipboardPen, cycle: CalendarDays
}

export default function TrackerIcon({ tracker }: { tracker: EventType }): JSX.Element {
  const Icon = trackerIcons[tracker] ?? Activity
  return <span className="ra-tracker-icon" aria-hidden><Icon size={20} /></span>
}
