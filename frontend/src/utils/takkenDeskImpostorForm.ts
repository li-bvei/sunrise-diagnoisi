/**
 * 《最后一部电梯 / 最後のエレベーター》风・日常恐怖谷伪人形态系统
 *
 * 抛弃廉价科幻触手怪，还原日式日常空间（检问所 / 走廊 / 电梯门外）的心理恐怖谷：
 * 95% 保持正常人类西装外观，但在关键局部产生令人脊背发凉的非人异变：
 *   0: neck-snap     折颈伪人（首折れ）
 *   1: split-grin    裂口大笑（裂けた大口）
 *   2: vortex-face   漩涡脸（渦顔）
 *   3: hollow-stare  漆黑空洞目（虚ろな黒目）
 *   4: tall-lanky    超长异形身（長身異常）
 *   5: shadow-double 背后双影（背後擬態）
 */

export type ImpostorAnomalyType =
  | 'neck-snap'
  | 'split-grin'
  | 'vortex-face'
  | 'hollow-stare'
  | 'tall-lanky'
  | 'shadow-double'

export interface ImpostorAnomalyInfo {
  type: ImpostorAnomalyType
  shaderIndex: number
  code: string
  label: { zh: string; ja: string }
  tell: { zh: string; ja: string }
}

export const IMPOSTOR_ANOMALIES: ImpostorAnomalyInfo[] = [
  {
    type: 'neck-snap',
    shaderIndex: 0,
    code: 'TYPE-01 // NECK',
    label: { zh: '折颈伪人', ja: '首折れ擬態' },
    tell: { zh: '颈部呈违背人体工学的 70° 诡异侧折，却仍直视窗口', ja: '首が不自然な角度に折れ曲がったままこちらを見つめる' },
  },
  {
    type: 'split-grin',
    shaderIndex: 1,
    code: 'TYPE-02 // JAW',
    label: { zh: '裂口伪人', ja: '裂けた大口' },
    tell: { zh: '下半张脸僵硬咧裂至耳根，露出非人比例的惨白齿列', ja: '口元が耳元まで不気味に裂け、異様な笑みを浮かべる' },
  },
  {
    type: 'vortex-face',
    shaderIndex: 2,
    code: 'TYPE-03 // VORTEX',
    label: { zh: '漩涡脸伪人', ja: '渦顔・歪み' },
    tell: { zh: '五官向面中心呈螺旋状扭曲塌陷，轮廓不断诡异蠕动', ja: '顔のパーツが中心へ渦巻状にねじれ歪んでいる' },
  },
  {
    type: 'hollow-stare',
    shaderIndex: 3,
    code: 'TYPE-04 // VOID',
    label: { zh: '空洞凝视', ja: '虚ろな黒目' },
    tell: { zh: '双眼纵向拉长坍缩为漆黑空洞，脸色死灰且毫无眨眼', ja: '両目が縦に伸びた真っ黒な空洞となり、瞬きせず凝視する' },
  },
  {
    type: 'tall-lanky',
    shaderIndex: 4,
    code: 'TYPE-05 // TALL',
    label: { zh: '超长异形身', ja: '長身異常体' },
    tell: { zh: '脖颈与身躯纵向诡异拉长，头顶几乎抵住检问所门框', ja: '首と胴が不自然に引き伸ばされ、門枠に届きそうな異様な長身' },
  },
  {
    type: 'shadow-double',
    shaderIndex: 5,
    code: 'TYPE-06 // DOUBLE',
    label: { zh: '背后双影', ja: '背後擬態' },
    tell: { zh: '看似普通来访者，肩后阴影里却紧贴着第二张惨白侧脸', ja: '一見普通だが、肩の背後に蒼白な「二人目」の顔が潜んでいる' },
  },
]

const ANOMALY_BY_TYPE: Record<ImpostorAnomalyType, ImpostorAnomalyInfo> = Object.fromEntries(
  IMPOSTOR_ANOMALIES.map((a) => [a.type, a]),
) as Record<ImpostorAnomalyType, ImpostorAnomalyInfo>

export function getAnomalyInfo(type: ImpostorAnomalyType): ImpostorAnomalyInfo {
  return ANOMALY_BY_TYPE[type] ?? IMPOSTOR_ANOMALIES[0]!
}

