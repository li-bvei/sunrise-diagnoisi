/**
 * The visitor's raised fists and the handcuffs, for the arrest at the booth.
 *
 * `cuffed-hand.png` is one inked hand cut from the same art as the portraits. It is a base for colouring, not a
 * finished picture: red is the lightness, green marks the jacket sleeve and blue the shirt cuff. It is coloured
 * here with the skin and fabric of whoever is being taken away, then mirrored for the other hand.
 */
import handUrl from '@/assets/desk-portraits/cuffed-hand.png'

type Rgb = [number, number, number]

/** All sizes below are in portrait pixels (the portraits are 512 × 512). */
const PORTRAIT = 512
/** Where the middle of the wrist is in the hand picture. */
const WRIST = { x: 57, y: 146 }
/** The sleeve is continued below the picture, so its end never shows while the visitor is moved. */
const SLEEVE_EXTRA = 60
const REACH = 50
const TILT = 0.22
const INK = '#0b0c10'

/** What shows inside the sleeve; everyone else wears a white shirt. */
const INNER: Record<string, Rgb> = {
  homemaker: [226, 214, 186],
  elder: [78, 74, 70],
  helmet: [70, 80, 104],
  'buyer-sharp': [46, 46, 50],
  'landlord-mid': [48, 48, 52],
  'exec-woman': [40, 40, 46],
}
const SMALL_HANDS = new Set(['blazer-blue', 'homemaker', 'exec-woman'])

let handImage: HTMLImageElement | undefined
if (typeof Image !== 'undefined') {
  handImage = new Image()
  handImage.src = handUrl
}

const luma = (c: Rgb) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Average colour of the pixels between two shares of the brightness order in one part of a portrait. */
function toneOf(portrait: HTMLCanvasElement, x: number, y: number, w: number, h: number, from: number, to: number): Rgb {
  const data = portrait.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, w, h).data
  const pixels: Rgb[] = []
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200) pixels.push([data[i]!, data[i + 1]!, data[i + 2]!])
  pixels.sort((a, b) => luma(a) - luma(b))
  const part = pixels.slice(Math.floor(pixels.length * from), Math.ceil(pixels.length * to))
  return [0, 1, 2].map((c) => part.reduce((sum, p) => sum + p[c]!, 0) / Math.max(1, part.length)) as Rgb
}

const colouredHands = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

function colourHand(portrait: HTMLCanvasElement, avatar: string): HTMLCanvasElement | undefined {
  const done = colouredHands.get(portrait)
  if (done) return done
  if (!handImage?.complete || !handImage.naturalWidth) return undefined

  const w = handImage.naturalWidth
  const h = handImage.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h + SLEEVE_EXTRA
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(handImage, 0, 0)

  // Cheeks and nose for the skin, the upper arm for the sleeve.
  const face = (from: number, to: number) => toneOf(portrait, 216, 190, 80, 60, from, to)
  const skin: [number, Rgb][] = [
    [0, [11, 10, 12]],
    [13, mix([11, 10, 12], face(0.1, 0.3), 0.22)],
    [30, mix([11, 10, 12], face(0.1, 0.35), 0.78)],
    [54, face(0.35, 0.65)],
    [100, face(0.7, 0.88)],
    [256, face(0.88, 0.98)],
  ]
  const sleeve = toneOf(portrait, 64, 410, 90, 94, 0.35, 0.8)
  const inner = INNER[avatar] ?? [232, 234, 238]

  const image = ctx.getImageData(0, 0, w, h)
  const data = image.data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const light = data[i]!
    const isSleeve = data[i + 1]! / 255
    const isShirt = data[i + 2]! / 255
    const step = Math.max(1, skin.findIndex(([at]) => light < at))
    const [low, lowColour] = skin[step - 1]!
    const [high, highColour] = skin[step]!
    const skinColour = mix(lowColour, highColour, (light - low) / (high - low))
    // The base has a bright rim on the sleeve; most coats are darker than that.
    const fabric = light < 60 ? light / 44 : 1.36 + (light - 60) / 260
    for (let c = 0; c < 3; c += 1) {
      data[i + c] = Math.min(255, skinColour[c]! * (1 - isSleeve - isShirt)
        + sleeve[c]! * fabric * isSleeve
        + inner[c]! * (light / 235) * isShirt)
    }
  }
  ctx.putImageData(image, 0, 0)
  ctx.drawImage(canvas, 0, h - 3, w, 2, 0, h - 1, w, SLEEVE_EXTRA + 1)
  colouredHands.set(portrait, canvas)
  return canvas
}

function steel(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  const fill = ctx.createLinearGradient(x0, y0, x1, y1)
  fill.addColorStop(0, '#565c62')
  fill.addColorStop(0.26, '#aeb4b8')
  fill.addColorStop(0.42, '#dfe2e3')
  fill.addColorStop(0.6, '#8d9499')
  fill.addColorStop(1, '#43484e')
  return fill
}

