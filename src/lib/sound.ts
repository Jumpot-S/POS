let ctx: AudioContext | undefined
let enabled = true
export const setSoundEnabled = (v: boolean) => { enabled = v }
/** iOS ต้องปลดล็อกเสียงจากการแตะจอครั้งแรก */
export function unlockAudio() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return
  ctx ??= new AC()
  if (ctx.state !== 'running') void ctx.resume()
}
export function beep(ok = true) {
  navigator.vibrate?.(ok ? 60 : [80, 60, 80])
  if (!enabled || !ctx) return
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.frequency.value = ok ? 1200 : 300
  g.gain.value = 0.15
  o.connect(g).connect(ctx.destination)
  o.start()
  o.stop(ctx.currentTime + (ok ? 0.09 : 0.3))
}
