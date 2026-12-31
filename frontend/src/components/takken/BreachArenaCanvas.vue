<script setup lang="ts">
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useTakkenDisplay } from '@/utils/takkenI18n'
import { playDeskSound } from '@/utils/takkenDeskAudio'
import {
  getAnomalyInfo,
  pickImpostorAnomaly,
  type ImpostorAnomalyType,
} from '@/utils/takkenDeskImpostorForm'
import {
  build3DTacticalCarbine,
  buildGLSLImpostorRig,
  buildTokyoCheckpointEnv,
  type HitZone,
} from '@/utils/breach3dScene'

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
}

/**
 * Custom Post-Processing Film / Analog-Horror Pass (35mm grain + vignette + dynamic RGB chromatic aberration)
 */
const HorrorFilmShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uChroma: { value: 0.0014 },
    uDanger: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChroma;
    uniform float uDanger;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec2 dir = vUv - vec2(0.5);
      float dist = length(dir);
      vec2 off = dir * (uChroma * (0.6 + dist * 2.2));
      float r = texture2D(tDiffuse, vUv + off).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - off).b;
      vec3 col = vec3(r, g, b);

      // Subtle 35mm cinema film grain
      float grain = (hash(vUv * 512.0 + vec2(uTime * 19.0, uTime * 31.0)) - 0.5) * 0.032;
      col += grain;

      // Atmospheric dark horror vignette + subtle crimson danger pulse near timeout
      float vig = smoothstep(0.92, 0.34, dist);
      col *= mix(0.54, 1.0, vig);
      col += vec3(0.45, 0.02, 0.06) * (1.0 - vig) * uDanger;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
}

const props = defineProps<{
  avatarStyle: string
  suspectNameZh: string
  suspectNameJa: string
  lawRefZh: string
  lawRefJa: string
  anomalyType?: ImpostorAnomalyType
  rapidTurret?: boolean
  muted?: boolean
}>()

const activeAnomalyInfo = computed(() =>
  props.anomalyType
    ? getAnomalyInfo(props.anomalyType)
    : pickImpostorAnomaly(`${props.suspectNameJa}:${props.avatarStyle}`),
)

const emit = defineEmits<{
  (e: 'resolved', payload: { success: boolean; hits: number }): void
}>()

const { t, both } = useTakkenDisplay()
const webglHostRef = ref<HTMLDivElement | null>(null)
const hudCanvasRef = ref<HTMLCanvasElement | null>(null)

const MAX_HP = 180
const MAG_SIZE = 12
const RELOAD_SEC = 1.32

const hpPct = ref(100)
const ammoLeft = ref(MAG_SIZE)
const isReloading = ref(false)
const timeLeftSec = ref(18.0)
const phase = ref<'combat' | 'victory' | 'breached'>('combat')
const hitCount = ref(0)
const headshotCount = ref(0)

interface Shell3D {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  rotVel: THREE.Vector3
  life: number
}
interface Spark3D {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  life: number
  isEmber?: boolean
}
interface Smoke3D {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  vel: THREE.Vector3
  life: number
}
interface Tracer3D {
  line: THREE.Line
  mat: THREE.LineBasicMaterial
  life: number
}
interface DroppedMag3D {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  rotVel: THREE.Vector3
  life: number
}
interface Popup2D {
  x: number
  y: number
  text: string
  color: string
  life: number
}

let renderer: THREE.WebGLRenderer | null = null
let composer: EffectComposer | null = null
let bloomPass: UnrealBloomPass | null = null
let filmPass: ShaderPass | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let rafId = 0
let lastTs = 0
let W = 1280
let H = 720
let dpr = 1

let envRefs: ReturnType<typeof buildTokyoCheckpointEnv> | null = null
let impostorRig: ReturnType<typeof buildGLSLImpostorRig> | null = null
let weaponRig: ReturnType<typeof build3DTacticalCarbine> | null = null

// World-Space HDR-Blooming Infrared Laser Sight (100% locked to exact crosshair raycast target!)
let laserLine: THREE.Line | null = null
let laserPositions: Float32Array | null = null
let laserDot: THREE.Mesh | null = null
let laserDotHalo: THREE.Mesh | null = null
const laserStartVec = new THREE.Vector3()
const aimWorldTarget = new THREE.Vector3(0, 1.4, -4.7)

const raycaster = new THREE.Raycaster()
const shells3D: Shell3D[] = []
const sparks3D: Spark3D[] = []
const smokes3D: Smoke3D[] = []
const tracers3D: Tracer3D[] = []
const droppedMags3D: DroppedMag3D[] = []
const popups2D: Popup2D[] = []

