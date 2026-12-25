/** Resume Feed audio suspended by a modal, inside the closing user gesture. */
export function resumeSuspendedAudioNow(): void {
  if (typeof document === 'undefined') return
  document.querySelectorAll<HTMLAudioElement>('audio[data-p4m-suspended="1"]').forEach(audio => {
    audio.removeAttribute('data-p4m-suspended')
    if (audio.error) return
    const result = audio.play()
    if (result) result.catch(() => {})
  })
}
