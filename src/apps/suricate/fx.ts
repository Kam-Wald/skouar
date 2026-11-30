export function notifyOS(title: string, body?: string): boolean {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, body ? { body } : undefined)
      return true
    }
  } catch {
    /* notifications indisponibles */
  }
  return false
}

export async function askNotifPermission(): Promise<boolean> {
  try {
    if (!('Notification' in window)) return false
    if (Notification.permission === 'granted') return true
    if (Notification.permission === 'denied') return false
    const p = await Notification.requestPermission()
    return p === 'granted'
  } catch {
    return false
  }
}