// Shared reusable geometries/materials
const shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.036, 7)
const shellMat = new THREE.MeshStandardMaterial({ color: 0xf5c05a, metalness: 0.94, roughness: 0.18 })
const sparkGeo = new THREE.BoxGeometry(0.044, 0.044, 0.044)
const sparkCritMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.5, 0.6) })
const sparkBodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.35, 0.52) })
const sparkMissMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
const smokeGeo = new THREE.SphereGeometry(0.055, 7, 6)
const dropMagGeo = new THREE.BoxGeometry(0.052, 0.22, 0.088)
const dropMagMat = new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.62, metalness: 0.28 })

// Combat & Authentic FPS State
let hp = MAX_HP
let timeLeft = 18.0
let ammo = MAG_SIZE
let reloading = false
let reloadProgress = 0
let reloadStagePlayed = 0
let magDroppedThisReload = false
let dryFireCooldown = 0

let turretHeat = 0
let overheated = false
let recoilKick = 0
let recoilPitch = 0
let crosshairBloom = 0
let hitmarkerAlpha = 0
let hitmarkerCrit = false
let muzzleFlash = 0
let cameraKickX = 0
let cameraKickY = 0
let cameraShake = 0
let chromaSpike = 0
let killSlowMo = 0 // brief 0.28x slow-motion kill-cam on finishing blow!

let aimX = 640
let aimY = 340
let aimNdcX = 0
let aimNdcY = 0
let smoothNdcX = 0
let smoothNdcY = 0
let hoveredZone: HitZone | null = null

let firing = false
let fireTimer = 0
let elapsed = 0
let resolved = false
let finishTimer: ReturnType<typeof setTimeout> | null = null

function syncSize() {
  W = window.innerWidth || 1280
  H = window.innerHeight || 720
  dpr = Math.min(window.devicePixelRatio || 1, 1.5)

  if (renderer && camera) {
    renderer.setPixelRatio(dpr)
    renderer.setSize(W, H)
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    weaponRig?.setAspect(camera.aspect)
    composer?.setSize(W, H)
    bloomPass?.setSize(W, H)
  }
  const hud = hudCanvasRef.value
  if (hud) {
    hud.width = Math.round(W * dpr)
    hud.height = Math.round(H * dpr)
  }
}

function projectToScreen(pos3: THREE.Vector3): { x: number; y: number } {
  if (!camera) return { x: W * 0.5, y: H * 0.5 }
  const v = pos3.clone().project(camera)
  return {
    x: (v.x * 0.5 + 0.5) * W,
    y: (-v.y * 0.5 + 0.5) * H,
  }
}

function spawnDropped3DMag() {
  if (!scene || !weaponRig) return
  const worldPos = new THREE.Vector3()
  weaponRig.magGroup.getWorldPosition(worldPos)
  const mesh = new THREE.Mesh(dropMagGeo, dropMagMat)
  mesh.position.copy(worldPos)
  scene.add(mesh)
  droppedMags3D.push({
    mesh,
    vel: new THREE.Vector3(-0.35 + Math.random() * 0.2, -1.2, -0.3),
    rotVel: new THREE.Vector3(6, 4, 8),
    life: 1.6,
  })
}

function startReload() {
  if (resolved || reloading || ammo >= MAG_SIZE) return
  reloading = true
  isReloading.value = true
  reloadProgress = 0
  reloadStagePlayed = 1
  magDroppedThisReload = false
  firing = false
  playDeskSound('mag-out', props.muted)
}

function spawn3DSparks(point: THREE.Vector3, count: number, mat: THREE.Material, isEmber = false) {
  if (!scene) return
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(sparkGeo, mat)
    mesh.position.copy(point)
    scene.add(mesh)
    sparks3D.push({
      mesh,
      vel: isEmber
        ? new THREE.Vector3((Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 2.6, (Math.random() - 0.5) * 2.2)
        : new THREE.Vector3((Math.random() - 0.5) * 5.2, 1.2 + Math.random() * 3.8, (Math.random() - 0.5) * 4.2 + 1.2),
      life: isEmber ? 1.1 + Math.random() * 0.6 : 0.42 + Math.random() * 0.34,
      isEmber,
    })
  }
}

function finishCombat(success: boolean) {
  if (resolved) return
  resolved = true
  firing = false
  reloading = false
  isReloading.value = false
  phase.value = success ? 'victory' : 'breached'
  if (success) {
    killSlowMo = 0.42
    chromaSpike = 1.0
    impostorRig?.triggerDefeat()
    playDeskSound('catch', props.muted)
  } else {
    playDeskSound('slam-shutter', props.muted)
  }
  finishTimer = setTimeout(() => {
    emit('resolved', { success, hits: hitCount.value })
  }, 1650)
}