/** One cuff around a wrist at 0,0, lock towards +x. `closed` runs the swinging arm around the wrist to the lock. */
function drawCuff(ctx: CanvasRenderingContext2D, closed: number) {
  const rx = 33
  const ry = 10
  const depth = 11.5
  const end = Math.PI * (1 - closed)

  // Side of the ring: it comes from behind the wrist and passes in front of it.
  ctx.beginPath()
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI - end)
  ctx.ellipse(0, depth, rx, ry, 0, Math.PI - end, 0, true)
  ctx.closePath()
  ctx.fillStyle = steel(ctx, -rx, 0, rx, 0)
  ctx.fill()
  ctx.lineWidth = 2.4
  ctx.strokeStyle = INK
  ctx.stroke()

  // Two plates with a groove between them, and the light on the upper edge.
  ctx.lineWidth = 1.3
  ctx.strokeStyle = 'rgba(11, 12, 16, .75)'
  ctx.beginPath()
  ctx.ellipse(0, depth * 0.56, rx - 0.8, ry, 0, 0.1, Math.PI - end - 0.05)
  ctx.stroke()
  ctx.lineWidth = 1.2
  ctx.strokeStyle = 'rgba(255, 255, 255, .8)'
  ctx.beginPath()
  ctx.ellipse(0, 2, rx - 1.5, ry, 0, 0.35, Math.max(0.35, (Math.PI - end) * 0.62))
  ctx.stroke()
  // Pen hatching where the ring turns away.
  ctx.lineWidth = 0.9
  ctx.strokeStyle = 'rgba(11, 12, 16, .6)'
  for (let i = 0; i < 6; i += 1) {
    const a = Math.PI * (0.8 + i * 0.03)
    if (a > Math.PI - end) break
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * rx, Math.sin(a) * ry + 1.5)
    ctx.lineTo(Math.cos(a) * rx + 1.5, Math.sin(a) * ry + depth - 1)
    ctx.stroke()
  }

  // Lock: plate, two rivets and the keyhole.
  ctx.save()
  ctx.translate(rx - 3, 5)
  ctx.rotate(-0.1)
  ctx.beginPath()
  ctx.moveTo(-9, -8)
  ctx.lineTo(7, -9)
  ctx.quadraticCurveTo(11, -8, 11, -3)
  ctx.lineTo(10, 7)
  ctx.quadraticCurveTo(9, 11, 4, 11)
  ctx.lineTo(-9, 11)
  ctx.quadraticCurveTo(-12, 2, -9, -8)
  ctx.closePath()
  ctx.fillStyle = steel(ctx, -11, -9, 11, 11)
  ctx.fill()
  ctx.lineWidth = 2.4
  ctx.strokeStyle = INK
  ctx.stroke()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(0, -1.5, 1.9, 0, Math.PI * 2)
  ctx.rect(-0.8, -1, 1.6, 6)
  ctx.fill()
  ctx.lineWidth = 0.9
  for (const [x, y] of [[-6, -4.5], [6.5, 6.5]] as const) {
    ctx.beginPath()
    ctx.arc(x, y, 1.5, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

/** Links hanging between the two locks, face-on and edge-on in turn. */
function drawChain(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, sag: number) {
  const links = 5
  const at = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + sag * 4 * t * (1 - t) })
  for (const turned of [true, false]) {
    for (let i = 0; i < links; i += 1) {
      if ((i % 2 === 1) !== turned) continue
      const a = at(i / links)
      const b = at((i + 1) / links)
      ctx.save()
      ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2)
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x))
      const half = Math.hypot(b.x - a.x, b.y - a.y) / 2 + 2.4
      ctx.beginPath()
      ctx.ellipse(0, 0, half, turned ? 1.5 : 4, 0, 0, Math.PI * 2)
      ctx.lineWidth = 4.6
      ctx.strokeStyle = INK
      ctx.stroke()
      ctx.lineWidth = 2.1
      ctx.strokeStyle = turned ? '#7d858b' : '#c6cbce'
      ctx.stroke()
      ctx.restore()
    }
  }
}

function drawGlint(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.fillStyle = 'rgba(255, 255, 255, .95)'
  ctx.beginPath()
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 ? size * 0.14 : i % 4 ? size * 0.55 : size
    const a = (i / 8) * Math.PI * 2
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
}

