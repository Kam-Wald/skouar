import { listAll, type SrAlert, type SrAnimal, type SrCheck, type SrCheckItem, type SrContact, type SrFile, type SrFood, type SrFoodRule, type SrGardeItem, type SrJournal, type SrMeasure, type SrMedEvent, type SrReminder, type SrSchedule, type SrTreatment } from './store'

export interface SrData {
  animals: SrAnimal[]
  measures: SrMeasure[]
  checkItems: SrCheckItem[]
  checks: SrCheck[]
  journals: SrJournal[]
  medEvents: SrMedEvent[]
  treatments: SrTreatment[]
  schedules: SrSchedule[]
  alerts: SrAlert[]
  foods: SrFood[]
  foodRules: SrFoodRule[]
  contacts: SrContact[]
  gardeItems: SrGardeItem[]
  reminders: SrReminder[]
  files: SrFile[]
}

export async function loadData(): Promise<SrData> {
  const [animals, measures, checkItems, checks, journals, medEvents, treatments, schedules, alerts, foods, foodRules, contacts, gardeItems, reminders, files] =
    await Promise.all([
      listAll<SrAnimal>('animals'),
      listAll<SrMeasure>('measures'),
      listAll<SrCheckItem>('checkItems'),
      listAll<SrCheck>('checks'),
      listAll<SrJournal>('journals'),
      listAll<SrMedEvent>('medEvents'),
      listAll<SrTreatment>('treatments'),
      listAll<SrSchedule>('schedules'),
      listAll<SrAlert>('alerts'),
      listAll<SrFood>('foods'),
      listAll<SrFoodRule>('foodRules'),
      listAll<SrContact>('contacts'),
      listAll<SrGardeItem>('gardeItems'),
      listAll<SrReminder>('reminders'),
      listAll<SrFile>('files')
    ])
  return {
    animals: animals.sort((a, b) => a.createdAt - b.createdAt),
    measures,
    checkItems,
    checks,
    journals,
    medEvents,
    treatments,
    schedules,
    alerts,
    foods,
    foodRules,
    contacts,
    gardeItems,
    reminders,
    files
  }
}
