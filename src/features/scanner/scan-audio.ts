// Local WebAudio feedback for scan events. Accepted scans play a rising
// two-tone confirmation; duplicates (a stable key already accepted in this
// session) play a low square blip. No audio assets, everything synthesized.
export class ScanAudioFeedback {
  private context: AudioContext | null = null
  private muted = false
  private volume: number

  constructor(volume = 0.5) {
    this.volume = volume
  }

  setMuted(muted: boolean): void {
    this.muted = muted
  }

  isMuted(): boolean {
    return this.muted
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume))
  }

  playAccepted(): void {
    this.tone(880, 0.12, 'sine', 0)
    this.tone(1320, 0.15, 'sine', 0.09)
  }

  playDuplicate(): void {
    this.tone(330, 0.2, 'square', 0)
  }

  dispose(): void {
    if (this.context !== null) {
      void this.context.close().catch(() => undefined)
      this.context = null
    }
  }

  private tone(
    frequency: number,
    duration: number,
    type: OscillatorType,
    delay: number,
  ): void {
    if (this.muted || this.volume <= 0) return
    if (typeof AudioContext === 'undefined') return
    this.context ??= new AudioContext()
    const context = this.context
    if (context.state === 'suspended') {
      void context.resume().catch(() => undefined)
    }
    const start = context.currentTime + delay
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(this.volume * 0.3, start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + duration)
  }
}