function fireShot() {
  if (resolved || reloading || overheated || fireTimer > 0 || !scene || !camera || !weaponRig || !impostorRig) return

  if (ammo <= 0) {
    if (dryFireCooldown <= 0) {
      dryFireCooldown = 0.25
      playDeskSound('dry-fire', props.muted)
      startReload()
    }
    return
  }

  ammo -= 1
  ammoLeft.value = ammo
  weaponRig.setVisualAmmo(ammo)
  fireTimer = props.rapidTurret ? 0.095 : 0.125

  recoilKick = 0.13
  recoilPitch = 0.085
  cameraKickY = 0.02
  cameraKickX = (Math.random() - 0.5) * 0.01
  crosshairBloom = Math.min(24, crosshairBloom + 9)
  muzzleFlash = 1
  chromaSpike = Math.min(1, chromaSpike + 0.35)

  turretHeat = Math.min(100, turretHeat + (props.rapidTurret ? 7.5 : 10.5))
  if (turretHeat >= 100) {
    overheated = true
    playDeskSound('overheat', props.muted)
  }

  playDeskSound('turret-shot', props.muted)

  // Eject spinning 3D brass shell casing
  const ejectWorld = new THREE.Vector3()
  weaponRig.ejectPoint.getWorldPosition(ejectWorld)
  const shell = new THREE.Mesh(shellGeo, shellMat)
  shell.position.copy(ejectWorld)
  shell.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
  scene.add(shell)
  shells3D.push({
    mesh: shell,
    vel: new THREE.Vector3(1.1 + Math.random() * 0.55, 0.85 + Math.random() * 0.45, 0.25 + Math.random() * 0.25),
    rotVel: new THREE.Vector3(14 + Math.random() * 10, 18 + Math.random() * 10, 12),
    life: 1.1,
  })

  // Barrel smoke wisp in 3D!
  const muzzleWorld = new THREE.Vector3()
  weaponRig.muzzlePoint.getWorldPosition(muzzleWorld)
  const smMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.24, depthWrite: false })
  const smMesh = new THREE.Mesh(smokeGeo, smMat)
  smMesh.position.copy(muzzleWorld)
  scene.add(smMesh)
  smokes3D.push({
    mesh: smMesh,
    mat: smMat,
    vel: new THREE.Vector3((Math.random() - 0.5) * 0.28, 0.38 + Math.random() * 0.25, -0.35),
    life: 0.75,
  })

  // Real 3D Raycast directly along crosshair + subtle ballistic spread
  const spreadNdc = 0.003 + crosshairBloom * 0.00045
  const shotNdc = new THREE.Vector2(
    aimNdcX + (Math.random() - 0.5) * spreadNdc,
    aimNdcY + (Math.random() - 0.5) * spreadNdc,
  )
  raycaster.setFromCamera(shotNdc, camera)
  const hits = raycaster.intersectObjects(impostorRig.hitMeshes, false)
  const validHit = hits.length > 0 && hits[0]!.uv ? impostorRig.classifyHitUV(hits[0]!.uv) : null

  if (validHit && hits[0] && hits[0].uv) {
    const hit = hits[0]
    const zone = validHit
    const isHeadshot = zone === 'head'
    const base = props.rapidTurret ? 18 : 14
    const mult = isHeadshot ? 1.65 : zone === 'torso' ? 1.0 : 0.85
    const dmg = Math.round(base * mult)

    hp = Math.max(0, hp - dmg)
    hpPct.value = Math.round((hp / MAX_HP) * 100)
    impostorRig.setHpRatio(hp / MAX_HP)
    hitCount.value += 1
    if (isHeadshot) headshotCount.value += 1

    impostorRig.triggerHitReaction(zone, hit.uv!)

    hitmarkerAlpha = 1
    hitmarkerCrit = isHeadshot
    cameraShake = Math.max(cameraShake, isHeadshot ? 0.032 : 0.015)
    chromaSpike = Math.min(1, chromaSpike + (isHeadshot ? 0.65 : 0.3))
    playDeskSound(isHeadshot ? 'hit-crit' : 'hit-tick', props.muted)

    const tGeo = new THREE.BufferGeometry().setFromPoints([muzzleWorld, hit.point])
    const tMat = new THREE.LineBasicMaterial({
      color: isHeadshot ? new THREE.Color(3.2, 2.5, 0.5) : new THREE.Color(3.0, 0.4, 0.6),
      transparent: true,
      opacity: 0.95,
    })
    const line = new THREE.Line(tGeo, tMat)
    scene.add(line)
    tracers3D.push({ line, mat: tMat, life: 1 })

    spawn3DSparks(hit.point, isHeadshot ? 18 : 10, isHeadshot ? sparkCritMat : sparkBodyMat)

    const scr = projectToScreen(hit.point)
    popups2D.push({
      x: scr.x,
      y: scr.y - 16,
      text: isHeadshot ? `HEADSHOT -${dmg}` : `-${dmg}`,
      color: isHeadshot ? '#fde047' : '#fda4af',
      life: 1,
    })

    if (hp <= 0) {
      spawn3DSparks(hit.point, 38, sparkCritMat, true)
      spawn3DSparks(hit.point, 26, sparkBodyMat, true)
      finishCombat(true)
      return
    }
  } else {
    const farPoint = raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(18))
    const tGeo = new THREE.BufferGeometry().setFromPoints([muzzleWorld, farPoint])
    const tMat = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.65 })
    const line = new THREE.Line(tGeo, tMat)
    scene.add(line)
    tracers3D.push({ line, mat: tMat, life: 1 })
    spawn3DSparks(
      raycaster.ray.origin.clone().add(raycaster.ray.direction.clone().multiplyScalar(10)),
      4,
      sparkMissMat,
    )
  }

  if (ammo === 0 && !resolved) {
    setTimeout(() => {
      if (!resolved && !reloading && ammo === 0) startReload()
    }, 180)
  }
}

