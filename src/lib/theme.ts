// ธีมสว่าง/มืด เก็บแยกต่อเครื่อง
export type Theme = 'auto' | 'light' | 'dark'
const KEY = 'pos-theme'
const system = matchMedia('(prefers-color-scheme: dark)')

export function getTheme(): Theme {
  const t = localStorage.getItem(KEY)
  return t === 'light' || t === 'dark' ? t : 'auto'
}
function paint() {
  const t = getTheme()
  const dark = t === 'dark' || (t === 'auto' && system.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1120' : '#1d4ed8')
}
export function saveTheme(t: Theme) {
  localStorage.setItem(KEY, t)
  paint()
}
export function applyTheme() {
  paint()
  system.addEventListener('change', paint)
}
