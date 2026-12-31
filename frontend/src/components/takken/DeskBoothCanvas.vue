<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useTakkenDisplay } from '@/utils/takkenI18n'
import type { ImpostorAnomalyType } from '@/utils/takkenDeskImpostorForm'
import { drawCuffedHands } from '@/utils/takkenCuffedHands'
import suitDarkUrl from '@/assets/desk-portraits/suit-dark.jpg'
import blazerBlueUrl from '@/assets/desk-portraits/blazer-blue.jpg'
import suitBrownUrl from '@/assets/desk-portraits/suit-brown.jpg'
import glassesUrl from '@/assets/desk-portraits/glasses.jpg'
import elderUrl from '@/assets/desk-portraits/elder.jpg'
import helmetUrl from '@/assets/desk-portraits/helmet.jpg'
import casualUrl from '@/assets/desk-portraits/casual.jpg'
import buyerSharpUrl from '@/assets/desk-portraits/buyer-sharp.jpg'
import homemakerUrl from '@/assets/desk-portraits/homemaker.jpg'
import attorneyUrl from '@/assets/desk-portraits/attorney.jpg'
import landlordMidUrl from '@/assets/desk-portraits/landlord-mid.jpg'
import execWomanUrl from '@/assets/desk-portraits/exec-woman.jpg'
import policeLeftUrl from '@/assets/desk-portraits/police-left.jpg'
import policeRightUrl from '@/assets/desk-portraits/police-right.jpg'

export type BoothMood = 'neutral' | 'sweating' | 'busted' | 'smug' | 'happy' | 'offended'

const props = defineProps<{
  visitorKey: string
  avatarStyle: string
  mood: BoothMood
  isFake: boolean
  shiftClock: string
  bpm: number
  isSpeaking: boolean
  uvActive: boolean
  mouseNormX: number
  mouseNormY: number
  sirenActive?: boolean
  lockdownActive?: boolean
  pokerFace?: boolean
  paused?: boolean
  anomalyType?: ImpostorAnomalyType
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const { t } = useTakkenDisplay()

const PORTRAIT_URLS: Record<string, string> = {
  'suit-dark': suitDarkUrl,
  'blazer-blue': blazerBlueUrl,
  'suit-brown': suitBrownUrl,
  glasses: glassesUrl,
  elder: elderUrl,
  helmet: helmetUrl,
  casual: casualUrl,
  'buyer-sharp': buyerSharpUrl,
  homemaker: homemakerUrl,
  attorney: attorneyUrl,
  'landlord-mid': landlordMidUrl,
  'exec-woman': execWomanUrl,
  'police-left': policeLeftUrl,
  'police-right': policeRightUrl,
}

/**
 * Extracts a crisp anti-aliased cutout of each portrait on an offscreen canvas using
 * border-seeded BFS flood-fill so the character stands naturally INSIDE the unified
 * Tokyo rain skyline instead of inside a dark box.
 */
function buildCutoutCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const w = img.naturalWidth || 512
  const h = img.naturalHeight || 512
  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const octx = off.getContext('2d', { willReadFrequently: true })
  if (!octx) return off
  octx.drawImage(img, 0, 0, w, h)

  try {
    const imgData = octx.getImageData(0, 0, w, h)
    const data = imgData.data

    // Sample 6 upper-border pixels to get the exact slate background RGB for this image
    const sampleCoords = [
      [6, 6],
      [w - 7, 6],
      [Math.floor(w * 0.2), 6],
      [Math.floor(w * 0.8), 6],
      [6, Math.floor(h * 0.22)],
      [w - 7, Math.floor(h * 0.22)],
    ]
    let sumR = 0
    let sumG = 0
    let sumB = 0
    for (const [sx, sy] of sampleCoords) {
      const idx = (sy! * w + sx!) * 4
      sumR += data[idx]!
      sumG += data[idx + 1]!
      sumB += data[idx + 2]!
    }
    const bgR = sumR / sampleCoords.length
    const bgG = sumG / sampleCoords.length
    const bgB = sumB / sampleCoords.length
    const bgLuma = bgR * 0.299 + bgG * 0.587 + bgB * 0.114

    const visited = new Uint8Array(w * h)
    const removed = new Uint8Array(w * h)
    const queue = new Int32Array(w * h)
    let head = 0
    let tail = 0

    const isBgPixel = (pos: number): boolean => {
      const idx = pos * 4
      const r = data[idx]!
      const g = data[idx + 1]!
      const b = data[idx + 2]!
      const dr = Math.abs(r - bgR)
      const dg = Math.abs(g - bgG)
      const db = Math.abs(b - bgB)
      const luma = r * 0.299 + g * 0.587 + b * 0.114
      // Match uniform slate background while stopping cleanly at black ink outlines & warm rim lighting
      return dr + dg + db < 44 && Math.max(dr, dg, db) < 22 && luma >= bgLuma - 12
    }

    const seed = (x: number, y: number) => {
      const pos = y * w + x
      if (!visited[pos] && isBgPixel(pos)) {
        visited[pos] = 1
        removed[pos] = 1
        queue[tail++] = pos
      }
    }

    // Seed top edge & upper sides (avoid bottom corners where dark coats meet frame edge)
    for (let x = 0; x < w; x += 1) seed(x, 0)
    const sideLimit = Math.floor(h * 0.68)
    for (let y = 0; y < sideLimit; y += 1) {
      seed(0, y)
      seed(w - 1, y)
    }

    while (head < tail) {
      const pos = queue[head++]!
      const x = pos % w
      const y = (pos - x) / w
      const neighbors = [
        x > 0 ? pos - 1 : -1,
        x < w - 1 ? pos + 1 : -1,
        y > 0 ? pos - w : -1,
        y < h - 1 ? pos + w : -1,
      ]
      for (const n of neighbors) {
        if (n >= 0 && !visited[n]) {
          visited[n] = 1
          if (isBgPixel(n)) {
            removed[n] = 1
            queue[tail++] = n
          }
        }
      }
    }

    // Apply transparency + 2-pixel smooth silhouette feathering so edges are silky smooth
    for (let i = 0; i < w * h; i += 1) {
      if (removed[i]) {
        data[i * 4 + 3] = 0
      }
    }

    // Soften 1-pixel rim right next to removed background
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const pos = y * w + x
        if (removed[pos]) continue
        const adjRemoved =
          removed[pos - 1]! + removed[pos + 1]! + removed[pos - w]! + removed[pos + w]!
        if (adjRemoved > 0) {
          const idx = pos * 4
          const dist =
            Math.abs(data[idx]! - bgR) +
            Math.abs(data[idx + 1]! - bgG) +
            Math.abs(data[idx + 2]! - bgB)
          if (dist < 68) {
            data[idx + 3] = Math.round(data[idx + 3]! * (adjRemoved >= 2 ? 0.38 : 0.68))
          }
        }
      }
    }

    octx.putImageData(imgData, 0, 0)
  } catch {
    // Keep original image gracefully if getImageData fails
  }
  return off
}