function onPointerMove(e: PointerEvent) {
  aimX = e.clientX
  aimY = e.clientY
  aimNdcX = (e.clientX / Math.max(1, W)) * 2 - 1
  aimNdcY = -(e.clientY / Math.max(1, H)) * 2 + 1
}

function onPointerDown(e: PointerEvent) {
  if ((e.target as HTMLElement)?.closest('.breach-ui-btn')) return
  onPointerMove(e)
  firing = true
  fireShot()
}

function onPointerUp() {
  firing = false
}

function onKeyDown(e: KeyboardEvent) {
  if (e.code === 'Space') {
    e.preventDefault()
    firing = true
    fireShot()
  } else if (e.code === 'KeyR') {
    e.preventDefault()
    startReload()
  }
}

function onKeyUp(e: KeyboardEvent) {
  if (e.code === 'Space') firing = false
}

function drawHudOverlay(dt: number) {
  const hud = hudCanvasRef.value
  if (!hud) return
  const ctx = hud.getContext('2d')
  if (!ctx) return

  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)

  // Floating 3D-projected Damage Popups
  for (let i = popups2D.length - 1; i >= 0; i -= 1) {
    const pp = popups2D[i]!
    pp.y -= 52 * dt
    pp.life -= dt * 1.85
    if (pp.life <= 0) {
      popups2D.splice(i, 1)
      continue
    }
    ctx.save()
    ctx.globalAlpha = Math.max(0, pp.life)
    ctx.fillStyle = pp.color
    ctx.font = '900 17px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.fillText(pp.text, pp.x, pp.y)
    ctx.restore()
  }

  // Dynamic FPS Crosshair + Hitmarker ✕ + Reload Ring + GLONOSS 10-Segment Heat Gauge!
  if (!resolved) {
    const chColor = overheated
      ? '#f43f5e'
      : hoveredZone === 'head'
        ? '#fde047'
        : hoveredZone
          ? '#ff4d6d'
          : '#f8fafc'

    ctx.save()
    if (reloading) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(aimX, aimY, 21, 0, Math.PI * 2)
      ctx.stroke()

      ctx.strokeStyle = '#e5a94c'
      ctx.lineWidth = 3.2
      ctx.beginPath()
      ctx.arc(aimX, aimY, 21, -Math.PI / 2, -Math.PI / 2 + reloadProgress * Math.PI * 2)
      ctx.stroke()

      ctx.fillStyle = '#fde68a'
      ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(t('更换弹夹...', 'リロード中...'), aimX, aimY + 38)
    } else {
      const g = 8 + crosshairBloom * 0.75
      const l = 12
      ctx.strokeStyle = chColor
      ctx.lineWidth = 2.1
      ctx.beginPath()
      ctx.moveTo(aimX, aimY - g - l); ctx.lineTo(aimX, aimY - g)
      ctx.moveTo(aimX, aimY + g); ctx.lineTo(aimX, aimY + g + l)
      ctx.moveTo(aimX - g - l, aimY); ctx.lineTo(aimX - g, aimY)
      ctx.moveTo(aimX + g, aimY); ctx.lineTo(aimX + g + l, aimY)
      ctx.stroke()

      // Infrared precision laser center dot locked directly on the 3D beam!
      ctx.fillStyle = '#ff2244'
      ctx.beginPath()
      ctx.arc(aimX, aimY, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }

    if (hitmarkerAlpha > 0.04) {
      ctx.strokeStyle = hitmarkerCrit
        ? `rgba(253, 224, 71, ${hitmarkerAlpha})`
        : `rgba(255, 255, 255, ${hitmarkerAlpha})`
      ctx.lineWidth = hitmarkerCrit ? 2.8 : 2.1
      const hmIn = 5
      const hmOut = hitmarkerCrit ? 15 : 12
      ctx.beginPath()
      ctx.moveTo(aimX - hmOut, aimY - hmOut); ctx.lineTo(aimX - hmIn, aimY - hmIn)
      ctx.moveTo(aimX + hmOut, aimY - hmOut); ctx.lineTo(aimX + hmIn, aimY - hmIn)
      ctx.moveTo(aimX - hmOut, aimY + hmOut); ctx.lineTo(aimX - hmIn, aimY + hmIn)
      ctx.moveTo(aimX + hmOut, aimY + hmOut); ctx.lineTo(aimX + hmIn, aimY + hmIn)
      ctx.stroke()
    }

    // GLONOSS 10-Segment Weapon Heat Gauge
    if (!reloading) {
      const segs = 10
      const segW = 9.5
      const segGap = 2.5
      const totalW = segs * segW + (segs - 1) * segGap
      const sx = aimX - totalW / 2
      const sy = aimY + 30
      ctx.fillStyle = 'rgba(7, 11, 20, 0.84)'
      ctx.fillRect(sx - 8, sy - 5, totalW + 16, 26)
      const filled = Math.ceil((turretHeat / 100) * segs)
      for (let s = 0; s < segs; s += 1) {
        ctx.fillStyle = s < filled
          ? (overheated || s >= 8 ? '#f43f5e' : s >= 5 ? '#e5a94c' : '#5eead4')
          : 'rgba(148, 163, 184, 0.22)'
        ctx.fillRect(sx + s * (segW + segGap), sy, segW, 5)
      }
      ctx.fillStyle = overheated ? '#fda4af' : '#cbd5e1'
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(
        overheated ? t('枪管过热冷却...', '過熱冷却中...') : `${t('枪温', '銃温')} ${Math.round(turretHeat)}%`,
        aimX,
        sy + 18,
      )
    }
    ctx.restore()
  }

  ctx.restore()
}

