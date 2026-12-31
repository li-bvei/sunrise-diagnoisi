import * as THREE from 'three'
import {
  buildUncannyPortraitVariant,
  getAnomalyInfo,
  type ImpostorAnomalyType,
} from './takkenDeskImpostorForm'

export type HitZone = 'head' | 'torso' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg'

/* -------------------------------------------------------------------------- */
/* High-Res Procedural PBR & Japanese Checkpoint Signage Texture Generators   */
/* -------------------------------------------------------------------------- */

function applySharpFiltering<T extends THREE.Texture>(tex: T, maxAnisotropy: number, repeatX = 1, repeatY = 1): T {
  tex.anisotropy = Math.min(16, Math.max(1, maxAnisotropy))
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.repeat.set(repeatX, repeatY)
  }
  return tex
}

function createGunmetalPBR(maxAnisotropy: number): {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
} {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#475366'
  ctx.fillRect(0, 0, 512, 512)

  // Fine brushed CNC machined gunmetal grain
  for (let y = 0; y < 512; y += 2) {
    const shade = 64 + Math.floor(Math.random() * 26)
    ctx.fillStyle = `rgb(${shade},${shade + 7},${shade + 16})`
    ctx.fillRect(0, y, 512, 1)
  }
  // Machined bevel panel seams & chamfer edge wear
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)'
  ctx.lineWidth = 4
  ctx.strokeRect(14, 14, 484, 484)
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)'
  ctx.lineWidth = 2
  ctx.strokeRect(18, 18, 476, 476)

  // Micro-scratches & weathered edge gleam
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)'
  ctx.lineWidth = 1.2
  for (let i = 0; i < 85; i += 1) {
    const x = Math.random() * 512
    const y = Math.random() * 512
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (Math.random() - 0.5) * 68, y + (Math.random() - 0.5) * 12)
    ctx.stroke()
  }

  // Hex bolts & tactical receiver engraving ("HK416-SEC // 5.56")
  for (const [rx, ry] of [[34, 34], [478, 34], [34, 478], [478, 478], [256, 34], [256, 478]]) {
    ctx.fillStyle = '#1e2532'
    ctx.beginPath(); ctx.arc(rx!, ry!, 9, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#94a3b8'
    ctx.beginPath(); ctx.arc(rx! - 2, ry! - 2, 3.5, 0, Math.PI * 2); ctx.fill()
  }
  ctx.fillStyle = 'rgba(226, 232, 240, 0.45)'
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText('HK416-SEC // 5.56x45', 54, 110)
  ctx.fillText('SAFE  SEMI  AUTO', 54, 420)

  const map = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy, 1, 1)
  map.colorSpace = THREE.SRGBColorSpace
  const bumpMap = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy, 1, 1)

  const rc = document.createElement('canvas')
  rc.width = 256
  rc.height = 256
  const rctx = rc.getContext('2d')!
  rctx.fillStyle = '#626262'
  rctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 75; i += 1) {
    rctx.fillStyle = i % 2 === 0 ? '#303030' : '#808080'
    rctx.fillRect(Math.random() * 256, Math.random() * 256, 22 + Math.random() * 38, 3)
  }
  const roughnessMap = applySharpFiltering(new THREE.CanvasTexture(rc), maxAnisotropy, 1, 1)
  return { map, bumpMap, roughnessMap }
}

function createCheckpointRoadTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
} {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 1024
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#141c2b'
  ctx.fillRect(0, 0, 1024, 1024)

  // Crisp tarmac grain
  for (let i = 0; i < 16000; i += 1) {
    const v = 18 + Math.floor(Math.random() * 28)
    ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`
    ctx.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2)
  }

  // Subtle tire wear tracks along the checkpoint lane
  const trackGradL = ctx.createLinearGradient(280, 0, 420, 0)
  trackGradL.addColorStop(0, 'rgba(5,9,16,0)')
  trackGradL.addColorStop(0.5, 'rgba(5,9,16,0.45)')
  trackGradL.addColorStop(1, 'rgba(5,9,16,0)')
  ctx.fillStyle = trackGradL
  ctx.fillRect(280, 0, 140, 1024)

  const trackGradR = ctx.createLinearGradient(604, 0, 744, 0)
  trackGradR.addColorStop(0, 'rgba(5,9,16,0)')
  trackGradR.addColorStop(0.5, 'rgba(5,9,16,0.45)')
  trackGradR.addColorStop(1, 'rgba(5,9,16,0)')
  ctx.fillStyle = trackGradR
  ctx.fillRect(604, 0, 140, 1024)

  // Crisp lane edge lines (yellow & white)
  ctx.fillStyle = '#d9a406'
  ctx.fillRect(108, 0, 18, 1024)
  ctx.fillRect(898, 0, 18, 1024)

  // Crisp painted checkpoint Stop Line & Japanese "止まれ / CHECKPOINT" stencil!
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)'
  ctx.fillRect(150, 620, 724, 30)

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)'
  ctx.font = '900 108px "Hiragino Sans", "Noto Sans JP", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('止 ま れ', 512, 785)

  ctx.fillStyle = 'rgba(250, 204, 21, 0.78)'
  ctx.font = '900 44px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText('CHECKPOINT LANE 04', 512, 855)

  // Zebra crosswalk bars behind stop line
  ctx.fillStyle = 'rgba(203, 213, 225, 0.72)'
  for (let i = 0; i < 6; i += 1) {
    ctx.fillRect(176 + i * 118, 385, 68, 195)
  }

  // Wet rain puddles roughnessMap (black = mirror-wet sheen, grey = damp asphalt)
  const rc = document.createElement('canvas')
  rc.width = 512
  rc.height = 512
  const rctx = rc.getContext('2d')!
  rctx.fillStyle = '#7e7e7e'
  rctx.fillRect(0, 0, 512, 512)
  for (let p = 0; p < 20; p += 1) {
    const px = Math.random() * 512
    const py = Math.random() * 512
    const pr = 30 + Math.random() * 76
    const g = rctx.createRadialGradient(px, py, 4, px, py, pr)
    g.addColorStop(0, '#0a0a0a')
    g.addColorStop(0.6, '#242424')
    g.addColorStop(1, 'rgba(126,126,126,0)')
    rctx.fillStyle = g
    rctx.beginPath(); rctx.arc(px, py, pr, 0, Math.PI * 2); rctx.fill()
  }

  const map = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  map.colorSpace = THREE.SRGBColorSpace
  const roughnessMap = applySharpFiltering(new THREE.CanvasTexture(rc), maxAnisotropy)
  const bumpMap = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  return { map, roughnessMap, bumpMap }
}

/**
 * High-Res Illuminated Japanese Checkpoint Overhead LED Gantry Signboard (1024x256)
 */
function createOverheadSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#090e18'
  ctx.fillRect(0, 0, 1024, 256)

  // Steel bezel + hazard border
  ctx.strokeStyle = '#e5a94c'
  ctx.lineWidth = 8
  ctx.strokeRect(10, 10, 1004, 236)

  // Subtle LED matrix grid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
  for (let y = 18; y < 238; y += 8) ctx.fillRect(18, y, 988, 2)

  // Top amber kicker bar
  ctx.fillStyle = '#e5a94c'
  ctx.fillRect(28, 26, 968, 42)
  ctx.fillStyle = '#090d16'
  ctx.font = '900 26px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.fillText('SECTOR-04  //  TAKKEN CONTRACT SECURITY CHECKPOINT  //  RESTRICTED', 512, 56)

  // Main illuminated crimson/amber Japanese checkpoint title
  ctx.fillStyle = '#f8fafc'
  ctx.font = '900 68px "Hiragino Sans", "Noto Sans JP", sans-serif'
  ctx.fillText('宅建契約検問所  第04関門', 512, 152)

  // Bottom emergency lockdown ticker
  ctx.fillStyle = '#fb7185'
  ctx.font = '900 34px ui-monospace, "Hiragino Sans", sans-serif'
  ctx.fillText('▲ 緊急封鎖警戒中  /  UNAUTHORIZED BREACH ALERT ▲', 512, 214)

  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Crisp Corrugated Blast Shutter Texture for the Checkpoint Gate Behind the Impostor!
 */
function createBlastShutterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#1e2736'
  ctx.fillRect(0, 0, 512, 512)

  // Horizontal interlocking steel blast-door slats
  for (let y = 0; y < 448; y += 28) {
    const g = ctx.createLinearGradient(0, y, 0, y + 28)
    g.addColorStop(0, '#334155')
    g.addColorStop(0.2, '#273244')
    g.addColorStop(0.85, '#19212f')
    g.addColorStop(1, '#0c111b')
    ctx.fillStyle = g
    ctx.fillRect(0, y, 512, 28)
  }

  // Vertical reinforcing ribs
  ctx.fillStyle = 'rgba(15, 23, 42, 0.5)'
  ctx.fillRect(120, 0, 12, 448)
  ctx.fillRect(380, 0, 12, 448)

  // Bold industrial stencil on shutter
  ctx.fillStyle = 'rgba(226, 232, 240, 0.34)'
  ctx.font = '900 54px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.fillText('GATE-04', 256, 210)
  ctx.font = '900 32px "Hiragino Sans", sans-serif'
  ctx.fillText('立 入 禁 止  //  LOCKDOWN', 256, 266)

  // Yellow & Black Bottom Hazard Bumper Bar
  ctx.fillStyle = '#141a24'
  ctx.fillRect(0, 448, 512, 64)
  ctx.fillStyle = '#eab308'
  for (let x = -64; x < 580; x += 56) {
    ctx.beginPath()
    ctx.moveTo(x, 512); ctx.lineTo(x + 28, 512); ctx.lineTo(x + 56, 448); ctx.lineTo(x + 28, 448)
    ctx.closePath(); ctx.fill()
  }

  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Illuminated Guard Booth Window Texture (Interior security monitors, blinds, warm desk glow!)
 */
function createGuardBoothWindowTexture(maxAnisotropy: number, label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!

  // Warm-teal security booth interior glow
  const bg = ctx.createLinearGradient(0, 0, 0, 512)
  bg.addColorStop(0, '#12263a')
  bg.addColorStop(0.55, '#1e3a52')
  bg.addColorStop(1, '#0c1824')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 512)

  // Interior Venetian blinds across top 22%
  ctx.fillStyle = '#0f172a'
  for (let y = 0; y < 110; y += 16) ctx.fillRect(0, y, 512, 8)

  // Glowing desktop security CCTV monitors inside the booth
  ctx.fillStyle = '#0b1120'
  ctx.fillRect(62, 260, 155, 110)
  ctx.fillRect(262, 275, 165, 95)
  ctx.fillStyle = '#38bdf8'
  ctx.fillRect(72, 270, 135, 86)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(80, 278, 119, 70)
  ctx.strokeStyle = '#5eead4'
  ctx.lineWidth = 3
  ctx.strokeRect(86, 286, 107, 54)
  // Red alert screen on right monitor
  ctx.fillStyle = '#e11d48'
  ctx.fillRect(272, 285, 145, 74)
  ctx.fillStyle = '#fff1f2'
  ctx.font = '900 22px ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.fillText('ALERT', 344, 330)

  // Heavy dark aluminum window mullions
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 18
  ctx.strokeRect(0, 0, 512, 512)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(246, 0, 16, 512)

  // Frosted Japanese checkpoint sticker on glass
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)'
  ctx.fillRect(36, 142, 184, 52)
  ctx.fillStyle = '#0f172a'
  ctx.font = '900 26px "Hiragino Sans", sans-serif'
  ctx.fillText(label, 128, 178)

  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Crisp Diamond Chain-Link Perimeter Security Fence Texture (Alpha Cutout!)
 */
function createChainLinkFenceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)'
  ctx.lineWidth = 3.2
  for (let i = -256; i < 512; i += 28) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(i + 256, 0); ctx.lineTo(i, 256); ctx.stroke()
  }
  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy, 4, 2)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Red-and-White Striped Boom-Barrier Arm Texture
 */
function createBoomBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 64
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#f1f5f9'
  ctx.fillRect(0, 0, 512, 64)
  ctx.fillStyle = '#dc2626'
  for (let x = -32; x < 544; x += 64) {
    ctx.beginPath()
    ctx.moveTo(x, 64); ctx.lineTo(x + 32, 64); ctx.lineTo(x + 52, 0); ctx.lineTo(x + 20, 0)
    ctx.closePath(); ctx.fill()
  }
  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createHazardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#18202c'
  ctx.fillRect(0, 0, 256, 64)
  ctx.fillStyle = '#eab308'
  for (let i = -64; i < 320; i += 44) {
    ctx.beginPath()
    ctx.moveTo(i, 64); ctx.lineTo(i + 20, 64); ctx.lineTo(i + 48, 0); ctx.lineTo(i + 28, 0)
    ctx.closePath(); ctx.fill()
  }
  for (let i = 0; i < 240; i += 1) {
    ctx.fillStyle = 'rgba(12, 16, 24, 0.28)'
    ctx.fillRect(Math.random() * 256, Math.random() * 64, 4, 2)
  }
  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy, 1, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createAmmoBoxTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#333e29'
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 1600; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(18,22,14,0.34)' : 'rgba(102,118,86,0.18)'
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4)
  }
  ctx.strokeStyle = '#1d2417'
  ctx.lineWidth = 24
  ctx.strokeRect(14, 14, 484, 484)
  ctx.fillStyle = '#ead492'
  ctx.font = '900 144px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.fillText('.50', 256, 265)
  ctx.font = '800 42px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillText('TAKKEN-SEC', 256, 360)
  ctx.font = '700 24px ui-monospace, monospace'
  ctx.fillStyle = 'rgba(234, 212, 146, 0.72)'
  ctx.fillText('LOT 04-2026 // AP-INCENDIARY', 256, 424)
  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createDeskRadarTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 192
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#06121c'
  ctx.fillRect(0, 0, 256, 192)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)'
  ctx.lineWidth = 1.5
  for (let x = 0; x < 256; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 192); ctx.stroke() }
  for (let y = 0; y < 192; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke() }
  ctx.strokeStyle = '#5eead4'
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(128, 102, 56, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.arc(128, 102, 30, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = '#ff2a55'
  ctx.beginPath(); ctx.arc(128, 72, 6, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#fb7185'
  ctx.font = '800 18px ui-monospace, monospace'
  ctx.fillText('BREACH // GATE-04', 18, 26)
  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createBuildingWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#0c1320'
  ctx.fillRect(0, 0, 256, 512)
  for (let y = 16; y < 496; y += 24) {
    for (let x = 14; x < 242; x += 22) {
      const r = Math.random()
      if (r < 0.22) {
        ctx.fillStyle = r < 0.08 ? '#fde68a' : r < 0.16 ? '#7dd3fc' : '#475569'
        ctx.fillRect(x, y, 13, 14)
      } else {
        ctx.fillStyle = '#141f33'
        ctx.fillRect(x, y, 13, 14)
      }
    }
  }
  const tex = applySharpFiltering(new THREE.CanvasTexture(c), maxAnisotropy, 1, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 118)
  g.addColorStop(0, 'rgba(3, 6, 12, 0.88)')
  g.addColorStop(0.55, 'rgba(6, 10, 18, 0.48)')
  g.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildPortraitCutoutRGBA(img: HTMLImageElement): HTMLCanvasElement {
  const srcW = img.naturalWidth || 512
  const srcH = img.naturalHeight || 512
  const raw = document.createElement('canvas')
  raw.width = srcW
  raw.height = srcH
  const rctx = raw.getContext('2d', { willReadFrequently: true })!
  rctx.drawImage(img, 0, 0, srcW, srcH)

  try {
    const imgData = rctx.getImageData(0, 0, srcW, srcH)
    const data = imgData.data
    const samples = [[8, 8], [srcW - 9, 8], [Math.floor(srcW * 0.16), 8], [Math.floor(srcW * 0.84), 8]]
    let rSum = 0; let gSum = 0; let bSum = 0
    for (const [sx, sy] of samples) {
      const idx = (sy! * srcW + sx!) * 4
      rSum += data[idx]!; gSum += data[idx + 1]!; bSum += data[idx + 2]!
    }
    const bgR = rSum / 4; const bgG = gSum / 4; const bgB = bSum / 4
    const bgLuma = bgR * 0.299 + bgG * 0.587 + bgB * 0.114
    const visited = new Uint8Array(srcW * srcH)
    const queue = new Int32Array(srcW * srcH)
    let head = 0; let tail = 0
    const isBg = (p: number) => {
      const idx = p * 4
      const r = data[idx]!; const g = data[idx + 1]!; const b = data[idx + 2]!
      const dr = Math.abs(r - bgR); const dg = Math.abs(g - bgG); const db = Math.abs(b - bgB)
      const luma = r * 0.299 + g * 0.587 + b * 0.114
      return dr + dg + db < 48 && Math.max(dr, dg, db) < 25 && luma >= bgLuma - 14
    }
    const seed = (x: number, y: number) => {
      const p = y * srcW + x
      if (!visited[p] && isBg(p)) { visited[p] = 1; queue[tail++] = p }
    }
    for (let x = 0; x < srcW; x += 1) seed(x, 0)
    for (let y = 0; y < Math.floor(srcH * 0.72); y += 1) { seed(0, y); seed(srcW - 1, y) }
    while (head < tail) {
      const p = queue[head++]!
      data[p * 4 + 3] = 0
      const x = p % srcW
      const y = (p - x) / srcW
      if (x > 0 && !visited[p - 1] && isBg(p - 1)) { visited[p - 1] = 1; queue[tail++] = p - 1 }
      if (x < srcW - 1 && !visited[p + 1] && isBg(p + 1)) { visited[p + 1] = 1; queue[tail++] = p + 1 }
      if (y > 0 && !visited[p - srcW] && isBg(p - srcW)) { visited[p - srcW] = 1; queue[tail++] = p - srcW }
      if (y < srcH - 1 && !visited[p + srcW] && isBg(p + srcW)) { visited[p + srcW] = 1; queue[tail++] = p + srcW }
    }
    rctx.putImageData(imgData, 0, 0)
  } catch {
    // ignore
  }
  return raw
}

interface SuitPalette {
  jacket: string
  jacketShadow: string
  trousers: string
  shirt: string
  tie: string
  skin: string
}

function getSuitPalette(avatarStyle: string): SuitPalette {
  switch (avatarStyle) {
    case 'blazer-blue':
      return { jacket: '#1e304a', jacketShadow: '#101c2d', trousers: '#152236', shirt: '#e2e8f0', tie: '#881337', skin: '#d6c3b4' }
    case 'suit-brown':
      return { jacket: '#3a2b24', jacketShadow: '#231914', trousers: '#251d1a', shirt: '#ebe4d6', tie: '#4c1d24', skin: '#d4c0b0' }
    case 'exec-woman':
      return { jacket: '#2d2332', jacketShadow: '#18121c', trousers: '#1b1620', shirt: '#e5e7eb', tie: '#6b2135', skin: '#ddd0c6' }
    case 'helmet':
      return { jacket: '#273545', jacketShadow: '#151e28', trousers: '#1f2937', shirt: '#d6dce2', tie: '#ca8a04', skin: '#cfb8a6' }
    case 'homemaker':
      return { jacket: '#4a3d38', jacketShadow: '#2d2522', trousers: '#22262e', shirt: '#ece6dc', tie: '#5c4b43', skin: '#dcd0c4' }
    case 'casual':
      return { jacket: '#29333d', jacketShadow: '#161c24', trousers: '#1c232d', shirt: '#cbd5e1', tie: '#334155', skin: '#d6c4b6' }
    default:
      return { jacket: '#1b2230', jacketShadow: '#0e131c', trousers: '#131822', shirt: '#dde3eb', tie: '#6f1d28', skin: '#d5c4b6' }
  }
}

/**
 * Renders a crisp, grounded 768x1024 RGBA Japanese business-suit humanoid silhouette
 * seamlessly fused with the interrogated visitor's real portrait — pure 《最后一部电梯》
 * everyday uncanny horror (ZERO green-screen edge, ZERO cheesy sci-fi tentacles).
 */
function paintFullBodyDoppelganger(
  ctx: CanvasRenderingContext2D,
  portraitCutout: HTMLCanvasElement | null,
  avatarStyle: string,
  uncanny: boolean,
) {
  const W = 768
  const H = 1024
  ctx.clearRect(0, 0, W, H)

  const pal = getSuitPalette(avatarStyle)
  const skinTone = uncanny ? '#b8c0bc' : pal.skin

  ctx.save()

  // 1. Tailored dark trousers & polished black leather shoes (y: 550..992)
  const drawLeg = (cx: number, side: number) => {
    const legGrad = ctx.createLinearGradient(cx - 50, 560, cx + 50, 560)
    legGrad.addColorStop(0, pal.jacketShadow)
    legGrad.addColorStop(0.5, pal.trousers)
    legGrad.addColorStop(1, '#090d14')
    ctx.fillStyle = legGrad
    ctx.beginPath()
    ctx.moveTo(cx - 54, 558)
    ctx.lineTo(cx + 54, 558)
    ctx.lineTo(cx + 36 + side * 6, 948)
    ctx.lineTo(cx - 32 + side * 6, 948)
    ctx.closePath()
    ctx.fill()
    // Subtle vertical pressed trouser crease
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(cx + side * 2, 585)
    ctx.lineTo(cx + side * 4, 938)
    ctx.stroke()

    // Black leather office shoe
    ctx.fillStyle = '#090c12'
    ctx.beginPath()
    ctx.ellipse(cx + side * 12, 964, 48, 22, side * 0.08, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(226, 232, 240, 0.22)'
    ctx.beginPath()
    ctx.ellipse(cx + side * 18, 958, 18, 5, side * 0.06, 0, Math.PI * 2)
    ctx.fill()
  }
  drawLeg(322, -1)
  drawLeg(446, 1)

  // 2. Stiff hanging uncanny arms & pale fingers at sides (classic 《最后一部电梯》 rigid posture!)
  const drawArm = (side: -1 | 1) => {
    const sx = 384 + side * 134
    const ex = 384 + side * (uncanny ? 156 : 148)
    const wy = uncanny ? 628 : 596
    const armGrad = ctx.createLinearGradient(sx - 30, 290, sx + 30, 290)
    armGrad.addColorStop(0, pal.jacketShadow)
    armGrad.addColorStop(0.55, pal.jacket)
    armGrad.addColorStop(1, '#0b1019')
    ctx.strokeStyle = armGrad
    ctx.lineWidth = 58
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(sx, 314)
    ctx.quadraticCurveTo(ex + side * 10, 456, ex, wy)
    ctx.stroke()

    // Crisp white shirt cuff
    ctx.fillStyle = pal.shirt
    ctx.fillRect(ex - 20, wy - 6, 40, 14)

    // Pale uncanny hand + slightly elongated rigid fingers
    ctx.fillStyle = skinTone
    ctx.strokeStyle = '#18202c'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.ellipse(ex, wy + 26, 19, 24, side * 0.08, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    for (let f = -1.5; f <= 1.5; f += 1) {
      ctx.beginPath()
      ctx.ellipse(ex + f * 7.5, wy + (uncanny ? 54 : 44), 4.2, uncanny ? 22 : 14, side * 0.05, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }
  drawArm(-1)
  drawArm(1)

  // 3. Tailored suit jacket torso (y: 266..608)
  const torsoGrad = ctx.createLinearGradient(230, 270, 538, 600)
  torsoGrad.addColorStop(0, pal.jacketShadow)
  torsoGrad.addColorStop(0.32, pal.jacket)
  torsoGrad.addColorStop(0.68, pal.jacket)
  torsoGrad.addColorStop(1, '#0b101a')
  ctx.fillStyle = torsoGrad
  ctx.beginPath()
  ctx.moveTo(234, 304)
  ctx.quadraticCurveTo(256, 266, 336, 262)
  ctx.lineTo(432, 262)
  ctx.quadraticCurveTo(512, 266, 534, 304)
  ctx.lineTo(516, 594)
  ctx.quadraticCurveTo(454, 614, 384, 608)
  ctx.quadraticCurveTo(314, 614, 252, 594)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(8, 12, 20, 0.85)'
  ctx.lineWidth = 4
  ctx.stroke()

  // Crisp V-neck white dress shirt & tie
  ctx.fillStyle = uncanny ? '#cfd6d2' : pal.shirt
  ctx.beginPath()
  ctx.moveTo(334, 262)
  ctx.lineTo(434, 262)
  ctx.lineTo(384, 424)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = pal.tie
  ctx.beginPath()
  ctx.moveTo(372, 274)
  ctx.lineTo(396, 274)
  ctx.lineTo(400, 384)
  ctx.lineTo(384, 418)
  ctx.lineTo(368, 384)
  ctx.closePath()
  ctx.fill()

  // Suit lapels & metallic buttons
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(330, 266); ctx.lineTo(318, 342); ctx.lineTo(384, 434)
  ctx.moveTo(438, 266); ctx.lineTo(450, 342); ctx.lineTo(384, 434)
  ctx.stroke()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath(); ctx.arc(384, 466, 6.5, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(384, 514, 6.5, 0, Math.PI * 2); ctx.fill()

  // Subtle belt line & suit pocket details
  ctx.fillStyle = 'rgba(9, 13, 20, 0.6)'
  ctx.fillRect(274, 540, 74, 8)
  ctx.fillRect(420, 540, 74, 8)

  // 4. Seamlessly composite the interrogated visitor's REAL portrait (head + upper shoulders)!
  if (portraitCutout) {
    const pw = portraitCutout.width || 512
    const ph = portraitCutout.height || 512
    const headCanvas = document.createElement('canvas')
    headCanvas.width = 460
    headCanvas.height = 460
    const hc = headCanvas.getContext('2d')!
    hc.drawImage(portraitCutout, 0, 0, pw, ph * 0.72, 0, 0, 460, 460)

    // Smooth feather mask at lower chest so the portrait's real jacket collar melts seamlessly into the 3D suit!
    hc.globalCompositeOperation = 'destination-in'
    const feather = hc.createLinearGradient(0, 0, 0, 460)
    feather.addColorStop(0, 'rgba(255,255,255,1)')
    feather.addColorStop(0.66, 'rgba(255,255,255,1)')
    feather.addColorStop(0.95, 'rgba(255,255,255,0)')
    hc.fillStyle = feather
    hc.fillRect(0, 0, 460, 460)
    hc.globalCompositeOperation = 'source-over'

    ctx.drawImage(headCanvas, 154, 14, 460, 460)
  }

  ctx.restore()
}

/* -------------------------------------------------------------------------- */
/* 1. Razor-Sharp Architectural 3D Tokyo Security Checkpoint (宅建契約検問所) */
/* -------------------------------------------------------------------------- */

export interface CheckpointEnvRefs {
  policeRedLight: THREE.PointLight
  policeBlueLight: THREE.PointLight
  updateEnv: (dt: number, elapsed: number) => void
}

export function buildTokyoCheckpointEnv(scene: THREE.Scene, maxAnisotropy = 8): CheckpointEnvRefs {
  scene.background = new THREE.Color(0x070d18)
  // Much cleaner, lighter atmospheric fog so ALL checkpoint architecture stays razor-sharp (NOT blurry!)
  scene.fog = new THREE.FogExp2(0x08101e, 0.0145)

  // Procedural Animated Storm Cloud Sky Dome
  const skyUniforms = { uTime: { value: 0 } }
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
        return v;
      }
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec2 uv = dir.xz / (h + 0.22);
        float c = fbm(uv * 1.35 + vec2(uTime * 0.03, uTime * 0.015));
        float c2 = fbm(uv * 2.8 - vec2(uTime * 0.02, 0.0));
        float cloud = smoothstep(0.32, 0.78, c * 0.7 + c2 * 0.3);
        vec3 baseSky = mix(vec3(0.05, 0.08, 0.14), vec3(0.02, 0.035, 0.065), h);
        vec3 cloudCol = vec3(0.16, 0.23, 0.34);
        vec3 col = mix(baseSky, cloudCol, cloud * (0.3 + 0.55 * (1.0 - h)));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(68, 24, 16), skyMat))

  // Architectural Checkpoint Lighting (Crisp Visibility Across Entire Checkpoint!)
  scene.add(new THREE.HemisphereLight(0x7cb3f0, 0x151e2e, 0.92))

  const moon = new THREE.DirectionalLight(0xa5c9f5, 1.15)
  moon.position.set(-6, 16, 8)
  scene.add(moon)

  // Overhead Checkpoint Canopy Floodlights (left, center, right)
  const centerSpot = new THREE.SpotLight(0xffe9c4, 42, 26, Math.PI / 3.8, 0.52, 1.25)
  centerSpot.position.set(0, 6.2, -3.4)
  centerSpot.target.position.set(0, 1.1, -5.2)
  scene.add(centerSpot)
  scene.add(centerSpot.target)

  const gateFillLight = new THREE.PointLight(0x93c5fd, 16, 18)
  gateFillLight.position.set(0, 4.2, -6.2)
  scene.add(gateFillLight)

  const boothWarmLeft = new THREE.PointLight(0x38bdf8, 12, 11)
  boothWarmLeft.position.set(-3.4, 2.5, -5.0)
  scene.add(boothWarmLeft)

  const boothWarmRight = new THREE.PointLight(0x38bdf8, 12, 11)
  boothWarmRight.position.set(3.4, 2.5, -5.0)
  scene.add(boothWarmRight)

  // Soft Fresnel Volumetric Spotlight Cone (no hard triangle edge!)
  const volShaft = new THREE.Mesh(
    new THREE.ConeGeometry(2.8, 6.6, 24, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edgeFade = pow(abs(dot(vNormalView, vViewDir)), 2.0);
          float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
          float a = edgeFade * vertFade * 0.068;
          gl_FragColor = vec4(1.0, 0.91, 0.74, a);
        }
      `,
    }),
  )
  volShaft.position.set(0, 3.3, -4.8)
  scene.add(volShaft)

  const horrorUnderLight = new THREE.PointLight(0xe11d48, 8.5, 6.5)
  horrorUnderLight.position.set(0, 0.35, -4.7)
  scene.add(horrorUnderLight)

  // 1. Crisp 1024x1024 Checkpoint Road Surface with "止まれ / CHECKPOINT LANE 04" & Wet Puddles!
  const roadPBR = createCheckpointRoadTexture(maxAnisotropy)
  const laneRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 13.5),
    new THREE.MeshStandardMaterial({
      map: roadPBR.map,
      roughnessMap: roadPBR.roughnessMap,
      bumpMap: roadPBR.bumpMap,
      bumpScale: 0.02,
      roughness: 0.85,
      metalness: 0.38,
    }),
  )
  laneRoad.rotation.x = -Math.PI / 2
  laneRoad.position.set(0, 0.005, -6.4)
  scene.add(laneRoad)

  // Outer surrounding dark wet asphalt apron
  const outerApron = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 70),
    new THREE.MeshStandardMaterial({ color: 0x101724, roughness: 0.35, metalness: 0.35 }),
  )
  outerApron.rotation.x = -Math.PI / 2
  outerApron.position.set(0, 0, -24)
  scene.add(outerApron)

  // Glowing Amber/Red Embedded Road Cat's-Eye Studs guiding the checkpoint lane!
  const studMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.35, 0.25) })
  for (let z = -2.6; z >= -8.6; z -= 1.2) {
    for (const sx of [-2.45, 2.45]) {
      const stud = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.14), studMat)
      stud.position.set(sx, 0.02, z)
      scene.add(stud)
    }
  }

  // 2. Central Reinforced Checkpoint Gate Portal + Half-Raised Blast Shutter + LED Gantry Sign!
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a364a, metalness: 0.72, roughness: 0.35 })
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.76, roughness: 0.4 })
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b475c, roughness: 0.82 })
  const hazardMat = new THREE.MeshStandardMaterial({ map: createHazardTexture(maxAnisotropy), roughness: 0.55 })

  // Heavy Checkpoint Gate Frame & Corrugated Blast Shutter directly behind the impostor (z = -8.6m)
  const shutterTex = createBlastShutterTexture(maxAnisotropy)
  const blastShutter = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 4.4, 0.26),
    new THREE.MeshStandardMaterial({ map: shutterTex, metalness: 0.58, roughness: 0.42 }),
  )
  blastShutter.position.set(0, 2.25, -8.8)
  scene.add(blastShutter)

  // Heavy concrete & steel gate arch surrounding the blast shutter
  for (const side of [-1, 1]) {
    const gateWall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.4, 1.15), concreteMat)
    gateWall.position.set(side * 3.3, 2.7, -8.6)
    scene.add(gateWall)

    const wallHazard = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.34, 1.18), hazardMat)
    wallHazard.position.set(side * 3.3, 0.9, -8.6)
    scene.add(wallHazard)

    // Wall-mounted CCTV security camera with glowing red REC indicator
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.32), darkSteelMat)
    camBody.position.set(side * 2.68, 4.3, -8.0)
    camBody.rotation.set(0.32, side * -0.35, 0)
    scene.add(camBody)
    const recDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.15, 0.25) }),
    )
    recDot.position.set(side * 2.63, 4.28, -7.83)
    scene.add(recDot)
  }

  // Overhead Checkpoint Roof Canopy & Illuminated Japanese LED Gantry Signboard!
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.48, 4.4), darkSteelMat)
  canopyRoof.position.set(0, 5.45, -7.0)
  scene.add(canopyRoof)

  // Support I-beam steel columns supporting the canopy
  for (const side of [-1, 1]) {
    for (const cz of [-5.2, -8.6]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.34, 5.4, 0.34), steelMat)
      col.position.set(side * 5.8, 2.7, cz)
      scene.add(col)
    }
  }

  // Crisp Illuminated Checkpoint Gate LED Signboard mounted directly on the GATE-04 lintel (clearly framed in view!)
  const signTex = createOverheadSignTexture(maxAnisotropy)
  const signBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(5.3, 1.12),
    new THREE.MeshBasicMaterial({ map: signTex }),
  )
  signBoard.position.set(0, 3.88, -8.35)
  scene.add(signBoard)

  const signBackplate = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.24, 0.24), darkSteelMat)
  signBackplate.position.set(0, 3.88, -8.49)
  scene.add(signBackplate)

  // Twin Overhead Industrial Floodlight Fixtures hanging from canopy
  for (const fx of [-2.4, 0, 2.4]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.36), darkSteelMat)
    housing.position.set(fx, 5.16, -5.2)
    scene.add(housing)
    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.06, 0.24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.75, 1.35) }),
    )
    bulb.position.set(fx, 5.06, -5.2)
    scene.add(bulb)
  }

  // 3. Twin Illuminated 3D Guard Inspection Booths (Left & Right Flanks of the Checkpoint!)
  const boothWinL = createGuardBoothWindowTexture(maxAnisotropy, '検問受付 01')
  const boothWinR = createGuardBoothWindowTexture(maxAnisotropy, '警備詰所 02')
  const boothBeaconRedMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.2, 0.32) })
  const boothBeaconAmberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.5, 0.2) })

  function buildGuardBooth(x: number, z: number, rotY: number, winTex: THREE.CanvasTexture, beaconMat: THREE.Material) {
    const grp = new THREE.Group()
    // Raised concrete island plinth
    const island = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 3.8), concreteMat)
    island.position.y = 0.12
    grp.add(island)
    const islandStripe = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.14, 3.84), hazardMat)
    islandStripe.position.y = 0.12
    grp.add(islandStripe)

    // Lower armored steel booth body
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.25, 2.7), steelMat)
    lower.position.y = 0.86
    grp.add(lower)

    // Illuminated window band with visible security monitors & Japanese sticker!
    const winMat = new THREE.MeshBasicMaterial({ map: winTex })
    const frontWin = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 1.35), winMat)
    frontWin.position.set(0, 2.15, 1.36)
    grp.add(frontWin)
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(2.52, 1.35), winMat)
    sideWin.position.set(x < 0 ? 1.21 : -1.21, 2.15, 0)
    sideWin.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2
    grp.add(sideWin)

    // Upper steel frame + overhanging corrugated rain roof
    const upperBox = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 2.7), darkSteelMat)
    upperBox.position.y = 2.15
    grp.add(upperBox)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, 3.2), darkSteelMat)
    roof.position.y = 2.96
    grp.add(roof)

    // Roof rotating warning beacon dome
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.24, 12), beaconMat)
    beacon.position.set(x < 0 ? 0.95 : -0.95, 3.2, 1.1)
    grp.add(beacon)

    grp.position.set(x, 0, z)
    grp.rotation.y = rotY
    scene.add(grp)
  }

  buildGuardBooth(-4.4, -6.2, 0.14, boothWinL, boothBeaconRedMat)
  buildGuardBooth(4.5, -6.3, -0.14, boothWinR, boothBeaconAmberMat)

  // 4. Red-and-White Striped Mechanical Boom-Barrier Gates (Left lowered, Right tilted up!)
  const boomTex = createBoomBarrierTexture(maxAnisotropy)
  const boomMat = new THREE.MeshStandardMaterial({ map: boomTex, roughness: 0.42, metalness: 0.25 })
  const boomBoxMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.48, metalness: 0.35 })

  // Left Boom Housing + Lowered Barrier Arm blocking left side
  const boomPedL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 0.42), boomBoxMat)
  boomPedL.position.set(-2.9, 0.58, -4.3)
  scene.add(boomPedL)
  const boomArmL = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.08), boomMat)
  boomArmL.position.set(-1.75, 1.02, -4.25)
  scene.add(boomArmL)

  // Right Boom Housing + Raised/Snapped Barrier Arm (breached!)
  const boomPedR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 0.42), boomBoxMat)
  boomPedR.position.set(2.95, 0.58, -4.3)
  scene.add(boomPedR)
  const boomArmR = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.08), boomMat)
  boomArmR.position.set(2.25, 1.85, -4.25)
  boomArmR.rotation.z = -0.82
  scene.add(boomArmR)

  // 5. Chain-Link Perimeter Security Fences + Concrete Jersey Barriers + Glowing Traffic Cones!
  const fenceTex = createChainLinkFenceTexture(maxAnisotropy)
  const fenceMat = new THREE.MeshBasicMaterial({ map: fenceTex, transparent: true, side: THREE.DoubleSide })
  for (const side of [-1, 1]) {
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 3.6), fenceMat)
    fence.position.set(side * 7.6, 1.85, -8.5)
    scene.add(fence)
  }

  const barrierPositions: [number, number, number][] = [
    [-3.6, -3.5, 0.25],
    [3.7, -3.6, -0.25],
  ]
  for (const [bx, bz, rot] of barrierPositions) {
    const grp = new THREE.Group()
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.88, 0.52), concreteMat)
    base.position.y = 0.44
    grp.add(base)
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.22, 0.55), hazardMat)
    strip.position.y = 0.68
    grp.add(strip)
    grp.position.set(bx, 0, bz)
    grp.rotation.y = rot
    scene.add(grp)
  }

  // Reflective Orange Traffic Cones with White Bands flanking the lane
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45 })
  const coneBandMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  for (const [cx, cz] of [[-2.3, -3.7], [2.35, -3.7], [-2.5, -6.8], [2.55, -6.8]]) {
    const cGrp = new THREE.Group()
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.62, 12), coneMat)
    cone.position.y = 0.31
    cGrp.add(cone)
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.12, 0.13, 12), coneBandMat)
    band.position.y = 0.38
    cGrp.add(band)
    cGrp.position.set(cx!, 0, cz!)
    scene.add(cGrp)
  }

  // 6. Detailed Foreground Armored Firing Counter: `.50 TAKKEN-SEC` Ammo Crate + Live Security Radar Monitor!
  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.64, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x202a3b, metalness: 0.62, roughness: 0.4 }),
  )
  parapet.position.set(0, 0.62, -1.55)
  scene.add(parapet)

  const parapetTrim = new THREE.Mesh(new THREE.BoxGeometry(4.82, 0.08, 0.64), hazardMat)
  parapetTrim.position.set(0, 0.92, -1.55)
  scene.add(parapetTrim)

  const ammoBoxTex = createAmmoBoxTexture(maxAnisotropy)
  const ammoGrp = new THREE.Group()
  ammoGrp.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.32, 0.24),
      new THREE.MeshStandardMaterial({ map: ammoBoxTex, roughness: 0.58, metalness: 0.3 }),
    ),
  )
  const ammoLid = new THREE.Mesh(
    new THREE.BoxGeometry(0.41, 0.055, 0.265),
    new THREE.MeshStandardMaterial({ color: 0x283220, roughness: 0.54, metalness: 0.34 }),
  )
  ammoLid.position.y = 0.18
  ammoGrp.add(ammoLid)
  const latchMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 })
  for (const lx of [-0.12, 0.12]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.075, 0.025), latchMat)
    latch.position.set(lx, 0.145, 0.13)
    ammoGrp.add(latch)
  }
  ammoGrp.position.set(-0.56, 1.09, -1.48)
  ammoGrp.rotation.y = 0.22
  scene.add(ammoGrp)

  // Compact Glowing Checkpoint Radar Monitor next to the ammo crate!
  const monGrp = new THREE.Group()
  const monBezel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.06), darkSteelMat)
  monGrp.add(monBezel)
  const monScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.31, 0.21),
    new THREE.MeshBasicMaterial({ map: createDeskRadarTexture(maxAnisotropy) }),
  )
  monScreen.position.z = 0.032
  monGrp.add(monScreen)
  monGrp.position.set(-0.98, 1.08, -1.42)
  monGrp.rotation.set(-0.16, 0.38, 0)
  scene.add(monGrp)

  // 7. 3D Japanese Police Patrol Car parked behind the right checkpoint lane with Flashing Strobes!
  const carGrp = new THREE.Group()
  const carDark = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.68, roughness: 0.24 })
  const carWhite = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.35, roughness: 0.32 })
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 4.3), carDark)
  lowerBody.position.y = 0.55
  carGrp.add(lowerBody)
  const upperCabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.58, 2.2), carWhite)
  upperCabin.position.set(0, 1.12, -0.15)
  carGrp.add(upperCabin)

  const redStrobeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.25, 0.45) })
  const blueStrobeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.5, 2.8) })
  const lightBarRed = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.22), redStrobeMat)
  lightBarRed.position.set(-0.28, 1.48, -0.1)
  carGrp.add(lightBarRed)
  const lightBarBlue = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.22), blueStrobeMat)
  lightBarBlue.position.set(0.28, 1.48, -0.1)
  carGrp.add(lightBarBlue)

  for (const hx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.16, 0.08),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.6) }),
    )
    hl.position.set(hx, 0.62, 2.16)
    carGrp.add(hl)
  }
  carGrp.position.set(6.4, 0, -13.0)
  carGrp.rotation.y = -0.76
  scene.add(carGrp)

  const policeRedLight = new THREE.PointLight(0xff1e4d, 14, 16)
  policeRedLight.position.set(5.9, 2.2, -12.6)
  scene.add(policeRedLight)

  const policeBlueLight = new THREE.PointLight(0x38bdf8, 14, 16)
  policeBlueLight.position.set(6.9, 2.2, -13.0)
  scene.add(policeBlueLight)

  // 8. Sharp Tokyo Midnight City Skyline & Industrial Crane Behind the Checkpoint
  const bldgTex = createBuildingWindowTexture(maxAnisotropy)
  const bldgMat = new THREE.MeshStandardMaterial({ map: bldgTex, roughness: 0.68, metalness: 0.18 })
  const towers: [number, number, number, number, number][] = [
    [-14, -22, 6.5, 24, 6],
    [-8.5, -28, 6, 30, 6],
    [13, -23, 6.5, 25, 6],
    [8.0, -31, 6, 32, 6],
    [-1.0, -36, 8, 28, 6],
    [17, -18, 5.5, 19, 5],
    [-17, -17, 5.5, 18, 5],
  ]
  for (const [tx, tz, tw, th, td] of towers) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), bldgMat)
    mesh.position.set(tx, th / 2, tz)
    scene.add(mesh)
  }

  const craneMat = new THREE.MeshStandardMaterial({ color: 0x7a2b1d, roughness: 0.65, metalness: 0.42 })
  const craneTower = new THREE.Mesh(new THREE.BoxGeometry(0.95, 18, 0.95), craneMat)
  craneTower.position.set(11.5, 9, -20)
  scene.add(craneTower)
  const craneArm = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 0.8), craneMat)
  craneArm.position.set(7.2, 16.8, -19.5)
  craneArm.rotation.z = 0.14
  scene.add(craneArm)

  // 9. 3D Falling Rain Streaks
  const rainCount = 420
  const rainPos = new Float32Array(rainCount * 6)
  const rainVelocities = new Float32Array(rainCount)
  for (let i = 0; i < rainCount; i += 1) {
    const x = (Math.random() - 0.5) * 24
    const y = Math.random() * 14
    const z = -1.8 - Math.random() * 20
    rainPos[i * 6] = x
    rainPos[i * 6 + 1] = y
    rainPos[i * 6 + 2] = z
    rainPos[i * 6 + 3] = x - 0.09
    rainPos[i * 6 + 4] = y - 0.56
    rainPos[i * 6 + 5] = z
    rainVelocities[i] = 13 + Math.random() * 9
  }
  const rainGeometry = new THREE.BufferGeometry()
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
  scene.add(
    new THREE.LineSegments(
      rainGeometry,
      new THREE.LineBasicMaterial({ color: 0xa5b4fc, transparent: true, opacity: 0.28 }),
    ),
  )

  const updateEnv = (dt: number, elapsed: number) => {
    skyUniforms.uTime.value = elapsed
    const strobe = Math.sin(elapsed * 12) > 0
    policeRedLight.intensity = strobe ? 18 : 1.2
    policeBlueLight.intensity = strobe ? 1.2 : 18
    redStrobeMat.color.setRGB(strobe ? 3.0 : 0.4, strobe ? 0.25 : 0.06, strobe ? 0.45 : 0.1)
    blueStrobeMat.color.setRGB(strobe ? 0.08 : 0.35, strobe ? 0.2 : 1.6, strobe ? 0.45 : 3.0)
    boothBeaconRedMat.color.setRGB(strobe ? 2.6 : 0.5, strobe ? 0.2 : 0.05, strobe ? 0.3 : 0.08)
    boothBeaconAmberMat.color.setRGB(strobe ? 0.6 : 2.4, strobe ? 0.35 : 1.4, 0.15)
    horrorUnderLight.intensity = 8.5 + Math.sin(elapsed * 5.2) * 2.8

    const pos = rainGeometry.getAttribute('position') as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    for (let i = 0; i < rainCount; i += 1) {
      const dy = rainVelocities[i]! * dt
      const b = i * 6
      arr[b + 1] = (arr[b + 1] ?? 0) - dy
      arr[b + 4] = (arr[b + 4] ?? 0) - dy
      arr[b] = (arr[b] ?? 0) - dy * 0.13
      arr[b + 3] = (arr[b + 3] ?? 0) - dy * 0.13
      if ((arr[b + 1] ?? 0) < 0) {
        const nx = (Math.random() - 0.5) * 24
        const ny = 12 + Math.random() * 3
        const nz = -1.8 - Math.random() * 20
        arr[b] = nx; arr[b + 1] = ny; arr[b + 2] = nz
        arr[b + 3] = nx - 0.09; arr[b + 4] = ny - 0.56; arr[b + 5] = nz
      }
    }
    pos.needsUpdate = true
  }

  return { policeRedLight, policeBlueLight, updateEnv }
}