function stableHash(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Deterministically picks one of the 6 《最后一部电梯》 uncanny archetypes for a case/visitor.
 */
export function pickImpostorAnomaly(key: string): ImpostorAnomalyInfo {
  const idx = stableHash(key || 'takken-impostor') % IMPOSTOR_ANOMALIES.length
  return IMPOSTOR_ANOMALIES[idx]!
}

/**
 * Real pixel-level Canvas 2D distortion generator for the Interrogation Booth Window:
 * Takes any clean cutout portrait canvas and creates its authentic 《最后一部电梯》
 * uncanny-valley variant (real pixel vortex swirl, snapped 65° neck break, unhinged
 * split jaw, hollow stretched black eyes, elongated towering body, or pale shoulder double).
 */
export function buildUncannyPortraitVariant(
  cleanCutout: HTMLCanvasElement,
  type: ImpostorAnomalyType,
): HTMLCanvasElement {
  const w = cleanCutout.width || 512
  const h = cleanCutout.height || 512
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d', { willReadFrequently: true })
  if (!ctx) return cleanCutout

  // Helper: corpse-pale cold fluorescent color wash (《最后一部电梯》 hallmark!)
  const applyColdPaleGrade = (canvas: HTMLCanvasElement, strength = 0.55) => {
    const c = canvas.getContext('2d', { willReadFrequently: true })
    if (!c) return
    try {
      const img = c.getImageData(0, 0, w, h)
      const d = img.data
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3]!
        if (a < 8) continue
        const r = d[i]!
        const g = d[i + 1]!
        const b = d[i + 2]!
        const luma = r * 0.299 + g * 0.587 + b * 0.114
        // Drain warm skin tone toward cold sickly fluorescent elevator-corridor grey-green
        const dr = luma * 0.88
        const dg = luma * 0.96
        const db = luma * 0.92
        d[i] = Math.min(255, Math.max(0, Math.round(r * (1 - strength) + dr * strength)))
        d[i + 1] = Math.min(255, Math.max(0, Math.round(g * (1 - strength) + dg * strength)))
        d[i + 2] = Math.min(255, Math.max(0, Math.round(b * (1 - strength) + db * strength)))
      }
      c.putImageData(img, 0, 0)
    } catch {
      // ignore
    }
  }

  if (type === 'neck-snap') {
    // Draw torso/shoulders normally below neck line (y >= 0.49h)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, h * 0.48, w, h * 0.52)
    ctx.clip()
    ctx.drawImage(cleanCutout, 0, 0)
    ctx.restore()

    // Subtle dark bruised neck-fold shadow at the break point
    ctx.fillStyle = 'rgba(10, 14, 22, 0.82)'
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.49, w * 0.095, h * 0.04, 0.25, 0, Math.PI * 2)
    ctx.fill()

    // Slice head & upper neck (y < 0.50h) and violently snap it 62 degrees sideways!
    ctx.save()
    const pivotX = w * 0.51
    const pivotY = h * 0.48
    ctx.translate(pivotX, pivotY)
    ctx.rotate(1.06) // ~61 degrees unnatural neck break
    ctx.translate(-pivotX, -pivotY)
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.27, w * 0.26, h * 0.25, 0, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(cleanCutout, 0, 0)
    // Cold widened unblinking stare on the snapped head
    ctx.fillStyle = 'rgba(5, 8, 12, 0.92)'
    ctx.beginPath(); ctx.ellipse(w * 0.44, h * 0.295, w * 0.025, h * 0.022, 0, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.ellipse(w * 0.565, h * 0.295, w * 0.025, h * 0.022, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#f8fafc'
    ctx.beginPath(); ctx.arc(w * 0.442, h * 0.294, w * 0.0055, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(w * 0.567, h * 0.294, w * 0.0055, 0, Math.PI * 2); ctx.fill()
    ctx.restore()

    applyColdPaleGrade(out, 0.52)
    return out
  }

  if (type === 'vortex-face') {
    // Draw full portrait first, then apply real pixel-level polar spiral vortex distortion to the face!
    ctx.drawImage(cleanCutout, 0, 0)
    try {
      const srcImg = ctx.getImageData(0, 0, w, h)
      const dstImg = ctx.createImageData(w, h)
      const s = srcImg.data
      const d = dstImg.data
      const cx = w * 0.5
      const cy = h * 0.31
      const radius = w * 0.21
      const twistStrength = 4.6 // Junji Ito / 渦顔 intense spiral

      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4
          const dx = x - cx
          const dy = (y - cy) * 1.1
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < radius) {
            const norm = 1 - dist / radius
            const angle = norm * norm * twistStrength
            const cosA = Math.cos(angle)
            const sinA = Math.sin(angle)
            const sx = Math.min(w - 1, Math.max(0, Math.round(cx + (dx * cosA - dy * sinA))))
            const sy = Math.min(h - 1, Math.max(0, Math.round(cy + (dx * sinA + dy * cosA) / 1.1)))
            const sIdx = (sy * w + sx) * 4
            // Slightly darken the inner eye of the spiral for eerie depth
            const shade = 1 - norm * norm * 0.42
            d[idx] = Math.round(s[sIdx]! * shade)
            d[idx + 1] = Math.round(s[sIdx + 1]! * shade)
            d[idx + 2] = Math.round(s[sIdx + 2]! * shade)
            d[idx + 3] = s[sIdx + 3]!
          } else {
            d[idx] = s[idx]!
            d[idx + 1] = s[idx + 1]!
            d[idx + 2] = s[idx + 2]!
            d[idx + 3] = s[idx + 3]!
          }
        }
      }
      ctx.putImageData(dstImg, 0, 0)
    } catch {
      // ignore
    }
    applyColdPaleGrade(out, 0.56)
    return out
  }

  if (type === 'split-grin') {
    ctx.drawImage(cleanCutout, 0, 0)
    applyColdPaleGrade(out, 0.58)

    // Unnatural ear-to-ear pitch-black split mouth & eerie crooked pale teeth
    const mx = w * 0.5
    const my = h * 0.378
    ctx.save()
    // Dark skin crease shadows stretching toward ears
    const crease = ctx.createRadialGradient(mx, my, w * 0.03, mx, my, w * 0.145)
    crease.addColorStop(0, 'rgba(6, 8, 12, 0.94)')
    crease.addColorStop(0.65, 'rgba(18, 14, 20, 0.55)')
    crease.addColorStop(1, 'rgba(18, 14, 20, 0)')
    ctx.fillStyle = crease
    ctx.beginPath()
    ctx.ellipse(mx, my, w * 0.14, h * 0.068, 0, 0, Math.PI * 2)
    ctx.fill()

    // Gaping upturned crescent grin
    ctx.fillStyle = '#050608'
    ctx.beginPath()
    ctx.moveTo(mx - w * 0.115, my - h * 0.018)
    ctx.quadraticCurveTo(mx, my + h * 0.014, mx + w * 0.115, my - h * 0.018)
    ctx.quadraticCurveTo(mx, my + h * 0.088, mx - w * 0.115, my - h * 0.018)
    ctx.closePath()
    ctx.fill()

    // Cold uneven pale teeth glinting inside the dark jaw
    ctx.fillStyle = '#d8e0dc'
    const teethCount = 11
    for (let i = 0; i < teethCount; i += 1) {
      const u = (i + 0.5) / teethCount
      const tx = mx - w * 0.092 + u * w * 0.184
      const curve = Math.sin(u * Math.PI)
      const th = (0.012 + curve * 0.015) * h
      ctx.fillRect(tx - w * 0.006, my - h * 0.004 + curve * h * 0.006, w * 0.011, th)
      if (i > 1 && i < teethCount - 2) {
        ctx.fillRect(tx - w * 0.0055, my + h * 0.036 + curve * h * 0.01 - th * 0.65, w * 0.01, th * 0.72)
      }
    }

    // Hollow strained cheeks & wide staring eyes
    ctx.fillStyle = 'rgba(6, 8, 12, 0.85)'
    ctx.beginPath(); ctx.ellipse(w * 0.435, h * 0.292, w * 0.022, h * 0.019, 0, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.ellipse(w * 0.565, h * 0.292, w * 0.022, h * 0.019, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#f1f5f9'
    ctx.beginPath(); ctx.arc(w * 0.436, h * 0.291, w * 0.0048, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(w * 0.566, h * 0.291, w * 0.0048, 0, Math.PI * 2); ctx.fill()
    ctx.restore()
    return out
  }

  if (type === 'hollow-stare') {
    ctx.drawImage(cleanCutout, 0, 0)
    applyColdPaleGrade(out, 0.78)

    // Vertically elongated pitch-black eye hollows + sunken dark sockets + blank erased expression
    ctx.save()
    for (const ex of [w * 0.436, w * 0.564]) {
      const ey = h * 0.295
      const g = ctx.createRadialGradient(ex, ey, w * 0.01, ex, ey, w * 0.048)
      g.addColorStop(0, 'rgba(3, 5, 8, 0.98)')
      g.addColorStop(0.55, 'rgba(8, 12, 18, 0.86)')
      g.addColorStop(1, 'rgba(8, 12, 18, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(ex, ey + h * 0.01, w * 0.044, h * 0.056, 0, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#020305'
      ctx.beginPath()
      ctx.ellipse(ex, ey + h * 0.004, w * 0.025, h * 0.038, 0, 0, Math.PI * 2)
      ctx.fill()

      // Eerie tiny pinpoint white reflection deep inside the black void
      ctx.fillStyle = 'rgba(226, 232, 240, 0.75)'
      ctx.beginPath()
      ctx.arc(ex - w * 0.005, ey - h * 0.008, w * 0.0032, 0, Math.PI * 2)
      ctx.fill()
    }
    // Slight hollow vertical droop on mouth
    ctx.fillStyle = 'rgba(5, 7, 10, 0.88)'
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.392, w * 0.022, h * 0.036, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return out
  }

  if (type === 'tall-lanky') {
    // Keep head Y anchored cleanly (3D vertex shader & booth scale handle vertical towering elongation cleanly with zero double-exposure!)
    ctx.save()
    ctx.translate(w * 0.5, h * 0.5)
    ctx.scale(0.86, 1.06)
    ctx.translate(-w * 0.5, -h * 0.5)
    ctx.drawImage(cleanCutout, 0, 0)
    ctx.restore()
    applyColdPaleGrade(out, 0.64)
    // Eerie sunken shadowed eye hollows & eerie blank gaze
    ctx.fillStyle = 'rgba(4, 6, 10, 0.92)'
    ctx.beginPath(); ctx.ellipse(w * 0.444, h * 0.285, w * 0.022, h * 0.028, 0, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.ellipse(w * 0.556, h * 0.285, w * 0.022, h * 0.028, 0, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#e2e8f0'
    ctx.beginPath(); ctx.arc(w * 0.444, h * 0.283, w * 0.004, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(w * 0.556, h * 0.283, w * 0.004, 0, Math.PI * 2); ctx.fill()
    return out
  }

  // 'shadow-double' (背後擬態): normal person in front + a terrifying pale hollow-eyed second face & long pale hand peeking over their shoulder!
  ctx.save()
  // Ghostly pale doppelganger leaning out from behind right shoulder
  ctx.save()
  ctx.translate(w * 0.24, h * 0.03)
  ctx.rotate(0.18)
  ctx.globalAlpha = 0.88
  ctx.filter = 'grayscale(100%) contrast(155%) brightness(78%)'
  ctx.drawImage(cleanCutout, 0, 0, w, h, w * 0.04, 0, w * 0.92, h * 0.95)
  ctx.filter = 'none'
  // Hollow black eyes & eerie grin on the peeking second face
  ctx.fillStyle = '#020407'
  ctx.beginPath(); ctx.ellipse(w * 0.43, h * 0.29, w * 0.024, h * 0.028, 0, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.ellipse(w * 0.55, h * 0.29, w * 0.024, h * 0.028, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath(); ctx.arc(w * 0.43, h * 0.288, w * 0.004, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(w * 0.55, h * 0.288, w * 0.004, 0, Math.PI * 2); ctx.fill()
  ctx.restore()

  // Foreground person drawn cleanly in front
  ctx.drawImage(cleanCutout, 0, 0)

  // Long pale fingers gripping the foreground person's shoulder from behind!
  ctx.fillStyle = '#cbd5d1'
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2.5
  for (let f = 0; f < 4; f += 1) {
    const fx = w * (0.655 + f * 0.024)
    const fy = h * (0.555 + (f === 1 || f === 2 ? -0.012 : 0.004))
    ctx.beginPath()
    ctx.ellipse(fx, fy, w * 0.011, h * 0.042, -0.22 + f * 0.06, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
  applyColdPaleGrade(out, 0.34)
  return out
}