const cutoutCache: Record<string, HTMLCanvasElement> = {}
if (typeof Image !== 'undefined') {
  for (const [key, url] of Object.entries(PORTRAIT_URLS)) {
    const img = new Image()
    img.onload = () => {
      cutoutCache[key] = buildCutoutCanvas(img)
    }
    img.src = url
  }
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  size: number
  gravity: number
}

interface RainStreak {
  x: number
  y: number
  len: number
  speed: number
  depth: number // 0.35..1
}

interface GlassDrop {
  x: number
  y: number
  r: number
  vy: number
  wobblePhase: number
  trail: number
}

interface BokehLight {
  x: number // 0..1 normalized
  y: number // 0..1 normalized
  r: number
  color: string
  phase: number
  speed: number
}

interface Building {
  x: number // normalized 0..1
  w: number
  h: number
  depth: number // 0 = far, 1 = mid
  litSeed: number
}

const particles: Particle[] = []
const rainStreaks: RainStreak[] = Array.from({ length: 92 }, (_, i) => {
  const depth = i < 48 ? 0.35 + Math.random() * 0.3 : 0.7 + Math.random() * 0.3
  return {
    x: Math.random(),
    y: Math.random(),
    len: 14 + depth * 28,
    speed: 4.5 + depth * 8.5,
    depth,
  }
})

const glassDrops: GlassDrop[] = Array.from({ length: 24 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 1.6 + Math.random() * 3.1,
  vy: 0.08 + Math.random() * 0.55,
  wobblePhase: Math.random() * Math.PI * 2,
  trail: 10 + Math.random() * 34,
}))

const bokehLights: BokehLight[] = [
  { x: 0.09, y: 0.62, r: 26, color: 'rgba(251, 191, 36, 0.24)', phase: 0.2, speed: 0.015 },
  { x: 0.19, y: 0.44, r: 18, color: 'rgba(56, 189, 248, 0.24)', phase: 1.4, speed: 0.021 },
  { x: 0.45, y: 0.52, r: 30, color: 'rgba(244, 63, 94, 0.2)', phase: 2.3, speed: 0.014 },
  { x: 0.58, y: 0.38, r: 24, color: 'rgba(56, 189, 248, 0.26)', phase: 0.7, speed: 0.018 },
  { x: 0.72, y: 0.58, r: 34, color: 'rgba(251, 191, 36, 0.22)', phase: 3.1, speed: 0.012 },
  { x: 0.84, y: 0.42, r: 22, color: 'rgba(167, 139, 250, 0.24)', phase: 4.0, speed: 0.019 },
  { x: 0.91, y: 0.68, r: 28, color: 'rgba(244, 63, 94, 0.18)', phase: 5.1, speed: 0.016 },
  { x: 0.64, y: 0.74, r: 20, color: 'rgba(52, 211, 153, 0.2)', phase: 1.9, speed: 0.02 },
]

const skylineBuildings: Building[] = [
  { x: -0.02, w: 0.08, h: 0.56, depth: 0, litSeed: 1 },
  { x: 0.06, w: 0.07, h: 0.72, depth: 0, litSeed: 2 },
  { x: 0.13, w: 0.09, h: 0.48, depth: 0, litSeed: 3 },
  { x: 0.23, w: 0.08, h: 0.66, depth: 0, litSeed: 4 },
  { x: 0.35, w: 0.1, h: 0.78, depth: 0, litSeed: 5 },
  { x: 0.47, w: 0.09, h: 0.58, depth: 0, litSeed: 6 },
  { x: 0.57, w: 0.11, h: 0.84, depth: 0, litSeed: 7 },
  { x: 0.69, w: 0.09, h: 0.62, depth: 0, litSeed: 8 },
  { x: 0.79, w: 0.1, h: 0.75, depth: 0, litSeed: 9 },
  { x: 0.9, w: 0.12, h: 0.64, depth: 0, litSeed: 10 },
  // Midground silhouettes
  { x: 0.02, w: 0.07, h: 0.44, depth: 1, litSeed: 11 },
  { x: 0.41, w: 0.08, h: 0.46, depth: 1, litSeed: 12 },
  { x: 0.63, w: 0.08, h: 0.52, depth: 1, litSeed: 13 },
  { x: 0.83, w: 0.11, h: 0.49, depth: 1, litSeed: 14 },
]

const ecgHistory: number[] = new Array(76).fill(0)

let rafId = 0
let resizeObserver: ResizeObserver | null = null
let logicalW = 760
let logicalH = 380
let frame = 0
let shutterProgress = 0 // 0 = 100% CLOSED, 1 = 100% OPEN
let targetShutter = 1
let shutterHoldFrames = 0
let shutterLocked = false
let slamSparkFired = false
let walkNormX = -0.18
let shakeMag = 0
let flashColor = ''
let flashAlpha = 0
let floatText = ''
let floatTextColor = '#86efac'
let floatTextY = 160
let floatTextAlpha = 0
let ecgPhase = 0
let glassCrackAlpha = 0
let lightningAlpha = 0
let nextLightningFrame = 420