/* -------------------------------------------------------------------------- */
/* 2. 《最后一部电梯 / 最後のエレベーター》風 GLSL Uncanny Valley Impostor Rig */
/* -------------------------------------------------------------------------- */

export interface ImpostorRig {
  root: THREE.Group
  hitMeshes: THREE.Mesh[]
  classifyHitUV: (uv: THREE.Vector2) => HitZone | null
  setHpRatio: (ratio: number) => void
  setMuzzleFlash: (flash: number) => void
  triggerHitReaction: (zone: HitZone, uv: THREE.Vector2) => void
  triggerDefeat: () => void
  updateAnimation: (dt: number, elapsed: number) => void
}

export function buildGLSLImpostorRig(
  portraitUrl: string,
  avatarStyle: string,
  anomalyType: ImpostorAnomalyType = 'neck-snap',
  maxAnisotropy = 8,
): ImpostorRig {
  const anomalyInfo = getAnomalyInfo(anomalyType)
  const root = new THREE.Group()
  root.position.set(0, 0, -4.7)

  // Grounded wet-asphalt contact shadow beneath shoes (no cheesy glowing magic runes!)
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.15),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  )
  shadowPlane.rotation.x = -Math.PI / 2
  shadowPlane.position.y = 0.02
  root.add(shadowPlane)

  // Dying cold-white/sickly-green corridor fluorescent light right above the impostor (《最后一部电梯》 signature!)
  const corridorFluorescent = new THREE.PointLight(0xd1fae5, 6.2, 8.5, 1.5)
  corridorFluorescent.position.set(0, 3.1, 0.7)
  root.add(corridorFluorescent)

  const humanCanvas = document.createElement('canvas')
  humanCanvas.width = 768
  humanCanvas.height = 1024
  const hCtx = humanCanvas.getContext('2d')!

  const uncannyCanvas = document.createElement('canvas')
  uncannyCanvas.width = 768
  uncannyCanvas.height = 1024
  const uCtx = uncannyCanvas.getContext('2d')!

  // Paint immediate suit silhouette before portrait finishes loading
  paintFullBodyDoppelganger(hCtx, null, avatarStyle, false)
  paintFullBodyDoppelganger(uCtx, null, avatarStyle, true)

  const humanTex = applySharpFiltering(new THREE.CanvasTexture(humanCanvas), maxAnisotropy)
  humanTex.colorSpace = THREE.SRGBColorSpace
  const uncannyTex = applySharpFiltering(new THREE.CanvasTexture(uncannyCanvas), maxAnisotropy)
  uncannyTex.colorSpace = THREE.SRGBColorSpace

  const pImg = new Image()
  pImg.onload = () => {
    const cleanCutout = buildPortraitCutoutRGBA(pImg)
    const uncannyPortrait = buildUncannyPortraitVariant(cleanCutout, anomalyType)
    paintFullBodyDoppelganger(hCtx, cleanCutout, avatarStyle, false)
    paintFullBodyDoppelganger(uCtx, uncannyPortrait, avatarStyle, true)
    humanTex.needsUpdate = true
    uncannyTex.needsUpdate = true
  }
  pImg.src = portraitUrl

  const uniforms = {
    uHumanTex: { value: humanTex },
    uUncannyTex: { value: uncannyTex },
    uAnomalyType: { value: anomalyInfo.shaderIndex },
    uTime: { value: 0 },
    uIntro: { value: 0 },
    uCorruption: { value: 0.38 },
    uHitUV: { value: new THREE.Vector2(0.5, 0.7) },
    uHitImpulse: { value: 0 },
    uHeadSnap: { value: 0 },
    uTorsoTwist: { value: 0 },
    uGlitch: { value: 0 },
    uMuzzleFlash: { value: 0 },
    uStrobe: { value: 0 },
    uFluorescent: { value: 1.0 },
    uDissolve: { value: 0 },
  }

  const bodyGeo = new THREE.PlaneGeometry(1.76, 2.38, 40, 56)
  const bodyMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntro;
      uniform float uAnomalyType;
      uniform float uCorruption;
      uniform vec2 uHitUV;
      uniform float uHitImpulse;
      uniform float uHeadSnap;
      uniform float uTorsoTwist;
      uniform float uGlitch;
      uniform float uDissolve;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;

        float legMask = smoothstep(0.48, 0.22, uv.y);
        float upperMask = smoothstep(0.42, 0.68, uv.y);
        float headMask = smoothstep(0.73, 0.81, uv.y);

        // Grounded desperate human sprint & recoil stagger (no supernatural neck break or elongation)
        float strideFade = 1.0 - uIntro;
        if (strideFade > 0.001) {
          float walk = uTime * 10.5;
          float legSign = uv.x < 0.5 ? 1.0 : -1.0;
          pos.z += sin(walk) * legSign * 0.21 * legMask * strideFade;
          pos.y += abs(sin(walk)) * 0.06 * strideFade;
        }

        float breath = sin(uTime * 3.0);
        pos.z += breath * 0.032 * smoothstep(0.45, 0.72, uv.y);
        pos.x += sin(uTime * 1.4) * 0.022 * upperMask;

        float tiltAng = uHeadSnap * 0.28;
        vec2 headPivot = vec2(0.0, 0.62);
        vec2 rel = pos.xy - headPivot;
        float c = cos(tiltAng * headMask);
        float s = sin(tiltAng * headMask);
        pos.xy = headPivot + vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
        pos.z -= uHeadSnap * 0.22 * headMask;

        // Bullet impact stagger & recoil shockwave
        pos.z += uTorsoTwist * (uv.x - 0.5) * 0.55 * upperMask;
        float distHit = length((uv - uHitUV) * vec2(0.75, 1.0));
        float shock = exp(-distHit * 10.0) * uHitImpulse;
        pos.z -= shock * 0.22;
        pos.xy += normalize(uv - uHitUV + vec2(0.0001)) * shock * 0.045;

        if (uDissolve > 0.001) {
          float fall = smoothstep(0.0, 0.85, uDissolve);
          pos.y -= fall * 0.55 * (0.35 + uv.y * 0.65);
          pos.z -= fall * 0.6 * uv.y;
        }

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uHumanTex;
      uniform sampler2D uUncannyTex;
      uniform float uAnomalyType;
      uniform float uTime;
      uniform float uCorruption;
      uniform vec2 uHitUV;
      uniform float uHitImpulse;
      uniform float uGlitch;
      uniform float uMuzzleFlash;
      uniform float uStrobe;
      uniform float uFluorescent;
      uniform float uDissolve;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; }
        return v;
      }

      void main() {
        vec2 uv = vUv;

        // Analog VHS / CCTV horror horizontal scanline tear on glitch or hit
        float tearAmt = abs(uGlitch) * 0.52 + uHitImpulse * 0.4;
        if (tearAmt > 0.03) {
          float band = step(0.7, hash(vec2(floor(uv.y * 36.0), floor(uTime * 26.0))));
          uv.x += (hash(vec2(floor(uv.y * 20.0), floor(uTime * 34.0))) - 0.5) * 0.055 * tearAmt * band;
        }

        // TYPE-03 (vortex-face / 渦顔): Continuous live GPU polar spiral swirling across the visitor's face!
        vec2 uncannyUv = uv;
        if (abs(uAnomalyType - 2.0) < 0.5) {
          vec2 faceCenter = vec2(0.5, 0.84);
          vec2 d = (uncannyUv - faceCenter) * vec2(1.0, 1.35);
          float r = length(d);
          float maxR = 0.135;
          if (r < maxR) {
            float norm = 1.0 - r / maxR;
            float ang = norm * norm * (1.2 + sin(uTime * 2.6) * 0.55) * uCorruption;
            float ca = cos(ang); float sa = sin(ang);
            vec2 rot = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
            uncannyUv = faceCenter + rot / vec2(1.0, 1.35);
          }
        }

        // TYPE-02 (split-grin / 裂けた大口): Subtle uncanny jaw stretch pulse on lower face
        if (abs(uAnomalyType - 1.0) < 0.5) {
          vec2 mouthCenter = vec2(0.5, 0.805);
          vec2 dm = uncannyUv - mouthCenter;
          float mr = length(dm * vec2(1.2, 2.2));
          if (mr < 0.11) {
            float stretch = (1.0 - mr / 0.11) * (0.16 + 0.08 * sin(uTime * 7.5)) * uCorruption;
            uncannyUv.y -= dm.y * stretch;
          }
        }

        vec4 hum = texture2D(uHumanTex, uv);
        vec4 unc = texture2D(uUncannyTex, uncannyUv);

        // Subtle CCTV chromatic aberration split during glitches
        if (tearAmt > 0.08) {
          float shift = 0.007 * tearAmt;
          unc.r = texture2D(uUncannyTex, uncannyUv + vec2(shift, 0.0)).r;
          unc.b = texture2D(uUncannyTex, uncannyUv - vec2(shift, 0.0)).b;
        }

        // Grounded Tokyo crime-thriller fugitive: 100% crisp human portrait & suit (zero supernatural face distortion!)
        vec3 col = hum.rgb;
        float alpha = hum.a;
        if (alpha < 0.08) discard;

        // Realistic Tokyo rainy checkpoint spotlight + red/blue police strobes + muzzle illumination
        float topSpot = (0.64 + 0.48 * smoothstep(0.12, 0.94, uv.y)) * (0.86 + 0.14 * uFluorescent);
        col *= topSpot;

        float rimLeft = smoothstep(0.35, 0.19, uv.x);
        float rimRight = smoothstep(0.65, 0.81, uv.x);
        col += vec3(0.28, 0.05, 0.1) * rimRight * uStrobe;
        col += vec3(0.06, 0.24, 0.42) * rimLeft * (1.0 - uStrobe);
        col += col * (uMuzzleFlash * 1.05) + vec3(0.34, 0.22, 0.12) * uMuzzleFlash * 0.32;

        // Localized bullet impact flash
        float distHit = length((uv - uHitUV) * vec2(0.75, 1.0));
        float hitGlow = exp(-distHit * 14.0) * uHitImpulse;
        col += vec3(2.2, 0.95, 0.42) * hitGlow;

        // Static VHS fade-out collapse on suppression
        if (uDissolve > 0.001) {
          float dn = fbm(uv * 11.0 + vec2(uTime * 1.2, 1.1));
          float cut = uDissolve * 1.22;
          if (dn < cut - 0.08) discard;
          float edge = 1.0 - smoothstep(cut - 0.08, cut + 0.05, dn);
          col = mix(col, vec3(0.82, 0.98, 0.92) * 2.2, edge);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
  })

  const impostorMesh = new THREE.Mesh(bodyGeo, bodyMat)
  impostorMesh.position.set(0, 1.19, 0)
  root.add(impostorMesh)

  const classifyHitUV = (uv: THREE.Vector2): HitZone | null => {
    if (uv.y < 0.04 || uv.y > 0.96) return null
    const dx = Math.abs(uv.x - 0.5)
    if (uv.y >= 0.74 && uv.y <= 0.95 && dx <= 0.14) return 'head'
    if (uv.y >= 0.42 && uv.y < 0.74 && dx <= 0.19) return 'torso'
    if (uv.y >= 0.36 && uv.y < 0.72 && dx > 0.19 && dx <= 0.34) {
      return uv.x < 0.5 ? 'leftArm' : 'rightArm'
    }
    if (uv.y >= 0.04 && uv.y < 0.42 && dx <= 0.18) {
      return uv.x < 0.5 ? 'leftLeg' : 'rightLeg'
    }
    return null
  }

  let introProgress = 0
  let defeated = false
  let dissolveProgress = 0
  let targetCorruption = 0.42
  let currentCorruption = 0.42
  let hitImpulse = 0
  let headSnap = 0
  let torsoTwist = 0
  let glitchTimer = 1.6
  let glitchVal = 0

  const setHpRatio = (ratio: number) => {
    const r = Math.max(0, Math.min(1, ratio))
    targetCorruption = 0.42 + (1 - r) * 0.58
  }

  const setMuzzleFlash = (flash: number) => {
    uniforms.uMuzzleFlash.value = flash
  }

  const triggerHitReaction = (zone: HitZone, uv: THREE.Vector2) => {
    if (defeated) return
    uniforms.uHitUV.value.copy(uv)
    hitImpulse = 1.0
    glitchVal = (Math.random() > 0.5 ? 1 : -1) * (zone === 'head' ? 0.9 : 0.48)
    if (zone === 'head') {
      headSnap = 1.0
      torsoTwist = (uv.x < 0.5 ? -1 : 1) * 0.35
    } else if (zone === 'leftArm') {
      torsoTwist = -0.78
    } else if (zone === 'rightArm') {
      torsoTwist = 0.78
    } else {
      torsoTwist = (uv.x < 0.5 ? -1 : 1) * 0.42
    }
  }

  const triggerDefeat = () => {
    defeated = true
    dissolveProgress = 0
    targetCorruption = 1.0
    hitImpulse = 1.0
    headSnap = 1.0
  }

  const updateAnimation = (dt: number, elapsed: number) => {
    uniforms.uTime.value = elapsed
    uniforms.uStrobe.value = Math.sin(elapsed * 12) > 0 ? 1 : 0

    // Dying overhead elevator/corridor fluorescent stutter
    const flRaw = Math.sin(elapsed * 23.0) * Math.sin(elapsed * 7.3)
    const fluo = flRaw > 0.74 ? 0.28 : 0.92 + Math.sin(elapsed * 3.1) * 0.08
    uniforms.uFluorescent.value = fluo
    corridorFluorescent.intensity = defeated ? Math.max(0, (1 - dissolveProgress) * 6) : 6.4 * fluo

    if (introProgress < 1) {
      introProgress = Math.min(1, introProgress + dt / 0.85)
      const ease = 1 - Math.pow(1 - introProgress, 2)
      root.position.z = -7.6 + ease * 2.9
      uniforms.uIntro.value = ease
    } else {
      // Subtle creeping dread forward as combat intensifies (stops safely at -3.9m)
      root.position.z = -4.7 + (currentCorruption - 0.42) * 1.1
      uniforms.uIntro.value = 1
    }

    currentCorruption += (targetCorruption - currentCorruption) * Math.min(1, dt * 4.2)
    uniforms.uCorruption.value = currentCorruption

    hitImpulse *= Math.exp(-dt * 8.5)
    headSnap *= Math.exp(-dt * 8.0)
    torsoTwist *= Math.exp(-dt * 7.5)
    glitchVal *= Math.exp(-dt * 11.0)

    if (!defeated) {
      glitchTimer -= dt
      if (glitchTimer <= 0) {
        glitchVal = (0.58 + Math.random() * 0.36) * (Math.random() > 0.5 ? 1 : -1)
        glitchTimer = 1.4 + Math.random() * 2.0
      }
    } else {
      dissolveProgress = Math.min(1, dissolveProgress + dt * 0.92)
      uniforms.uDissolve.value = dissolveProgress
      shadowPlane.scale.setScalar(Math.max(0.01, 1 - dissolveProgress))
    }

    uniforms.uHitImpulse.value = hitImpulse
    uniforms.uHeadSnap.value = headSnap
    uniforms.uTorsoTwist.value = torsoTwist
    uniforms.uGlitch.value = glitchVal
  }

  return {
    root,
    hitMeshes: [impostorMesh],
    classifyHitUV,
    setHpRatio,
    setMuzzleFlash,
    triggerHitReaction,
    triggerDefeat,
    updateAnimation,
  }
}

