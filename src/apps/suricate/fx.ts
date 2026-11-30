export function notifyOS(title: string): void {
  try {
    if ('Notification' in window && Notification.permission === 'granted') new Notification(title)
  } catch {
    /* notifications indisponibles */
  }
}

export async function askNotifPermission(): Promise<void> {
  try {
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission()
  } catch {
    /* idem */
  }
}