type ExitAnim = 'none' | 'approve-bow' | 'escort-busted' | 'smug-slip' | 'angry-leave'
let exitAnim: ExitAnim = 'none'
let exitFrame = 0
let visitorAlpha = 1
let officerLeftX = -0.3
let officerRightX = 1.3

function spawnBurst(x: number, y: number, color: string, count = 28) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2
    const speed = 1.8 + Math.random() * 6
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.6,
      life: 1,
      maxLife: 24 + Math.random() * 24,
      color,
      size: 1.8 + Math.random() * 3.8,
      gravity: 0.16,
    })
  }
}

function spawnShutterSparks() {
  for (let i = 0; i < 48; i += 1) {
    particles.push({
      x: 24 + Math.random() * (logicalW - 48),
      y: logicalH - 14,
      vx: (Math.random() - 0.5) * 7.5,
      vy: -2 - Math.random() * 5.2,
      life: 1,
      maxLife: 20 + Math.random() * 20,
      color: i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#fb923c' : '#e2e8f0',
      size: 1.6 + Math.random() * 2.6,
      gravity: 0.22,
    })
  }
}

function triggerEffect(
  kind: 'enter' | 'interrogate' | 'phone' | 'approve-ok' | 'catch-ok' | 'missed-fake' | 'false-reject' | 'citation',
  label = '',
) {
  const cx = logicalW * 0.34
  const cy = logicalH * 0.46
  if (kind === 'enter') {
    shutterProgress = 0
    shutterHoldFrames = 9
    targetShutter = 1
    shutterLocked = false
    slamSparkFired = false
    walkNormX = -0.16
    visitorAlpha = 1
    exitAnim = 'none'
    exitFrame = 0
    officerLeftX = -0.3
    officerRightX = 1.3
    glassCrackAlpha = 0
    return
  }
  if (kind === 'interrogate') {
    shakeMag = 4
    flashColor = '#38bdf8'
    flashAlpha = 0.14
    spawnBurst(cx, cy, '#38bdf8', 14)
    return
  }
  if (kind === 'phone') {
    flashColor = '#fbbf24'
    flashAlpha = 0.1
    return
  }
  if (kind === 'approve-ok') {
    shakeMag = 4
    flashColor = '#10b981'
    flashAlpha = 0.16
    exitAnim = 'approve-bow'
    exitFrame = 0
    spawnBurst(cx, cy + 16, '#34d399', 24)
    spawnBurst(cx, cy - 10, '#fde68a', 14)
    floatText = label || '+¥30,000'
    floatTextColor = '#6ee7b7'
    floatTextY = cy
    floatTextAlpha = 1
    return
  }
  if (kind === 'catch-ok') {
    shakeMag = 14
    flashColor = '#ef4444'
    flashAlpha = 0.26
    // First watch shock + 2 security silhouettes haul the impostor away, THEN slam the 100% blast shutter!
    exitAnim = 'escort-busted'
    exitFrame = 0
    officerLeftX = -0.18
    officerRightX = 0.86
    shutterLocked = true
    slamSparkFired = false
    glassCrackAlpha = 0.65
    spawnBurst(cx, cy, '#fbbf24', 32)
    spawnBurst(cx, cy, '#ef4444', 24)
    floatText = label || 'LOCKED // BUSTED!'
    floatTextColor = '#fde047'
    floatTextY = cy - 18
    floatTextAlpha = 1
    return
  }
  if (kind === 'missed-fake') {
    shakeMag = 11
    flashColor = '#e11d48'
    flashAlpha = 0.26
    exitAnim = 'smug-slip'
    exitFrame = 0
    spawnBurst(cx, cy, '#f43f5e', 26)
    floatText = label || 'IMPOSTOR ESCAPED!'
    floatTextColor = '#fda4af'
    floatTextY = cy - 12
    floatTextAlpha = 1
    return
  }
  if (kind === 'false-reject') {
    shakeMag = 12
    flashColor = '#e11d48'
    flashAlpha = 0.28
    exitAnim = 'angry-leave'
    exitFrame = 0
    spawnBurst(cx, cy, '#f43f5e', 24)
    floatText = label || 'CITATION -1'
    floatTextColor = '#fda4af'
    floatTextY = cy - 12
    floatTextAlpha = 1
    return
  }
  shakeMag = 13
  flashColor = '#e11d48'
  flashAlpha = 0.3
  exitAnim = 'smug-slip'
  exitFrame = 0
  spawnBurst(cx, cy, '#f43f5e', 30)
  floatText = label || 'CITATION -1'
  floatTextColor = '#fda4af'
  floatTextY = cy - 10
  floatTextAlpha = 1
}

defineExpose({ triggerEffect })

watch(
  () => props.visitorKey,
  () => {
    triggerEffect('enter')
  },
)