/* -------------------------------------------------------------------------- */
/* 3. Sharp High-Detail PBR 3D HK416 Tactical Carbine (65+ PBR Meshes!)       */
/* -------------------------------------------------------------------------- */

export interface TacticalWeaponRig {
  root: THREE.Group
  gunGroup: THREE.Group
  magGroup: THREE.Group
  muzzlePoint: THREE.Object3D
  ejectPoint: THREE.Object3D
  laserOriginPoint: THREE.Object3D
  setAspect: (aspect: number) => void
  setVisualAmmo: (ammo: number) => void
  updateWeapon: (params: {
    dt: number
    elapsed: number
    aimWorldTarget: THREE.Vector3
    recoilKick: number
    recoilPitch: number
    muzzleFlash: number
    heat: number
    reloading: boolean
    reloadProgress: number
  }) => void
}

export function build3DTacticalCarbine(camera: THREE.PerspectiveCamera, maxAnisotropy = 8): TacticalWeaponRig {
  const root = new THREE.Group()
  camera.add(root)

  // Clean, even 3-point weapon studio fill so EVERY rail notch, screw & engraving is crisp with ZERO bloom blowout!
  const weaponKeyLight = new THREE.PointLight(0xe0f2fe, 2.2, 3.2)
  weaponKeyLight.position.set(-0.22, 0.42, -0.25)
  camera.add(weaponKeyLight)

  const weaponFillLight = new THREE.PointLight(0x94a3b8, 1.35, 3.0)
  weaponFillLight.position.set(0.18, -0.02, -0.15)
  camera.add(weaponFillLight)

  const gunGroup = new THREE.Group()
  root.add(gunGroup)

  const pbr = createGunmetalPBR(maxAnisotropy)
  const gunmetal = new THREE.MeshStandardMaterial({
    map: pbr.map,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.008,
    roughnessMap: pbr.roughnessMap,
    metalness: 0.74,
    roughness: 0.44,
  })
  const darkPolymer = new THREE.MeshStandardMaterial({
    color: 0x202938,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.004,
    metalness: 0.28,
    roughness: 0.56,
  })
  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.004,
    metalness: 0.82,
    roughness: 0.34,
  })
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x333f52,
    metalness: 0.82,
    roughness: 0.32,
    emissive: new THREE.Color(2.4, 0.48, 0.06),
    emissiveIntensity: 0,
  })
  const accentAmber = new THREE.MeshStandardMaterial({ color: 0xc48b2f, metalness: 0.45, roughness: 0.48 })
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x242d3b, roughness: 0.78, metalness: 0.14 })
  const knuckleMat = new THREE.MeshStandardMaterial({ color: 0x4b586e, roughness: 0.42, metalness: 0.4 })

  // 1. Beveled Upper & Lower Receiver
  const upperRecv = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.098, 0.4), gunmetal)
  upperRecv.position.set(0, 0.03, -0.02)
  gunGroup.add(upperRecv)

  const lowerRecv = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.3), darkPolymer)
  lowerRecv.position.set(0, -0.046, 0.02)
  gunGroup.add(lowerRecv)

  for (const side of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.032, 0.36), brushedSteel)
    rib.position.set(side * 0.048, 0.03, -0.02)
    gunGroup.add(rib)
  }
  const boltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.036, 0.115), brushedSteel)
  boltMesh.position.set(0.043, 0.034, -0.01)
  gunGroup.add(boltMesh)

  const chargingHandle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.022, 0.032), accentAmber)
  chargingHandle.position.set(-0.068, 0.052, -0.14)
  gunGroup.add(chargingHandle)

  // 2. Full-Length Notched Picatinny Rail (18 crisp teeth!)
  const railSpine = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.015, 0.64), darkPolymer)
  railSpine.position.set(0, 0.086, -0.16)
  gunGroup.add(railSpine)
  for (let i = 0; i < 18; i += 1) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.009, 0.017), brushedSteel)
    tooth.position.set(0, 0.096, 0.12 - i * 0.034)
    gunGroup.add(tooth)
  }

  // 3. Detailed EOTech EXPS3 Holographic Sight + Flip-to-Side 3x Magnifier!
  const opticGrp = new THREE.Group()
  opticGrp.position.set(0, 0.118, -0.06)
  opticGrp.add(new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.034, 0.135), darkPolymer))
  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.013, 0.092), brushedSteel)
  hoodTop.position.set(0, 0.07, -0.012)
  opticGrp.add(hoodTop)
  for (const side of [-1, 1]) {
    const hoodWall = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.064, 0.092), gunmetal)
    hoodWall.position.set(side * 0.034, 0.04, -0.012)
    opticGrp.add(hoodWall)
  }
  const glassPane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.054, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xff2a55, transparent: true, opacity: 0.12, side: THREE.DoubleSide }),
  )
  glassPane.position.set(0, 0.04, -0.012)
  opticGrp.add(glassPane)
  const holoRing = new THREE.Mesh(
    new THREE.RingGeometry(0.009, 0.012, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.35, 0.5), side: THREE.DoubleSide }),
  )
  holoRing.position.set(0, 0.04, -0.011)
  opticGrp.add(holoRing)
  const holoDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.0028, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 0.6), side: THREE.DoubleSide }),
  )
  holoDot.position.set(0, 0.04, -0.01)
  opticGrp.add(holoDot)
  gunGroup.add(opticGrp)

  const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.11, 14), gunmetal)
  magTube.rotation.x = Math.PI / 2
  magTube.position.set(0.038, 0.145, 0.085)
  gunGroup.add(magTube)

  // 4. Ventilated Cooling Shroud + Fluted Barrel + Compensator
  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.38, 8), gunmetal)
  shroud.rotation.x = Math.PI / 2
  shroud.position.set(0, 0.026, -0.38)
  gunGroup.add(shroud)

  const ventMat = new THREE.MeshBasicMaterial({ color: 0x05080f })
  for (let i = 0; i < 6; i += 1) {
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.018, 0.034), ventMat)
      vent.position.set(side * 0.046, 0.032, -0.23 - i * 0.054)
      gunGroup.add(vent)
    }
  }

  const innerBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.6, 14), barrelMat)
  innerBarrel.rotation.x = Math.PI / 2
  innerBarrel.position.set(0, 0.03, -0.49)
  gunGroup.add(innerBarrel)

  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.4, 8), brushedSteel)
  gasTube.rotation.x = Math.PI / 2
  gasTube.position.set(0, 0.064, -0.4)
  gunGroup.add(gasTube)

  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.11, 10), barrelMat)
  muzzleBrake.rotation.x = Math.PI / 2
  muzzleBrake.position.set(0, 0.03, -0.8)
  gunGroup.add(muzzleBrake)

  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.046, 0.026), brushedSteel)
  frontSight.position.set(0, 0.095, -0.55)
  gunGroup.add(frontSight)

  const laserBox = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.036, 0.1), darkPolymer)
  laserBox.position.set(-0.056, 0.028, -0.47)
  gunGroup.add(laserBox)
  const laserEmitterLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.01, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.25, 0.45) }),
  )
  laserEmitterLens.position.set(-0.056, 0.028, -0.522)
  laserEmitterLens.rotation.y = Math.PI
  gunGroup.add(laserEmitterLens)

  const laserOriginPoint = new THREE.Object3D()
  laserOriginPoint.position.set(-0.056, 0.028, -0.525)
  gunGroup.add(laserOriginPoint)

  // 5. Angled Foregrip, Pistol Grip & Stock
  const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.08, 0.048), darkPolymer)
  foregrip.position.set(0, -0.055, -0.35)
  foregrip.rotation.x = -0.35
  gunGroup.add(foregrip)

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.068), darkPolymer)
  grip.position.set(0, -0.12, 0.11)
  grip.rotation.x = 0.28
  gunGroup.add(grip)

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.118, 0.28), darkPolymer)
  stock.position.set(0, -0.01, 0.29)
  gunGroup.add(stock)

  const cheekRiser = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.04, 0.17), accentAmber)
  cheekRiser.position.set(0, 0.052, 0.26)
  gunGroup.add(cheekRiser)

  // 6. Detachable Curved 3D PMAG Magazine with Gleaming Brass 5.56 Rounds
  const magGroup = new THREE.Group()
  magGroup.position.set(0, -0.095, -0.065)
  const magUpper = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.135, 0.088), darkPolymer)
  magUpper.position.y = -0.04
  magGroup.add(magUpper)
  const magLower = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.125, 0.088), darkPolymer)
  magLower.position.set(0, -0.145, -0.02)
  magLower.rotation.x = -0.22
  magGroup.add(magLower)
  const magFloor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 0.1), accentAmber)
  magFloor.position.set(0, -0.205, -0.035)
  magFloor.rotation.x = -0.22
  magGroup.add(magFloor)

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xe8b54f, metalness: 0.85, roughness: 0.25 })
  const bulletMeshes: THREE.Mesh[] = []
  for (let b = 0; b < 6; b += 1) {
    const bullet = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.06, 8), brassMat)
    bullet.rotation.x = Math.PI / 2
    bullet.position.set(-0.028, -0.03 - b * 0.022, -0.005)
    magGroup.add(bullet)
    bulletMeshes.push(bullet)
  }
  gunGroup.add(magGroup)

  // 7. Articulated 3D Gloved Left Hand & Forearm
  const leftHandGroup = new THREE.Group()
  leftHandGroup.position.set(-0.048, -0.042, -0.35)
  const forearmSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.28, 8, 12), gloveMat)
  forearmSleeve.position.set(-0.11, -0.11, 0.19)
  forearmSleeve.rotation.set(1.18, 0.36, -0.24)
  leftHandGroup.add(forearmSleeve)
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.058, 0.108), gloveMat)
  palm.position.set(0.015, -0.01, 0)
  leftHandGroup.add(palm)
  const knuckleArmor = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.05, 0.098), knuckleMat)
  knuckleArmor.position.set(-0.032, 0.014, 0)
  leftHandGroup.add(knuckleArmor)
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.04, 6, 8), gloveMat)
  thumb.rotation.z = Math.PI / 2 - 0.35
  thumb.position.set(0.01, 0.045, 0.02)
  leftHandGroup.add(thumb)
  gunGroup.add(leftHandGroup)

  // 8. Muzzle Point, Ejection Port & HDR-Blooming Star Muzzle Flash + Dynamic Scene Flash Light
  const muzzlePoint = new THREE.Object3D()
  muzzlePoint.position.set(0, 0.03, -0.87)
  gunGroup.add(muzzlePoint)

  const ejectPoint = new THREE.Object3D()
  ejectPoint.position.set(0.06, 0.038, -0.01)
  gunGroup.add(ejectPoint)

  const muzzleFlashGroup = new THREE.Group()
  muzzleFlashGroup.position.set(0, 0.03, -0.9)
  const flashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.2, 0.65), transparent: true, opacity: 0.96 })
  const flashCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.8, 3.0) })
  const spike1 = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 5), flashMat)
  spike1.rotation.x = -Math.PI / 2
  spike1.position.z = -0.11
  muzzleFlashGroup.add(spike1)
  for (let a = 0; a < 4; a += 1) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.2, 4), flashMat)
    fin.rotation.z = (a * Math.PI) / 2 + Math.PI / 4
    fin.position.set(Math.cos((a * Math.PI) / 2 + Math.PI / 4) * 0.055, Math.sin((a * Math.PI) / 2 + Math.PI / 4) * 0.055, 0)
    muzzleFlashGroup.add(fin)
  }
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), flashCoreMat)
  muzzleFlashGroup.add(core)
  muzzleFlashGroup.visible = false
  gunGroup.add(muzzleFlashGroup)

  const muzzleLight = new THREE.PointLight(0xffb74d, 0, 18)
  muzzleLight.position.set(0, 0.05, -0.98)
  gunGroup.add(muzzleLight)

  const setAspect = (aspect: number) => {
    const xPos = aspect < 1.0 ? 0.14 : aspect < 1.35 ? 0.21 : 0.26
    const yPos = aspect < 1.0 ? -0.23 : -0.22
    const zPos = aspect < 1.0 ? -0.52 : -0.46
    root.position.set(xPos, yPos, zPos)
  }
  setAspect(camera.aspect || 1.6)

  const setVisualAmmo = (ammo: number) => {
    const visibleRounds = Math.ceil((ammo / 12) * bulletMeshes.length)
    bulletMeshes.forEach((b, idx) => { b.visible = idx < visibleRounds })
  }

  const tmpLocalTarget = new THREE.Vector3()

  const updateWeapon: TacticalWeaponRig['updateWeapon'] = ({
    dt,
    elapsed,
    aimWorldTarget,
    recoilKick,
    recoilPitch,
    muzzleFlash,
    heat,
    reloading,
    reloadProgress,
  }) => {
    void dt
    const swayX = Math.sin(elapsed * 2.1) * 0.004
    const swayY = Math.cos(elapsed * 4.2) * 0.0028

    let reloadDipY = 0
    let reloadRollZ = 0
    let reloadPitchX = 0
    let reloadShiftX = 0
    let magOffsetY = 0
    let magOffsetZ = 0
    let magVisible = true
    let boltOffsetZ = 0

    let lhX = -0.048
    let lhY = -0.042
    let lhZ = -0.35

    if (reloading) {
      const p = reloadProgress
      if (p < 0.28) {
        const k = p / 0.28
        reloadShiftX = -k * 0.06
        reloadDipY = -k * 0.05
        reloadRollZ = k * 0.46
        reloadPitchX = k * 0.14
        lhX = -0.048 + k * 0.03
        lhY = -0.042 - k * 0.18
        lhZ = -0.35 + k * 0.27
        magOffsetY = -k * 0.24
        magOffsetZ = -k * 0.04
        magVisible = k < 0.92
      } else if (p < 0.68) {
        const k = (p - 0.28) / 0.4
        const ease = 1 - Math.pow(1 - k, 3)
        reloadShiftX = -0.06
        reloadDipY = -0.05 + ease * 0.015
        reloadRollZ = 0.46 - ease * 0.08
        reloadPitchX = 0.14 + (k > 0.85 ? (k - 0.85) * 0.4 : 0)
        magOffsetY = -(1 - ease) * 0.28
        magOffsetZ = -(1 - ease) * 0.04
        lhX = -0.018
        lhY = -0.22 + ease * 0.09
        lhZ = -0.08
      } else {
        const k = (p - 0.68) / 0.32
        const rack = Math.sin(k * Math.PI)
        reloadShiftX = -0.06 * (1 - k)
        reloadDipY = -0.035 * (1 - k)
        reloadRollZ = 0.38 * (1 - k)
        reloadPitchX = 0.14 * (1 - k)
        boltOffsetZ = rack * 0.11
        lhX = -0.075
        lhY = 0.02 + rack * 0.015
        lhZ = -0.14 + rack * 0.11
      }
    }

    const fireBoltKick = recoilKick > 0.01 ? Math.min(0.085, recoilKick * 0.8) : 0
    boltMesh.position.z = -0.01 + fireBoltKick + boltOffsetZ
    chargingHandle.position.z = -0.14 + boltOffsetZ

    magGroup.visible = magVisible
    magGroup.position.set(0, -0.095 + magOffsetY, -0.065 + magOffsetZ)
    leftHandGroup.position.set(lhX, lhY, lhZ)

    gunGroup.position.set(
      swayX + reloadShiftX,
      swayY + reloadDipY - recoilKick * 0.07,
      recoilKick * 0.42,
    )

    root.updateMatrixWorld(true)
    tmpLocalTarget.copy(aimWorldTarget)
    root.worldToLocal(tmpLocalTarget)
    const dx = tmpLocalTarget.x - gunGroup.position.x
    const dy = tmpLocalTarget.y - (gunGroup.position.y + 0.03)
    const dz = Math.min(-0.5, tmpLocalTarget.z - gunGroup.position.z)
    const targetYaw = Math.atan2(-dx, -dz)
    const targetPitch = Math.atan2(dy, Math.hypot(dx, dz))

    gunGroup.rotation.order = 'YXZ'
    gunGroup.rotation.set(
      targetPitch + recoilPitch + reloadPitchX,
      targetYaw,
      reloadRollZ + (recoilKick > 0.01 ? Math.sin(elapsed * 90) * recoilKick * 0.16 : 0),
    )

    barrelMat.emissiveIntensity = Math.pow(heat / 100, 1.7) * 1.4

    if (muzzleFlash > 0.15) {
      muzzleFlashGroup.visible = true
      muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2
      const sc = 0.85 + muzzleFlash * 0.7
      muzzleFlashGroup.scale.set(sc, sc, sc)
      muzzleLight.intensity = muzzleFlash * 24
    } else {
      muzzleFlashGroup.visible = false
      muzzleLight.intensity = 0
    }
  }

  return {
    root,
    gunGroup,
    magGroup,
    muzzlePoint,
    ejectPoint,
    laserOriginPoint,
    setAspect,
    setVisualAmmo,
    updateWeapon,
  }
}