function drawPoliceGloveGrip(ctx: CanvasRenderingContext2D, cx: number, cy: number, progress: number) {
  if (progress <= 0.02) return
  const ease = 1 - Math.pow(1 - clamp01(progress), 3)
  ctx.save()
  ctx.translate(cx - (1 - ease) * 95, cy + 28 + (1 - ease) * 35)
  ctx.rotate(-0.14)

  // Police navy uniform sleeve cuff entering from lower left
  ctx.fillStyle = '#182438'
  ctx.strokeStyle = INK
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(-110, 62)
  ctx.lineTo(-42, 46)
  ctx.lineTo(-22, 6)
  ctx.lineTo(-82, 20)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Black leather tactical glove gripping the center steel chain
  const leather = ctx.createLinearGradient(-34, -18, 22, 26)
  leather.addColorStop(0, '#334155')
  leather.addColorStop(0.45, '#1e293b')
  leather.addColorStop(1, '#0f172a')
  ctx.fillStyle = leather
  ctx.beginPath()
  ctx.ellipse(-12, 12, 28, 20, -0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Curled gloved fingers wrapped around the chain links
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i === 1 ? '#334155' : '#263345'
    ctx.beginPath()
    ctx.roundRect(-14 + i * 11, -18, 10, 22, 4)
    ctx.fill()
    ctx.stroke()
  }
  // Leather knuckle specular line
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(-24, 6)
  ctx.quadraticCurveTo(-8, 0, 12, 3)
  ctx.stroke()

  ctx.restore()
}

export interface CuffedHandsPose {
  portrait: HTMLCanvasElement | undefined
  avatar: string
  /** Middle of the visitor, and the line their portrait stands on. */
  x: number
  bottomY: number
  /** Width the portrait is drawn at. */
  size: number
  tilt: number
  /** 0–1: fists coming up from below the frame. */
  lift: number
  /** 0–1: cuffs closing around the wrists. */
  clamp: number
  alpha: number
}

export function drawCuffedHands(ctx: CanvasRenderingContext2D, pose: CuffedHandsPose) {
  const { portrait, avatar } = pose
  if (!portrait || pose.lift <= 0.01 || pose.alpha <= 0.02) return
  const hand = colourHand(portrait, avatar)
  if (!hand) return

  const lift = 1 - Math.pow(1 - clamp01(pose.lift), 3)
  const closed = 1 - Math.pow(1 - clamp01(pose.clamp), 2)
  const small = SMALL_HANDS.has(avatar) ? 0.86 : 1
  const k = pose.size / PORTRAIT

  ctx.save()
  ctx.globalAlpha = pose.alpha
  ctx.translate(pose.x, pose.bottomY)
  ctx.rotate(pose.tilt)
  ctx.scale(k * small, k * small)
  // Wrists raised to mid-chest so handcuffs + police gloved chain grip stay 100% visible above the tucked subtitle bar.
  ctx.translate(0, -92 + (1 - lift) * 190)
  const apart = REACH * small + (1 - closed) * 16

  // The fists stand in front of the chest and shade it.
  const shade = ctx.createRadialGradient(0, -20, 20, 0, -20, 130)
  shade.addColorStop(0, 'rgba(4, 6, 12, .55)')
  shade.addColorStop(1, 'rgba(4, 6, 12, 0)')
  ctx.fillStyle = shade
  ctx.fillRect(-140, -150, 280, 260)

  // Not quite level: two mirrored hands at the same height look stamped on.
  const arms = [
    { side: -1, x: -apart, y: 3, turn: TILT + 0.03 },
    { side: 1, x: apart, y: -3, turn: -TILT },
  ]
  for (const arm of arms) {
    ctx.save()
    ctx.translate(arm.x, arm.y)
    ctx.rotate(arm.turn)
    ctx.scale(arm.side, 1)
    ctx.drawImage(hand, -WRIST.x, -WRIST.y)
    ctx.restore()
  }

  if (closed > 0.02) {
    const locks = arms.map((arm) => {
      const turn = arm.side * 0.08
      const reach = 39
      return { x: arm.x - arm.side * reach, y: arm.y + 6 - reach * 0.04, turn }
    })
    if (closed > 0.5) drawChain(ctx, locks[0]!, locks[1]!, 7 + Math.sin(closed * Math.PI) * 6)
    for (const arm of arms) {
      ctx.save()
      ctx.translate(arm.x, arm.y - 2)
      ctx.rotate(arm.side * 0.08)
      ctx.scale(-arm.side, 1)
      drawCuff(ctx, closed)
      ctx.restore()
    }
    // One short flash of light on each lock as it clicks shut.
    const flash = Math.sin(clamp01((pose.clamp - 0.72) / 0.28) * Math.PI)
    if (flash > 0.02) for (const lock of locks) drawGlint(ctx, lock.x, lock.y - 8, 22 * flash)

    // Veteran left officer's black-leather-gloved hand seizes the taut chain once locked.
    if (closed > 0.58) {
      drawPoliceGloveGrip(ctx, 0, 14, (closed - 0.58) / 0.42)
    }
  }
  ctx.restore()
}
