/** Procedural Web Audio API sound engine for Takken Night Shift Booth (zero external audio files). */
export type DeskSoundKind =
  | 'bell'
  | 'shutter'
  | 'slam-shutter'
  | 'paper'
  | 'pickup'
  | 'circle'
  | 'uv'
  | 'dtmf'
  | 'ring'
  | 'intercom'
  | 'blip'
  | 'stamp'
  | 'catch'
  | 'printer'
  | 'siren'
  | 'citation'
  | 'breach-alarm'
  | 'turret-shot'
  | 'hit-crit'
  | 'hit-tick'
  | 'dry-fire'
  | 'mag-out'
  | 'mag-in'
  | 'bolt-rack'
  | 'handcuff'
  | 'overheat'
  | 'contradiction'
  | 'coffee'
  | 'buy'

let deskCtx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!deskCtx) deskCtx = new Ctor()
    if (deskCtx.state === 'suspended') void deskCtx.resume()
    return deskCtx
  } catch {
    return null
  }
}

function playNoiseBurst(ctx: AudioContext, now: number, dur: number, freqFrom: number, freqTo: number, peak: number) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < lengthSafe(len); i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI)
  }
  const src = ctx.createBufferSource()
  src.buffer = buf
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(freqFrom, now)
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqTo), now + dur)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(peak, now)
  gain.gain.exponentialRampToValueAtTime(0.0008, now + dur)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  src.start(now)
}

function lengthSafe(n: number): number {
  return Math.max(1, n)
}