function loop(ts: number) {
  const rawDt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016
  lastTs = ts
  if (killSlowMo > 0) killSlowMo = Math.max(0, killSlowMo - rawDt)
  const dt = killSlowMo > 0 ? rawDt * 0.3 : rawDt
  elapsed += dt

  smoothNdcX += (aimNdcX - smoothNdcX) * Math.min(1, rawDt * 16)
  smoothNdcY += (aimNdcY - smoothNdcY) * Math.min(1, rawDt * 16)

  if (!resolved) {
    timeLeft = Math.max(0, timeLeft - dt)
    timeLeftSec.value = Number(timeLeft.toFixed(1))
    if (timeLeft <= 0) finishCombat(false)

    if (reloading) {
      reloadProgress = Math.min(1, reloadProgress + dt / RELOAD_SEC)
      if (reloadProgress >= 0.26 && !magDroppedThisReload) {
        magDroppedThisReload = true
        spawnDropped3DMag()
      }
      if (reloadProgress >= 0.56 && reloadStagePlayed < 2) {
        reloadStagePlayed = 2
        playDeskSound('mag-in', props.muted)
        weaponRig?.setVisualAmmo(MAG_SIZE)
      }
      if (reloadProgress >= 0.78 && reloadStagePlayed < 3) {
        reloadStagePlayed = 3
        playDeskSound('bolt-rack', props.muted)
      }
      if (reloadProgress >= 1) {
        reloading = false
        isReloading.value = false
        ammo = MAG_SIZE
        ammoLeft.value = ammo
        reloadProgress = 0
        reloadStagePlayed = 0
      }
    }

    if (dryFireCooldown > 0) dryFireCooldown -= dt
    if (fireTimer > 0) fireTimer -= dt
    if (firing && fireTimer <= 0 && !reloading && !overheated) fireShot()

    const coolRate = overheated ? 34 : (props.rapidTurret ? 28 : 22)
    turretHeat = Math.max(0, turretHeat - coolRate * dt)
    if (overheated && turretHeat <= 22) overheated = false
  }

  recoilKick *= Math.exp(-rawDt * 18)
  recoilPitch *= Math.exp(-rawDt * 15)
  cameraKickX *= Math.exp(-rawDt * 16)
  cameraKickY *= Math.exp(-rawDt * 16)
  cameraShake *= Math.exp(-rawDt * 14)
  crosshairBloom *= Math.exp(-rawDt * 11)
  hitmarkerAlpha = Math.max(0, hitmarkerAlpha - rawDt * 5.2)
  muzzleFlash = Math.max(0, muzzleFlash - rawDt * 22)
  chromaSpike *= Math.exp(-rawDt * 9)

  // Step camera FIRST so raycast & infrared laser stay 100% pixel-aligned!
  if (camera) {
    const sx = cameraShake > 0.001 ? (Math.random() - 0.5) * cameraShake : 0
    const sy = cameraShake > 0.001 ? (Math.random() - 0.5) * cameraShake : 0
    camera.position.set(smoothNdcX * 0.06 + sx, 1.48 + smoothNdcY * 0.04 + sy, 0)
    camera.rotation.set(
      smoothNdcY * 0.04 + cameraKickY,
      -smoothNdcX * 0.06 + cameraKickX,
      0,
      'YXZ',
    )
    camera.updateMatrixWorld(true)
  }

  // Update Environment & GLSL Impostor
  envRefs?.updateEnv(dt, elapsed)
  impostorRig?.setMuzzleFlash(muzzleFlash)
  impostorRig?.updateAnimation(dt, elapsed)
  impostorRig?.root.updateMatrixWorld(true)

  // Exact 3D world convergence point under crosshair!
  if (camera && impostorRig && !resolved) {
    raycaster.setFromCamera(new THREE.Vector2(aimNdcX, aimNdcY), camera)
    const hover = raycaster.intersectObjects(impostorRig.hitMeshes, false)
    const zone = hover.length > 0 && hover[0]!.uv ? impostorRig.classifyHitUV(hover[0]!.uv) : null
    if (zone && hover[0]) {
      hoveredZone = zone
      aimWorldTarget.copy(hover[0].point)
    } else {
      hoveredZone = null
      aimWorldTarget.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 12)
    }
  }

  // Update 3D Rifle aimed straight at aimWorldTarget, then refresh world matrices
  weaponRig?.updateWeapon({
    dt,
    elapsed,
    aimWorldTarget,
    recoilKick,
    recoilPitch,
    muzzleFlash,
    heat: turretHeat,
    reloading,
    reloadProgress,
  })
  camera?.updateMatrixWorld(true)

  // Update World-Space HDR-Blooming Infrared Laser Beam + Target Dot!
  if (laserLine && laserPositions && laserDot && laserDotHalo && weaponRig) {
    const showLaser = !resolved && !reloading
    laserLine.visible = showLaser
    laserDot.visible = showLaser && hoveredZone !== null
    laserDotHalo.visible = showLaser && hoveredZone !== null
    if (showLaser) {
      weaponRig.laserOriginPoint.getWorldPosition(laserStartVec)
      laserPositions[0] = laserStartVec.x
      laserPositions[1] = laserStartVec.y
      laserPositions[2] = laserStartVec.z
      laserPositions[3] = aimWorldTarget.x
      laserPositions[4] = aimWorldTarget.y
      laserPositions[5] = aimWorldTarget.z
      ;(laserLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
      laserDot.position.copy(aimWorldTarget)
      laserDotHalo.position.copy(aimWorldTarget)
    }
  }

  // Step 3D Brass Shell Casings
  for (let i = shells3D.length - 1; i >= 0; i -= 1) {
    const sh = shells3D[i]!
    sh.life -= dt
    sh.vel.y -= 9.5 * dt
    sh.mesh.position.addScaledVector(sh.vel, dt)
    sh.mesh.rotation.x += sh.rotVel.x * dt
    sh.mesh.rotation.y += sh.rotVel.y * dt
    sh.mesh.rotation.z += sh.rotVel.z * dt
    if (sh.life <= 0) {
      scene?.remove(sh.mesh)
      shells3D.splice(i, 1)
    }
  }

  // Step 3D Dropped Empty Magazine
  for (let i = droppedMags3D.length - 1; i >= 0; i -= 1) {
    const dm = droppedMags3D[i]!
    dm.life -= dt
    dm.vel.y -= 9.8 * dt
    dm.mesh.position.addScaledVector(dm.vel, dt)
    dm.mesh.rotation.x += dm.rotVel.x * dt
    dm.mesh.rotation.y += dm.rotVel.y * dt
    dm.mesh.rotation.z += dm.rotVel.z * dt
    if (dm.life <= 0) {
      scene?.remove(dm.mesh)
      droppedMags3D.splice(i, 1)
    }
  }

  // Step 3D Sparks & Rising Disintegration Embers
  for (let i = sparks3D.length - 1; i >= 0; i -= 1) {
    const sp = sparks3D[i]!
    sp.life -= dt
    sp.vel.y -= (sp.isEmber ? -1.4 : 9.5) * dt
    sp.mesh.position.addScaledVector(sp.vel, dt)
    sp.mesh.scale.setScalar(Math.max(0.01, sp.life * (sp.isEmber ? 1.0 : 1.4)))
    if (sp.life <= 0) {
      scene?.remove(sp.mesh)
      sparks3D.splice(i, 1)
    }
  }

  // Step 3D Gunsmoke Puffs
  for (let i = smokes3D.length - 1; i >= 0; i -= 1) {
    const sm = smokes3D[i]!
    sm.life -= dt
    sm.mesh.position.addScaledVector(sm.vel, dt)
    sm.mesh.scale.addScalar(dt * 2.6)
    sm.mat.opacity = Math.max(0, sm.life * 0.28)
    if (sm.life <= 0) {
      scene?.remove(sm.mesh)
      sm.mat.dispose()
      smokes3D.splice(i, 1)
    }
  }

  // Step 3D Tracer Bolts
  for (let i = tracers3D.length - 1; i >= 0; i -= 1) {
    const tr = tracers3D[i]!
    tr.life -= dt * 11
    tr.mat.opacity = Math.max(0, tr.life)
    if (tr.life <= 0) {
      scene?.remove(tr.line)
      tr.line.geometry.dispose()
      tr.mat.dispose()
      tracers3D.splice(i, 1)
    }
  }

  // Update Post-Processing Uniforms & Render HDR Composer!
  if (filmPass) {
    filmPass.uniforms.uTime!.value = elapsed
    filmPass.uniforms.uChroma!.value = 0.0014 + chromaSpike * 0.0085
    filmPass.uniforms.uDanger!.value = timeLeft < 5 && !resolved ? (0.45 + Math.sin(elapsed * 9) * 0.35) : 0
  }

  if (composer) {
    composer.render()
  } else if (renderer && scene && camera) {
    renderer.render(scene, camera)
  }

  drawHudOverlay(rawDt)
  rafId = requestAnimationFrame(loop)
}

