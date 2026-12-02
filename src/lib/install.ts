type InstallEvent = Event & { prompt(): Promise<void> }
let deferred: InstallEvent | null = null
const subs = new Set<() => void>()
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
  subs.forEach((f) => f())
})
window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()) })
export const canInstall = () => deferred !== null
export const onInstallChange = (f: () => void) => { subs.add(f); return () => void subs.delete(f) }
export async function promptInstall() {
  await deferred?.prompt()
  deferred = null
  subs.forEach((f) => f())
}