export function playDeskSound(kind: DeskSoundKind, muted = false): void {
  if (muted) return
  const ctx = getCtx()
  if (!ctx) return
  const now = ctx.currentTime

  if (kind === 'bell') {
    const freqs = [1567.98, 3135.96, 4703.9]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now)
      gain.gain.setValueAtTime(0.09 / (idx + 1), now)
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.55 / (idx * 0.5 + 1))
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.6)
    })
    return
  }

  if (kind === 'shutter') {
    for (let i = 0; i < 6; i += 1) {
      playNoiseBurst(ctx, now + i * 0.045, 0.038, 420 + i * 65, 240, 0.055)
    }
    return
  }

  if (kind === 'slam-shutter') {
    // Heavy metallic blast-shutter crash
    playNoiseBurst(ctx, now, 0.24, 900, 140, 0.18)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(110, now)
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22)
    gain.gain.setValueAtTime(0.22, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.25)
    return
  }

  if (kind === 'paper') {
    playNoiseBurst(ctx, now, 0.16, 1900, 620, 0.065)
    return
  }

  if (kind === 'pickup') {
    playNoiseBurst(ctx, now, 0.06, 2400, 1200, 0.035)
    return
  }

  if (kind === 'uv') {
    // Tactile flashlight switch click + faint fluorescent hum
    playNoiseBurst(ctx, now, 0.025, 3200, 1400, 0.08)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(120, now + 0.02)
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.14)
    gain.gain.setValueAtTime(0.03, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + 0.02)
    osc.stop(now + 0.17)
    return
  }

  if (kind === 'dtmf') {
    // Dual-tone telephone keypad beep sequence
    const pairs: [number, number][] = [[697, 1209], [770, 1336], [852, 1477]]
    pairs.forEach(([f1, f2], idx) => {
      const start = now + idx * 0.085
      for (const f of [f1, f2]) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(f, start)
        gain.gain.setValueAtTime(0.045, start)
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.065)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(start)
        osc.stop(start + 0.07)
      }
    })
    return
  }

  if (kind === 'ring') {
    // Old office phone double-trill ring
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(440, now)
    gain.gain.setValueAtTime(0.05, now)
    gain.gain.setValueAtTime(0.001, now + 0.18)
    gain.gain.setValueAtTime(0.05, now + 0.24)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.45)
    return
  }

  if (kind === 'circle') {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(520, now)
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.065)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.09)
    return
  }

  if (kind === 'intercom') {
    playNoiseBurst(ctx, now, 0.08, 2800, 1700, 0.055)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(920, now + 0.04)
    gain.gain.setValueAtTime(0.03, now + 0.04)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now + 0.04)
    osc.stop(now + 0.12)
    return
  }

  if (kind === 'blip') {
    // Papers, Please character speech typewriter blip
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(240 + Math.random() * 90, now)
    gain.gain.setValueAtTime(0.018, now)
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.03)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.035)
    return
  }

  if (kind === 'stamp') {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(165, now)
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.12)
    gain.gain.setValueAtTime(0.3, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.16)
    playNoiseBurst(ctx, now, 0.055, 620, 180, 0.13)
    return
  }

  if (kind === 'printer') {
    for (let i = 0; i < 8; i += 1) {
      const t0 = now + i * 0.042
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(i % 2 === 0 ? 310 : 255, t0)
      gain.gain.setValueAtTime(0.03, t0)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.032)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.035)
    }
    return
  }

  if (kind === 'siren') {
    // Urgent 2-cycle lockdown alert sweep
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(480, now)
    osc.frequency.linearRampToValueAtTime(860, now + 0.22)
    osc.frequency.linearRampToValueAtTime(480, now + 0.44)
    gain.gain.setValueAtTime(0.05, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.5)
    return
  }

  if (kind === 'catch') {
    const notes = [587.33, 739.99, 880, 1174.66]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      const start = now + idx * 0.055
      osc.frequency.setValueAtTime(freq, start)
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.exponentialRampToValueAtTime(0.1, start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.2)
    })
    return
  }

  if (kind === 'breach-alarm') {
    // Dramatic red-alert shatter + urgent dual-klaxon
    playNoiseBurst(ctx, now, 0.22, 3400, 650, 0.16)
    for (let i = 0; i < 3; i += 1) {
      const start = now + i * 0.22
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(620, start)
      osc.frequency.linearRampToValueAtTime(980, start + 0.16)
      gain.gain.setValueAtTime(0.065, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.19)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.2)
    }
    return
  }

  if (kind === 'turret-shot') {
    // Punchy tactical pulse-cannon shot (GLONOSS turret feel)
    playNoiseBurst(ctx, now, 0.065, 1800, 260, 0.14)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(340 + Math.random() * 40, now)
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.075)
    gain.gain.setValueAtTime(0.11, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.09)
    return
  }

  if (kind === 'hit-crit') {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1240, now)
    osc.frequency.exponentialRampToValueAtTime(1960, now + 0.055)
    gain.gain.setValueAtTime(0.09, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.09)
    return
  }

  if (kind === 'hit-tick') {
    // Crisp FPS hitmarker tick
    playNoiseBurst(ctx, now, 0.028, 3600, 1800, 0.085)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(920, now)
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.03)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.04)
    return
  }

  if (kind === 'dry-fire') {
    playNoiseBurst(ctx, now, 0.022, 4200, 2200, 0.08)
    return
  }

  if (kind === 'mag-out') {
    // Metallic mag release click + slide out
    playNoiseBurst(ctx, now, 0.045, 2400, 900, 0.09)
    playNoiseBurst(ctx, now + 0.06, 0.08, 1200, 480, 0.065)
    return
  }

  if (kind === 'mag-in') {
    // Heavy satisfying magazine slap-in clack
    playNoiseBurst(ctx, now, 0.06, 1600, 420, 0.14)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(190, now)
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.07)
    gain.gain.setValueAtTime(0.16, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.09)
    return
  }

  if (kind === 'bolt-rack') {
    // Crisp metallic chk-chk charging handle rack!
    playNoiseBurst(ctx, now, 0.05, 3400, 1400, 0.11)
    playNoiseBurst(ctx, now + 0.095, 0.065, 2800, 950, 0.13)
    return
  }

  if (kind === 'handcuff') {
    // Authentic metallic ratchet "click-click-clack!" handcuff lock!
    const clicks = [0, 0.045, 0.09, 0.16]
    clicks.forEach((off, idx) => {
      const start = now + off
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(idx === 3 ? 2600 : 3400 + idx * 280, start)
      osc.frequency.exponentialRampToValueAtTime(900, start + 0.032)
      gain.gain.setValueAtTime(idx === 3 ? 0.16 : 0.09, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.038)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.042)
      playNoiseBurst(ctx, start, 0.025, 4200, 2200, 0.07)
    })
    return
  }

  if (kind === 'overheat') {
    playNoiseBurst(ctx, now, 0.28, 3200, 900, 0.09)
    return
  }

  if (kind === 'contradiction') {
    const notes = [440, 659.25, 880]
    notes.forEach((f, idx) => {
      const start = now + idx * 0.045
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f, start)
      gain.gain.setValueAtTime(0.055, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.18)
    })
    return
  }

  if (kind === 'coffee' || kind === 'buy') {
    const notes = kind === 'coffee' ? [523.25, 659.25, 783.99] : [659.25, 987.77, 1318.5]
    notes.forEach((f, idx) => {
      const start = now + idx * 0.055
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, start)
      gain.gain.setValueAtTime(0.075, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.2)
    })
    return
  }

  // citation
  const tones = [210, 150]
  tones.forEach((freq, idx) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    const start = now + idx * 0.18
    osc.frequency.setValueAtTime(freq, start)
    osc.frequency.linearRampToValueAtTime(freq * 0.85, start + 0.15)
    gain.gain.setValueAtTime(0.065, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + 0.17)
  })
}