onMounted(() => {
  const host = webglHostRef.value
  if (!host) return

  W = window.innerWidth || 1280
  H = window.innerHeight || 720
  aimX = W * 0.5
  aimY = H * 0.44

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.domElement.className = 'breach-webgl-canvas'
    host.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(56, W / H, 0.08, 90)
    camera.position.set(0, 1.48, 0)
    scene.add(camera)

    const maxAniso = renderer.capabilities.getMaxAnisotropy()
    envRefs = buildTokyoCheckpointEnv(scene, maxAniso)
    const portraitUrl = PORTRAIT_URLS[props.avatarStyle] ?? PORTRAIT_URLS['suit-dark']!
    impostorRig = buildGLSLImpostorRig(portraitUrl, props.avatarStyle, activeAnomalyInfo.value.type, maxAniso)
    scene.add(impostorRig.root)
    weaponRig = build3DTacticalCarbine(camera, maxAniso)

    // World-Space HDR-Blooming Infrared Laser Beam + Laser Target Dot!
    laserPositions = new Float32Array(6)
    const laserGeo = new THREE.BufferGeometry()
    laserGeo.setAttribute('position', new THREE.BufferAttribute(laserPositions, 3))
    const laserMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(3.0, 0.2, 0.35),
      transparent: true,
      opacity: 0.82,
    })
    laserLine = new THREE.Line(laserGeo, laserMat)
    laserLine.frustumCulled = false
    scene.add(laserLine)

    laserDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 0.25, 0.42) }),
    )
    scene.add(laserDot)
    laserDotHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.058, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending }),
    )
    scene.add(laserDotHalo)

    // Three.js HDR Post-Processing Pipeline: RenderPass -> UnrealBloomPass -> HorrorFilmPass!
    composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(new THREE.Vector2(W, H), 0.42, 0.38, 0.96)
    composer.addPass(bloomPass)
    filmPass = new ShaderPass(HorrorFilmShader)
    composer.addPass(filmPass)
  } catch {
    renderer = null
    composer = null
  }

  syncSize()
  playDeskSound('breach-alarm', props.muted)

  window.addEventListener('resize', syncSize)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  rafId = requestAnimationFrame(loop)
})