function drawTokyoRainSkyline(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  const px = (props.mouseNormX - 0.5) * -14
  const py = (props.mouseNormY - 0.5) * -6

  // Cinematic Tokyo midnight rain atmosphere
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#050914')
  sky.addColorStop(0.45, '#0b152a')
  sky.addColorStop(0.82, '#142240')
  sky.addColorStop(1, '#1d2b4a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)

  // Distant subtle storm lightning flash
  if (t >= nextLightningFrame) {
    lightningAlpha = 0.22
    nextLightningFrame = t + 540 + Math.floor(Math.random() * 520)
  }
  if (lightningAlpha > 0.005) {
    ctx.fillStyle = `rgba(186, 230, 253, ${lightningAlpha})`
    ctx.fillRect(0, 0, W, H)
    lightningAlpha *= 0.86
  }

  // Horizon atmospheric urban glow
  const horizonGlow = ctx.createRadialGradient(W * 0.62 + px * 0.5, H * 0.92, 20, W * 0.62, H * 0.85, W * 0.65)
  horizonGlow.addColorStop(0, 'rgba(56, 189, 248, 0.2)')
  horizonGlow.addColorStop(0.45, 'rgba(99, 102, 241, 0.1)')
  horizonGlow.addColorStop(1, 'rgba(5, 9, 20, 0)')
  ctx.fillStyle = horizonGlow
  ctx.fillRect(0, 0, W, H)

  // Layered Tokyo skyscraper silhouettes + subtle office window lights
  for (const b of skylineBuildings) {
    const parallaxFactor = b.depth === 0 ? 0.35 : 0.72
    const bx = b.x * W + px * parallaxFactor
    const bw = b.w * W
    const bh = b.h * H
    const by = H - bh + py * parallaxFactor * 0.5

    ctx.fillStyle = b.depth === 0 ? 'rgba(9, 15, 29, 0.78)' : 'rgba(6, 10, 20, 0.92)'
    ctx.fillRect(bx, by, bw, bh + 20)

    // Subtle roof red aviation beacon on tall towers
    if (b.h > 0.7) {
      const blink = 0.35 + Math.max(0, Math.sin(t * 0.06 + b.litSeed)) * 0.65
      ctx.fillStyle = `rgba(244, 63, 94, ${blink})`
      ctx.beginPath()
      ctx.arc(bx + bw * 0.5, by - 4, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }

    // Soft distant window grid
    const cols = Math.max(3, Math.floor(bw / 11))
    const rows = Math.max(5, Math.floor(bh / 14))
    for (let r = 1; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const hash = Math.sin(b.litSeed * 91.7 + r * 17.3 + c * 31.1)
        if (hash > 0.52) {
          ctx.fillStyle = hash > 0.84
            ? 'rgba(125, 211, 252, 0.24)'
            : 'rgba(253, 224, 140, 0.22)'
          ctx.fillRect(bx + 5 + c * 10, by + r * 13, 4.5, 5.5)
        }
      }
    }
  }

  // Soft cinematic depth-of-field bokeh lights
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const lk of bokehLights) {
    const lx = lk.x * W + px * 0.85
    const ly = lk.y * H + py * 0.45
    const pulse = 0.8 + Math.sin(t * lk.speed + lk.phase) * 0.2
    const rad = lk.r * pulse
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad)
    g.addColorStop(0, lk.color)
    g.addColorStop(0.6, lk.color.replace(/0\.\d+\)/, '0.07)'))
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(lx, ly, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // Continuous atmospheric diagonal rain streaks behind character
  ctx.lineCap = 'round'
  for (const r of rainStreaks) {
    r.y += (r.speed / H)
    r.x -= (r.speed * 0.22) / W
    if (r.y > 1.08) {
      r.y = -0.08
      r.x = Math.random() * 1.15
    }
    const rx = r.x * W
    const ry = r.y * H
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.08 + r.depth * 0.22})`
    ctx.lineWidth = 0.65 + r.depth * 0.8
    ctx.beginPath()
    ctx.moveTo(rx, ry)
    ctx.lineTo(rx - r.len * 0.22, ry + r.len)
    ctx.stroke()
  }
}

function drawSecurityOfficer(
  ctx: CanvasRenderingContext2D,
  nx: number,
  W: number,
  H: number,
  side: 'left' | 'right',
  bob: number,
  alpha: number,
  grabbing: boolean,
) {
  if (alpha <= 0.02) return
  const x = nx * W
  const drawSize = Math.min(H * 0.96, W * 0.5) * 0.95
  const inward = side === 'left' ? 1 : -1
  const policeCutout = cutoutCache[side === 'left' ? 'police-left' : 'police-right']

  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x, H - 6 - bob)

  // Dynamic police red/blue emergency rim halo behind each officer
  const rim = ctx.createRadialGradient(0, -drawSize * 0.52, drawSize * 0.08, 0, -drawSize * 0.5, drawSize * 0.58)
  rim.addColorStop(0, side === 'left' ? 'rgba(56, 189, 248, 0.34)' : 'rgba(244, 63, 94, 0.32)')
  rim.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = rim
  ctx.beginPath()
  ctx.arc(0, -drawSize * 0.5, drawSize * 0.58, 0, Math.PI * 2)
  ctx.fill()

  // Subtle tactical lean inward when restraining & marching suspect out
  const lean = grabbing ? inward * 0.042 : inward * 0.015
  ctx.rotate(lean)

  if (policeCutout) {
    ctx.drawImage(policeCutout, -drawSize / 2, -drawSize * 0.95, drawSize, drawSize)
  }

  // Subtle flashlight beam illuminating the apprehended suspect
  const cone = ctx.createLinearGradient(0, -drawSize * 0.38, inward * drawSize * 0.65, -drawSize * 0.48)
  cone.addColorStop(0, 'rgba(224, 242, 254, 0.22)')
  cone.addColorStop(1, 'rgba(224, 242, 254, 0)')
  ctx.fillStyle = cone
  ctx.beginPath()
  ctx.moveTo(inward * drawSize * 0.14, -drawSize * 0.34)
  ctx.lineTo(inward * drawSize * 0.72, -drawSize * 0.64)
  ctx.lineTo(inward * drawSize * 0.72, -drawSize * 0.14)
  ctx.closePath()
  ctx.fill()

  ctx.restore()
}

function drawUnifiedCharacter(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  const cutout = cutoutCache[props.avatarStyle] ?? cutoutCache['suit-dark']
  const mood = props.mood
  const restNormX = W < 540 ? 0.5 : 0.31

  let extraOffsetY = 0
  let extraScale = 1
  let tiltRad = 0
  let extraJitterX = 0
  let showEscort = false
  let escortAlpha = 0

  if (exitAnim === 'none') {
    walkNormX += (restNormX - walkNormX) * 0.11
    visitorAlpha = 1
  } else {
    exitFrame += 1
    if (exitAnim === 'approve-bow') {
      // Phase 1 (0..38f): Polite Japanese bow & warm smile nod
      if (exitFrame <= 38) {
        const bowPhase = Math.sin((exitFrame / 38) * Math.PI)
        extraOffsetY = bowPhase * 22
        extraScale = 1 + bowPhase * 0.035
        tiltRad = bowPhase * 0.06
      } else {
        // Phase 2 (38f+): Graceful walk off to the right & fade
        walkNormX += 0.015
        extraOffsetY = -Math.abs(Math.sin(exitFrame * 0.32)) * 8
        visitorAlpha = Math.max(0, 1 - (exitFrame - 56) / 36)
      }
    } else if (exitAnim === 'escort-busted') {
      // Beat 1 (0..30f): Two detailed seinen-noir uniformed police officers rush in from left & right!
      if (exitFrame <= 30) {
        extraScale = 0.96
        extraJitterX = Math.sin(exitFrame * 1.35) * 5.5
        officerLeftX += (restNormX - 0.19 - officerLeftX) * 0.2
        officerRightX += (restNormX + 0.19 - officerRightX) * 0.2
        showEscort = true
        escortAlpha = Math.min(1, exitFrame / 12)
      } else if (exitFrame <= 58) {
        // Beat 2 (30..58f): Chrome handcuffs snap onto the suspect's wrists while officers flank closely!
        showEscort = true
        escortAlpha = 1
        officerLeftX += (restNormX - 0.17 - officerLeftX) * 0.25
        officerRightX += (restNormX + 0.17 - officerRightX) * 0.25
        extraJitterX = exitFrame < 42 ? Math.sin(exitFrame * 1.8) * 4 : 0
      } else {
        // Beat 3 (58..122f): Police officers visibly march the handcuffed suspect off-stage to the left!
        showEscort = true
        escortAlpha = Math.max(0, 1 - Math.max(0, exitFrame - 102) / 22)
        walkNormX -= 0.0115
        officerLeftX = walkNormX - 0.165
        officerRightX = walkNormX + 0.165
        extraJitterX = Math.sin(exitFrame * 1.0) * 2.5
        extraOffsetY = -Math.abs(Math.sin(exitFrame * 0.34)) * 9
        tiltRad = -0.07 + Math.sin(exitFrame * 0.42) * 0.035
        visitorAlpha = Math.max(0, 1 - Math.max(0, exitFrame - 100) / 22)
        // Beat 4 (frame 116): Right after the handcuffed escort exits, SLAM the 100% blast shutter!
        if (exitFrame === 116) {
          targetShutter = 0
        }
      }
    } else if (exitAnim === 'smug-slip') {
      if (exitFrame <= 28) {
        tiltRad = Math.sin((exitFrame / 28) * Math.PI) * -0.05
      } else {
        walkNormX += 0.019
        extraOffsetY = -Math.abs(Math.sin(exitFrame * 0.35)) * 7
        visitorAlpha = Math.max(0, 1 - (exitFrame - 46) / 26)
      }
    } else if (exitAnim === 'angry-leave') {
      if (exitFrame <= 26) {
        extraJitterX = Math.sin(exitFrame * 0.9) * 6.5
        tiltRad = Math.sin(exitFrame * 0.9) * 0.04
      } else {
        walkNormX -= 0.018
        extraOffsetY = -Math.abs(Math.sin(exitFrame * 0.38)) * 9
        visitorAlpha = Math.max(0, 1 - (exitFrame - 42) / 24)
      }
    }
  }

  const cx = walkNormX * W
  const walking = exitAnim === 'none' && Math.abs(restNormX - walkNormX) > 0.004
  const walkBob = walking ? Math.abs(Math.sin(t * 0.32)) * 8 : 0
  const breathSpeed = !props.pokerFace && props.bpm > 105 ? 0.12 : 0.044
  const breathY = exitAnim === 'none' ? Math.sin(t * breathSpeed) * (!props.pokerFace && props.bpm > 105 ? 2.6 : 1.6) : 0
  const breathScale = exitAnim === 'none' ? 1 + Math.sin(t * breathSpeed) * 0.007 : 1
  const panicJitterX = mood === 'busted'
    ? Math.sin(t * 1.1) * 4.5
    : mood === 'sweating'
      ? Math.sin(t * 0.45) * 1.2
      : 0
  const parallaxX = (props.mouseNormX - 0.5) * -7
  const parallaxY = (props.mouseNormY - 0.5) * -3

  const drawSize = Math.min(H * 0.98, W * 0.52)
  const px = cx + panicJitterX + extraJitterX + parallaxX
  const bottomY = H - 8 - walkBob + breathY + extraOffsetY + parallaxY

  const isGrabbing = exitAnim === 'escort-busted' && exitFrame >= 28
  const showCuffs = exitAnim === 'escort-busted' && exitFrame >= 16 && visitorAlpha > 0.02
  const cuffLiftProgress = Math.min(1, Math.max(0, (exitFrame - 16) / 18))
  const cuffClampProgress = Math.min(1, Math.max(0, (exitFrame - 28) / 18))

  // Left uniformed security officer flanking suspect during arrest choreography
  if (showEscort) {
    drawSecurityOfficer(ctx, officerLeftX, W, H, 'left', Math.abs(Math.sin(t * 0.35)) * 6, escortAlpha, isGrabbing)
  }

  if (visitorAlpha > 0.01) {
    ctx.save()
    ctx.globalAlpha = visitorAlpha

    const haloColor = props.uvActive
      ? 'rgba(139, 92, 246, 0.28)'
      : exitAnim === 'approve-bow'
        ? 'rgba(52, 211, 153, 0.28)'
        : mood === 'busted'
          ? 'rgba(239, 68, 68, 0.34)'
          : 'rgba(251, 191, 36, 0.16)'
    const halo = ctx.createRadialGradient(px - drawSize * 0.08, bottomY - drawSize * 0.56, drawSize * 0.06, px, bottomY - drawSize * 0.5, drawSize * 0.65)
    halo.addColorStop(0, haloColor)
    halo.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, W, H)

    ctx.translate(px, bottomY)
    ctx.rotate(tiltRad)
    ctx.scale(breathScale * extraScale, breathScale * extraScale)

    // Always render the authentic normal human portrait — NEVER spoil guilt through face distortion!
    if (cutout) {
      ctx.drawImage(cutout, -drawSize / 2, -drawSize * 0.96, drawSize, drawSize)
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.7)'
      ctx.beginPath()
      ctx.arc(0, -drawSize * 0.62, drawSize * 0.16, 0, Math.PI * 2)
      ctx.fill()
    }

    // Warm golden farewell glow / subtle smile sparkle on clean approval
    if (exitAnim === 'approve-bow' && exitFrame < 56) {
      const sp = Math.sin((exitFrame / 56) * Math.PI)
      ctx.fillStyle = `rgba(110, 231, 183, ${sp * 0.18})`
      ctx.beginPath()
      ctx.arc(0, -drawSize * 0.55, drawSize * 0.38, 0, Math.PI * 2)
      ctx.fill()
    }

    // Eerie anime eye-glint cross star when a fake slips away smugly!
    if (exitAnim === 'smug-slip' && exitFrame > 6 && exitFrame < 32) {
      const glint = Math.sin(((exitFrame - 6) / 26) * Math.PI)
      const gx = drawSize * 0.07
      const gy = -drawSize * 0.66
      ctx.strokeStyle = `rgba(253, 224, 71, ${glint})`
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(gx - 18 * glint, gy); ctx.lineTo(gx + 18 * glint, gy)
      ctx.moveTo(gx, gy - 18 * glint); ctx.lineTo(gx, gy + 18 * glint)
      ctx.stroke()
    }

    // Subtle manga tension shocklines when busted
    if (mood === 'busted' && exitFrame < 48) {
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.24)'
      ctx.lineWidth = 1.4
      for (let i = 0; i < 14; i += 1) {
        const ang = (i / 14) * Math.PI * 2 + Math.sin(t * 0.24) * 0.03
        ctx.beginPath()
        ctx.moveTo(Math.cos(ang) * drawSize * 0.35, -drawSize * 0.52 + Math.sin(ang) * drawSize * 0.3)
        ctx.lineTo(Math.cos(ang) * drawSize * 0.85, -drawSize * 0.52 + Math.sin(ang) * drawSize * 0.62)
        ctx.stroke()
      }
    }

    // Anime sweat droplet when sweating or busted
    if (mood === 'sweating' || mood === 'busted') {
      const drops = mood === 'busted' ? [0, 0.5] : [0]
      for (const offset of drops) {
        const phase = (t * 0.042 + offset) % 1
        const dy = -drawSize * 0.74 + phase * drawSize * 0.24
        const dx = offset === 0 ? drawSize * 0.15 : -drawSize * 0.16
        const alpha = 1 - phase * 0.75
        ctx.fillStyle = `rgba(125, 211, 252, ${alpha})`
        ctx.strokeStyle = `rgba(15, 23, 42, ${alpha * 0.85})`
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(dx, dy - 8)
        ctx.quadraticCurveTo(dx + 5.5, dy + 1.5, dx, dy + 6.5)
        ctx.quadraticCurveTo(dx - 5.5, dy + 1.5, dx, dy - 8)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
    }

    ctx.restore()
  }

  // Right uniformed security officer flanking suspect in foreground during arrest!
  if (showEscort) {
    drawSecurityOfficer(ctx, officerRightX, W, H, 'right', Math.abs(Math.sin(t * 0.35 + 1.2)) * 6, escortAlpha, isGrabbing)
  }

  // Suspect's fists raised in front, cuffed at the wrists
  if (showCuffs) {
    drawCuffedHands(ctx, {
      portrait: cutout,
      avatar: props.avatarStyle,
      x: px,
      bottomY,
      size: drawSize,
      tilt: tiltRad,
      lift: cuffLiftProgress,
      clamp: cuffClampProgress,
      alpha: visitorAlpha,
    })
  }
}

function drawForegroundGlassAndRaindrops(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  // Subtle modern architectural glass diagonal reflection
  const sheenShift = (props.mouseNormX - 0.5) * 28
  const sheen = ctx.createLinearGradient(sheenShift, 0, W * 0.55 + sheenShift, H)
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.045)')
  sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.0)')
  sheen.addColorStop(0.55, 'rgba(186, 230, 253, 0.03)')
  sheen.addColorStop(0.75, 'rgba(255, 255, 255, 0.0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, W, H)

  // Real physical raindrops beading & sliding down the glass pane in front!
  for (const d of glassDrops) {
    d.y += d.vy / H
    d.x += Math.sin(t * 0.03 + d.wobblePhase) * 0.00018
    if (d.y > 1.05) {
      d.y = -0.04
      d.x = Math.random()
      d.vy = 0.12 + Math.random() * 0.65
    }
    const dx = d.x * W
    const dy = d.y * H

    // Faint glistening wet trail behind moving droplet
    if (d.vy > 0.28) {
      const trailGrad = ctx.createLinearGradient(dx, dy - d.trail, dx, dy)
      trailGrad.addColorStop(0, 'rgba(186, 230, 253, 0)')
      trailGrad.addColorStop(1, 'rgba(186, 230, 253, 0.16)')
      ctx.strokeStyle = trailGrad
      ctx.lineWidth = Math.max(1, d.r * 0.65)
      ctx.beginPath()
      ctx.moveTo(dx, dy - d.trail)
      ctx.lineTo(dx, dy)
      ctx.stroke()
    }

    // Translucent refracted glass bead
    ctx.fillStyle = 'rgba(186, 230, 253, 0.18)'
    ctx.beginPath()
    ctx.ellipse(dx, dy, d.r * 0.85, d.r * 1.15, 0, 0, Math.PI * 2)
    ctx.fill()

    // Crisp bottom refraction crescent + top pinpoint specular glint
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.arc(dx, dy, d.r * 0.85, 0.2, Math.PI - 0.2)
    ctx.stroke()

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)'
    ctx.beginPath()
    ctx.arc(dx - d.r * 0.28, dy - d.r * 0.35, Math.max(0.6, d.r * 0.25), 0, Math.PI * 2)
    ctx.fill()
  }

  // Soft overhead ambient lamp / UV glow cast on glass
  if (props.uvActive) {
    const uvGrad = ctx.createRadialGradient(W * 0.35, 0, 10, W * 0.35, H * 0.5, W * 0.6)
    uvGrad.addColorStop(0, 'rgba(139, 92, 246, 0.28)')
    uvGrad.addColorStop(1, 'rgba(139, 92, 246, 0)')
    ctx.fillStyle = uvGrad
    ctx.fillRect(0, 0, W, H)
  }

  // Sweeping modern police red/blue emergency reflection on lockdown or citation
  if (props.sirenActive || props.lockdownActive || props.mood === 'busted') {
    const wave = Math.sin(t * 0.26)
    ctx.fillStyle = wave > 0
      ? `rgba(239, 68, 68, ${0.08 + Math.abs(wave) * 0.16})`
      : `rgba(59, 130, 246, ${0.07 + Math.abs(wave) * 0.14})`
    ctx.fillRect(0, 0, W, H)
  }

  // Subtle architectural glass impact fracture on busted
  if (glassCrackAlpha > 0.02) {
    const gx = W * 0.44
    const gy = H * 0.42
    ctx.strokeStyle = `rgba(226, 232, 240, ${glassCrackAlpha})`
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(gx, gy); ctx.lineTo(gx + 54, gy - 28)
    ctx.moveTo(gx, gy); ctx.lineTo(gx + 68, gy + 26)
    ctx.moveTo(gx, gy); ctx.lineTo(gx - 38, gy + 44)
    ctx.moveTo(gx, gy); ctx.lineTo(gx - 42, gy - 24)
    ctx.stroke()
  }

  // Sleek subtle bottom cinema vignette so nameplate & controls float effortlessly
  const botGrad = ctx.createLinearGradient(0, H - 72, 0, H)
  botGrad.addColorStop(0, 'rgba(5, 9, 18, 0)')
  botGrad.addColorStop(1, 'rgba(5, 9, 18, 0.78)')
  ctx.fillStyle = botGrad
  ctx.fillRect(0, H - 72, W, 72)

  // Thin brushed metallic bottom window sill line
  ctx.fillStyle = 'rgba(148, 163, 184, 0.22)'
  ctx.fillRect(0, H - 2, W, 2)
}

function drawModernTelemetryOverlay(ctx: CanvasRenderingContext2D, W: number, t: number) {
  const stressed = !props.pokerFace && props.bpm >= 105
  const effectiveBpm = props.pokerFace ? 76 : props.bpm
  ecgPhase += (effectiveBpm / 60) * 0.088
  if (ecgPhase >= 1) ecgPhase -= 1

  let sample = 0
  if (ecgPhase > 0.1 && ecgPhase < 0.18) sample = 0.2
  else if (ecgPhase >= 0.22 && ecgPhase < 0.26) sample = -0.22
  else if (ecgPhase >= 0.26 && ecgPhase < 0.32) sample = stressed ? 1.0 : 0.72
  else if (ecgPhase >= 0.32 && ecgPhase < 0.37) sample = -0.38
  else if (ecgPhase >= 0.48 && ecgPhase < 0.62) sample = 0.28
  else sample = (Math.random() - 0.5) * 0.03

  ecgHistory.shift()
  ecgHistory.push(sample)

  // Razor-sharp tactical telemetry strip (top-right, matching GLONOSS obsidian + amber/cyan aesthetic)
  const boxW = 198
  const boxH = 40
  const x = W - boxW - 14
  const y = 14

  ctx.save()
  ctx.fillStyle = 'rgba(9, 14, 22, 0.72)'
  ctx.fillRect(x, y, boxW, boxH)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)'
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, y + 0.5, boxW - 1, boxH - 1)
  // Left 2.5px tactical accent bar
  ctx.fillStyle = stressed ? '#f43f5e' : props.pokerFace ? '#64748b' : '#e5a94c'
  ctx.fillRect(x, y, 2.5, boxH)

  // Thin crisp modern ECG sparkline
  ctx.strokeStyle = stressed ? '#fb7185' : props.pokerFace ? '#94a3b8' : '#5eead4'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  const midY = y + boxH * 0.62
  ecgHistory.forEach((v, idx) => {
    const px = x + 11 + (idx / (ecgHistory.length - 1)) * 90
    const py = midY - v * 11.5
    if (idx === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  })
  ctx.stroke()

  ctx.fillStyle = stressed ? '#fda4af' : props.pokerFace ? '#cbd5e1' : '#f8fafc'
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'right'
  ctx.fillText(`${effectiveBpm} BPM`, x + boxW - 10, y + 18)
  ctx.fillStyle = stressed ? '#fb7185' : '#94a3b8'
  ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText(props.pokerFace ? 'MASKED' : stressed ? 'SPIKE' : `CAM-01 · ${props.shiftClock}`, x + boxW - 10, y + 32)

  // Subtle corner tactical cross-ticks (framing the glass pane cleanly)
  ctx.strokeStyle = 'rgba(229, 169, 76, 0.35)'
  ctx.lineWidth = 1.2
  const m = 10
  const l = 10
  ctx.beginPath()
  ctx.moveTo(m, m + l); ctx.lineTo(m, m); ctx.lineTo(m + l, m)
  ctx.moveTo(W - m - l, m); ctx.lineTo(W - m, m); ctx.lineTo(W - m, m + l)
  ctx.moveTo(m, logicalH - m - l); ctx.lineTo(m, logicalH - m); ctx.lineTo(m + l, logicalH - m)
  ctx.moveTo(W - m - l, logicalH - m); ctx.lineTo(W - m, logicalH - m); ctx.lineTo(W - m, logicalH - m - l)
  ctx.stroke()

  // Live audio visualizer bars subtly tucked beneath telemetry when visitor speaks
  if (props.isSpeaking) {
    for (let b = 0; b < 5; b += 1) {
      const barH = 3 + Math.abs(Math.sin(t * 0.35 + b * 1.15)) * 10
      ctx.fillStyle = '#5eead4'
      ctx.fillRect(x + boxW - 36 + b * 5.5, y + boxH + 14 - barH, 3, barH)
    }
  }

  ctx.restore()
}

function drawFullTitaniumBlastShutter(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const shutterHeight = Math.max(0, Math.min(H, (1 - shutterProgress) * H))
  if (shutterHeight <= 0.5) return

  // Sleek modern matte titanium security shutter
  const grad = ctx.createLinearGradient(0, 0, 0, shutterHeight)
  grad.addColorStop(0, '#131926')
  grad.addColorStop(0.5, '#1e2738')
  grad.addColorStop(1, '#111827')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, shutterHeight)

  // Brushed horizontal panel grooves
  for (let sy = 18; sy < shutterHeight - 20; sy += 22) {
    ctx.strokeStyle = 'rgba(3, 7, 18, 0.8)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, sy)
    ctx.lineTo(W, sy)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, sy + 2)
    ctx.lineTo(W, sy + 2)
    ctx.stroke()
  }

  // Crisp bottom hazard safety rail sealing 100% to the counter
  const railH = Math.min(18, shutterHeight)
  const railY = shutterHeight - railH
  ctx.fillStyle = '#eab308'
  ctx.fillRect(0, railY, W, railH)
  ctx.fillStyle = '#0f172a'
  for (let hx = -20; hx < W + 28; hx += 30) {
    ctx.beginPath()
    ctx.moveTo(hx, railY)
    ctx.lineTo(hx + 15, railY)
    ctx.lineTo(hx + 5, railY + railH)
    ctx.lineTo(hx - 10, railY + railH)
    ctx.closePath()
    ctx.fill()
  }

  // Modern glowing red lockdown glass plate when fully sealed!
  if (shutterLocked && shutterHeight > H * 0.78) {
    const pulse = 0.65 + Math.sin(frame * 0.2) * 0.35
    const pw = Math.min(340, W - 48)
    const ph = 72
    const px = (W - pw) / 2
    const py = (H - ph) / 2 - 8

    ctx.save()
    ctx.fillStyle = 'rgba(9, 13, 24, 0.86)'
    ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(px, py, pw, ph, 14)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = `rgba(244, 63, 94, ${pulse})`
    ctx.beginPath()
    ctx.arc(px + 26, py + ph / 2, 6, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#ffe4e6'
    ctx.font = '800 18px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(t('LOCKED // 紧急封锁完了', 'LOCKED // 緊急封鎖完了'), W / 2 + 8, py + 33)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.fillText('SECURITY BLAST SHUTTER ENGAGED', W / 2 + 8, py + 53)
    ctx.restore()
  }
}

function syncCanvasResolution() {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  if (rect.width < 10 || rect.height < 10) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  logicalW = Math.round(rect.width)
  logicalH = Math.round(rect.height)
  const targetW = Math.round(logicalW * dpr)
  const targetH = Math.round(logicalH * dpr)
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
}

function render() {
  if (props.paused) {
    rafId = requestAnimationFrame(render)
    return
  }
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  frame += 1
  if (frame % 30 === 1) syncCanvasResolution()

  const dpr = canvas.width / Math.max(1, logicalW)
  const W = logicalW
  const H = logicalH

  if (shutterHoldFrames > 0) {
    shutterHoldFrames -= 1
    shutterProgress = 0
  } else {
    const closing = targetShutter < shutterProgress
    shutterProgress += (targetShutter - shutterProgress) * (closing ? 0.3 : 0.1)
    if (closing && shutterProgress < 0.03) {
      shutterProgress = 0
      if (shutterLocked && !slamSparkFired) {
        slamSparkFired = true
        shakeMag = Math.max(shakeMag, 12)
        spawnShutterSparks()
      }
    }
    if (!closing && shutterProgress > 0.992) shutterProgress = 1
  }

  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  if (shakeMag > 0.2) {
    ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag)
    shakeMag *= 0.84
  }

  // 1. Unified Midnight Tokyo Rain Cityscape (Full-Width Panorama!)
  drawTokyoRainSkyline(ctx, W, H, frame)

  // 2. Crisp Cutout Dark-Manga Visitor Standing Inside the Rainy Window
  drawUnifiedCharacter(ctx, W, H, frame)

  // 3. Foreground Glass Reflection & Real Sliding Raindrops
  drawForegroundGlassAndRaindrops(ctx, W, H, frame)

  // 4. Sleek Modern Biometric & REC Glass Overlay
  drawModernTelemetryOverlay(ctx, W, frame)

  // 5. 100% Full Titanium Blast Shutter
  drawFullTitaniumBlastShutter(ctx, W, H)

  // 6. Spark & Celebration Particles
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const pt = particles[i]!
    pt.x += pt.vx
    pt.y += pt.vy
    pt.vy += pt.gravity
    pt.life -= 1 / pt.maxLife
    if (pt.life <= 0) {
      particles.splice(i, 1)
      continue
    }
    ctx.globalAlpha = Math.max(0, pt.life)
    ctx.fillStyle = pt.color
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // 7. Subtle Screen Flash
  if (flashAlpha > 0.01) {
    ctx.fillStyle = flashColor
    ctx.globalAlpha = flashAlpha
    ctx.fillRect(0, 0, W, H)
    ctx.globalAlpha = 1
    flashAlpha *= 0.85
  }

  // 8. Floating Reward / Verdict Popup
  if (floatTextAlpha > 0.02) {
    ctx.save()
    ctx.globalAlpha = floatTextAlpha
    ctx.font = '800 22px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(5, 9, 18, 0.85)'
    ctx.strokeText(floatText, W * 0.5, floatTextY)
    ctx.fillStyle = floatTextColor
    ctx.fillText(floatText, W * 0.5, floatTextY)
    ctx.restore()
    floatTextY -= 0.7
    floatTextAlpha *= 0.968
  }

  ctx.restore()
  rafId = requestAnimationFrame(render)
}

onMounted(() => {
  syncCanvasResolution()
  if (typeof ResizeObserver !== 'undefined' && canvasRef.value) {
    resizeObserver = new ResizeObserver(() => syncCanvasResolution())
    resizeObserver.observe(canvasRef.value)
  }
  rafId = requestAnimationFrame(render)
})

onUnmounted(() => {
  cancelAnimationFrame(rafId)
  resizeObserver?.disconnect()
})
</script>

<template>
  <canvas ref="canvasRef" class="desk-booth-canvas cinema-canvas" aria-hidden="true" />
</template>