onUnmounted(() => {
  cancelAnimationFrame(rafId)
  if (finishTimer) clearTimeout(finishTimer)
  window.removeEventListener('resize', syncSize)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)

  if (scene) {
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
      const mat = (obj as THREE.Mesh).material
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose())
      } else if (mat) {
        mat.dispose()
      }
    })
  }
  shellGeo.dispose()
  shellMat.dispose()
  sparkGeo.dispose()
  sparkCritMat.dispose()
  sparkBodyMat.dispose()
  sparkMissMat.dispose()
  smokeGeo.dispose()
  dropMagGeo.dispose()
  dropMagMat.dispose()
  composer?.dispose()
  if (renderer) {
    renderer.dispose()
    renderer.domElement.remove()
    renderer = null
  }
})
</script>

<template>
  <div
    class="breach-fullscreen-overlay"
    @pointermove="onPointerMove"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @pointerleave="onPointerUp"
  >
    <!-- REAL THREE.JS WEBGL + HDR BLOOM + GLSL HORROR VIEWPORT -->
    <div ref="webglHostRef" class="breach-webgl-host" />
    <!-- LIGHTWEIGHT 2D RETINA CROSSHAIR & DAMAGE HUD OVERLAY -->
    <canvas ref="hudCanvasRef" class="breach-hud-overlay-canvas" />

    <!-- UNIFIED NON-OVERLAPPING TOP TACTICAL HUD BAR -->
    <div class="breach-hud-top-bar">
      <div class="breach-hud-tl">
        <div class="breach-hud-kicker">
          CHECKPOINT INTERCEPT // {{ t('违约嫌犯拒捕冲卡', '違反容疑者・検問突破') }}
        </div>
        <h2>{{ t(`拦截拒捕嫌犯：${suspectNameZh}`, `逃走容疑者を制圧：${suspectNameJa}`) }}</h2>
        <p>{{ both({ zh: lawRefZh, ja: lawRefJa }) }} · {{ t('红外瞄准压制 · [R] 更换非致命电击弹夹', 'レーザー照準で制圧・[R]リロード') }}</p>
      </div>

      <div class="breach-hud-tc">
        <div class="breach-meter-row">
          <span>{{ t('嫌犯抗拒值', 'ターゲット耐久') }}</span>
          <strong>{{ hpPct }}%</strong>
        </div>
        <div class="breach-hp-track">
          <div class="breach-hp-fill" :style="{ width: `${hpPct}%` }" />
        </div>
        <div class="breach-dist-row">
          <span>{{ t('封锁倒计时', '封鎖まで') }}</span>
          <strong>{{ timeLeftSec.toFixed(1) }} s</strong>
        </div>
      </div>

      <button type="button" class="breach-skip-btn breach-ui-btn" @click.stop="finishCombat(false)">
        {{ t('紧急熔断铁闸（跳过）', '緊急遮断（スキップ）') }}
      </button>
    </div>

    <!-- BOTTOM-RIGHT GLONOSS WEAPON & MAGAZINE HUD -->
    <div class="breach-hud-br">
      <div class="breach-br-meta">
        <span>{{ t('命中', '命中') }} {{ hitCount }}</span>
        <span v-if="headshotCount > 0" class="breach-crit-tag">HEADSHOT {{ headshotCount }}</span>
      </div>
      <div class="breach-br-weapon">
        <span class="breach-weapon-name">{{ t('HK416-SEC 镇压步枪', 'HK416-SEC 制圧ライフル') }}</span>
        <strong class="breach-ammo-num" :class="{ low: ammoLeft <= 3, reloading: isReloading }">
          {{ isReloading ? 'RLD' : String(ammoLeft).padStart(2, '0') }}
          <small>/ ∞</small>
        </strong>
      </div>
      <div class="breach-ammo-pips" aria-hidden="true">
        <span
          v-for="n in MAG_SIZE"
          :key="n"
          class="breach-pip"
          :class="{ filled: n <= ammoLeft, low: ammoLeft <= 3 }"
        />
      </div>
      <button
        type="button"
        class="breach-reload-btn breach-ui-btn"
        :class="{ urgent: ammoLeft <= 3 && !isReloading }"
        :disabled="isReloading || ammoLeft >= MAG_SIZE || phase !== 'combat'"
        @click.stop="startReload"
      >
        <span class="tac-keycap dark">R</span>
        {{ isReloading ? t('换弹中...', 'リロード中...') : t('更换弹夹', 'マガジン交換') }}
      </button>
    </div>

    <!-- LOWER-CENTER GLONOSS RADIO SUBTITLE STRIP -->
    <div class="breach-radio-strip">
      <span class="tac-wave-icon active" aria-hidden="true"><i /><i /><i /></span>
      <strong>{{ t('警备班', '警備班') }}</strong>
      <span class="breach-radio-sep">|</span>
      <span v-if="phase === 'victory'">
        {{ t('嫌犯已被当场制服！警官即将上铐押解，额外获得 +¥30,000 赏金！', '容疑者を完全制圧！警官が手錠連行します、+¥30,000 獲得！') }}
      </span>
      <span v-else-if="phase === 'breached'">
        {{ t('紧急熔断铁闸已合闸！返回检问台结算案卷。', '緊急遮断完了！検問ブースへ戻ります。') }}
      </span>
      <span v-else-if="isReloading">
        {{ t('退匣、插新弹夹、拉栓上膛…保持警戒！', 'マガジン交換・ボルト操作中…警戒を維持せよ！') }}
      </span>
      <span v-else-if="ammoLeft <= 3">
        {{ t('弹夹余弹告急！按 [R] 键快速更换弹夹！', '残弾わずか！[R]キーでマガジンを交換せよ！') }}
      </span>
      <span v-else>
        {{ t('警备通告：被摘发的不法业者正企图强行冲出第 04 关门，立即压制拦截！', '警備連絡：摘発された悪徳業者が第04関門を強行突破中！直ちに制圧せよ！') }}
      </span>
    </div>

    <!-- VICTORY / BREACHED CENTER STAMP -->
    <Transition name="cinema-pop">
      <div v-if="phase !== 'combat'" class="breach-result-banner" :class="phase">
        <strong>
          {{
            phase === 'victory'
              ? t('SUSPECT SUBDUED // 嫌犯拦截制服 +¥30,000', 'SUSPECT SUBDUED // 容疑者制圧完了 +¥30,000')
              : t('EMERGENCY SEAL // 紧急熔断封锁', 'EMERGENCY SEAL // 緊急遮断完了')
          }}
        </strong>
      </div>
    </Transition>
  </div>
</template>
