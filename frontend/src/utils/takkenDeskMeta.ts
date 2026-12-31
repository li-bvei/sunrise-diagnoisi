import { reactive } from 'vue'
import { getBaselineMockSessions, loadCustomMockCsvSessions } from '@/utils/takkenProfile'

export type DeskUpgradeId = 'wideUv' | 'extraCoffee' | 'extraRadar' | 'rapidTurret'

export interface DeskUpgradeDef {
  id: DeskUpgradeId
  cost: number
  titleZh: string
  titleJa: string
  descZh: string
  descJa: string
  badgeZh: string
  badgeJa: string
}

export const DESK_UPGRADES: DeskUpgradeDef[] = [
  {
    id: 'wideUv',
    cost: 120000,
    titleZh: '广角高能 UV 扫描仪',
    titleJa: '広角ハイパワーUVスキャナー',
    descZh: '紫外光斑半径扩大 45%，单据暗记感应更灵敏。',
    descJa: 'UV照射範囲が45%拡大し、隠蔽インクの検出感度が向上します。',
    badgeZh: 'UV +45%',
    badgeJa: 'UV +45%',
  },
  {
    id: 'extraCoffee',
    cost: 100000,
    titleZh: '夜班手冲咖啡补给箱',
    titleJa: '夜勤ドリップ珈琲ボックス',
    descZh: '每班随身「安抚咖啡」由 2 杯增至 4 杯，随时稳住访客耐心。',
    descJa: '1シフトあたりの珈琲アイテムが2個→4個に増加し忍耐回復が余裕に。',
    badgeZh: '咖啡 ×4',
    badgeJa: '珈琲 ×4',
  },
  {
    id: 'extraRadar',
    cost: 140000,
    titleZh: '高频法条雷达增幅器',
    titleJa: '法条レーダー増幅ユニット',
    descZh: '每班随身「法条雷达」由 2 次增至 4 次，直指核心条文方向。',
    descJa: '1シフトあたりの法条レーダーが2回→4回に増加。',
    badgeZh: '雷达 ×4',
    badgeJa: 'レーダー ×4',
  },
  {
    id: 'rapidTurret',
    cost: 160000,
    titleZh: '防爆脉冲炮台・液冷超频',
    titleJa: '防爆パルス砲塔・液冷オーバークロック',
    descZh: '嫌犯拒捕冲卡时镇压步枪单发伤害 +40%，枪温冷却提速一倍！',
    descJa: '容疑者の強行突破時、制圧弾の威力+40%・銃身冷却速度が2倍に！',
    badgeZh: '火力 +40%',
    badgeJa: '火力 +40%',
  },
]

export interface CapturedImpostorDossier {
  id: string
  codenameZh: string
  codenameJa: string
  nameZh: string
  nameJa: string
  roleZh: string
  roleJa: string
  avatarStyle: string
  coreTopicId: string
  lawRefZh: string
  lawRefJa: string
  crimeClause: string
  explainZh: string
  explainJa: string
  breachStopped: boolean
  capturedAt: string
  sourceQuestionId?: string
}

export interface WantedImpostorSeed {
  id: string
  codeNo: string
  threat: 'A' | 'S' | 'SS'
  codenameZh: string
  codenameJa: string
  nameZh: string
  nameJa: string
  roleZh: string
  roleJa: string
  avatarStyle: string
  questionId: string
  coreTopicId: string
  breachRisk: boolean
}

export interface AdaptiveDifficultyInfo {
  level: 1 | 2 | 3 | 4
  rating: number
  labelZh: string
  labelJa: string
  badgeZh: string
  badgeJa: string
  timedSec: number
  pokerFace: boolean
  patience: number
  breachCount: number
  allowRulebook: boolean
}

export function getAdaptiveDifficulty(rating: number): AdaptiveDifficultyInfo {
  const r = Math.max(0, Math.min(100, Math.round(rating)))
  if (r >= 80) {
    return {
      level: 4,
      rating: r,
      labelZh: 'LV.4 深夜暗访（高压）',
      labelJa: 'LV.4 深夜覆面監査（高圧）',
      badgeZh: '75秒 · 心率伪装 · 高危 Boss',
      badgeJa: '75秒・心拍偽装・高危険Boss',
      timedSec: 75,
      pokerFace: true,
      patience: 2,
      breachCount: 3,
      allowRulebook: true,
    }
  }
  if (r >= 55) {
    return {
      level: 3,
      rating: r,
      labelZh: 'LV.3 严查警戒',
      labelJa: 'LV.3 厳戒監査',
      badgeZh: '90秒 · 弱项加压 · 双闯卡',
      badgeJa: '90秒・弱点重点・突破警戒',
      timedSec: 90,
      pokerFace: false,
      patience: 3,
      breachCount: 2,
      allowRulebook: true,
    }
  }
  if (r >= 30) {
    return {
      level: 2,
      rating: r,
      labelZh: 'LV.2 正式夜班',
      labelJa: 'LV.2 正式夜勤',
      badgeZh: '不限时 · 跨科随机 · 闯卡警戒',
      badgeJa: '制限なし・横断出題・突破あり',
      timedSec: 0,
      pokerFace: false,
      patience: 3,
      breachCount: 2,
      allowRulebook: true,
    }
  }
  return {
    level: 1,
    rating: r,
    labelZh: 'LV.1 新人值班',
    labelJa: 'LV.1 新人当直',
    badgeZh: '不限时 · 容错宽松 · 单闯卡',
    badgeJa: '制限なし・余裕進行・単発突破',
    timedSec: 0,
    pokerFace: false,
    patience: 3,
    breachCount: 1,
    allowRulebook: true,
  }
}

export interface DeskMetaState {
  bankYen: number
  upgrades: Record<DeskUpgradeId, boolean>
  capturedIds: string[]
  capturedDossiers: CapturedImpostorDossier[]
  wantedPool: WantedImpostorSeed[]
  breachesStopped: number
  totalShiftsCleared: number
  sRanks: number
  autoTurretMode: boolean
  difficultyRating: number
  recentOutcomes: boolean[]
}

const STORAGE_KEY = 'sunrise-takken-desk-meta-v1'

function defaultState(): DeskMetaState {
  return {
    bankYen: 0,
    upgrades: {
      wideUv: false,
      extraCoffee: false,
      extraRadar: false,
      rapidTurret: false,
    },
    capturedIds: [],
    capturedDossiers: [],
    wantedPool: [],
    breachesStopped: 0,
    totalShiftsCleared: 0,
    sRanks: 0,
    autoTurretMode: false,
    difficultyRating: 22,
    recentOutcomes: [],
  }
}

function loadState(): DeskMetaState {
  const base = defaultState()
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return base
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Partial<DeskMetaState>
    return {
      bankYen: typeof parsed.bankYen === 'number' && Number.isFinite(parsed.bankYen) ? Math.max(0, parsed.bankYen) : 0,
      upgrades: {
        wideUv: Boolean(parsed.upgrades?.wideUv),
        extraCoffee: Boolean(parsed.upgrades?.extraCoffee),
        extraRadar: Boolean(parsed.upgrades?.extraRadar),
        rapidTurret: Boolean(parsed.upgrades?.rapidTurret),
      },
      capturedIds: Array.isArray(parsed.capturedIds) ? parsed.capturedIds.filter((x): x is string => typeof x === 'string') : [],
      capturedDossiers: Array.isArray(parsed.capturedDossiers) ? (parsed.capturedDossiers as CapturedImpostorDossier[]).slice(0, 120) : [],
      wantedPool: Array.isArray(parsed.wantedPool) ? (parsed.wantedPool as WantedImpostorSeed[]).slice(0, 24) : [],
      breachesStopped: typeof parsed.breachesStopped === 'number' ? parsed.breachesStopped : 0,
      totalShiftsCleared: typeof parsed.totalShiftsCleared === 'number' ? parsed.totalShiftsCleared : 0,
      sRanks: typeof parsed.sRanks === 'number' ? parsed.sRanks : 0,
      autoTurretMode: Boolean(parsed.autoTurretMode),
      difficultyRating:
        typeof parsed.difficultyRating === 'number' && Number.isFinite(parsed.difficultyRating)
          ? Math.max(0, Math.min(100, Math.round(parsed.difficultyRating)))
          : 22,
      recentOutcomes: Array.isArray(parsed.recentOutcomes)
        ? parsed.recentOutcomes.filter((x): x is boolean => typeof x === 'boolean').slice(-12)
        : [],
    }
  } catch {
    return base
  }
}

const state = reactive<DeskMetaState>(loadState())

function persist() {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore quota errors
  }
}

export function useDeskMeta() {
  function earnYen(amount: number) {
    if (amount <= 0) return
    state.bankYen += Math.round(amount)
    persist()
  }

  function buyUpgrade(id: DeskUpgradeId): boolean {
    const def = DESK_UPGRADES.find((u) => u.id === id)
    if (!def || state.upgrades[id] || state.bankYen < def.cost) return false
    state.bankYen -= def.cost
    state.upgrades[id] = true
    persist()
    return true
  }

  function recordCapture(caseId: string, stoppedBreach = false): boolean {
    let isNew = false
    if (!state.capturedIds.includes(caseId)) {
      state.capturedIds.push(caseId)
      isNew = true
    }
    if (stoppedBreach) state.breachesStopped += 1
    persist()
    return isNew
  }

  function recordDossierCapture(dossier: CapturedImpostorDossier): boolean {
    const existingIdx = state.capturedDossiers.findIndex((d) => d.id === dossier.id)
    if (existingIdx >= 0) {
      state.capturedDossiers[existingIdx] = {
        ...dossier,
        breachStopped: state.capturedDossiers[existingIdx]!.breachStopped || dossier.breachStopped,
      }
      persist()
      return false
    }
    state.capturedDossiers.unshift(dossier)
    if (state.capturedDossiers.length > 120) state.capturedDossiers.length = 120
    persist()
    return true
  }

  function setWantedPool(seeds: WantedImpostorSeed[]) {
    state.wantedPool = seeds.slice(0, 24)
    persist()
  }

  function recordDifficultyOutcome(correct: boolean) {
    state.recentOutcomes.push(correct)
    if (state.recentOutcomes.length > 12) state.recentOutcomes.shift()
    const recentStreak =
      correct && state.recentOutcomes.length >= 3 && state.recentOutcomes.slice(-3).every(Boolean)
    const delta = correct ? (recentStreak ? 12 : 8) : -12
    state.difficultyRating = Math.max(0, Math.min(100, state.difficultyRating + delta))
    persist()
  }

  function recordShiftFinish(rank: string) {
    state.totalShiftsCleared += 1
    if (rank === 'S') state.sRanks += 1
    persist()
  }

  function setAutoTurretMode(val: boolean) {
    state.autoTurretMode = val
    persist()
  }

  return {
    state,
    earnYen,
    buyUpgrade,
    recordCapture,
    recordDossierCapture,
    setWantedPool,
    recordDifficultyOutcome,
    recordShiftFinish,
    setAutoTurretMode,
  }
}

/**
 * Ranks case subjects against the user's real mock-exam history (6 preloaded baseline CSVs + any imported CSVs)
 * to assemble a personalized "Night EX" 6-case weak-spot squad without repeating portraits.
 */
export function pickNightExCaseIds<T extends { id: string; coreTopicId: string; visitor: { avatarStyle: string } }>(
  allCases: T[],
  count = 6,
): { caseIds: string[]; weakSubjectHint: string } {
  const sessions = [...getBaselineMockSessions(), ...loadCustomMockCsvSessions()]
  const missByPrefix: Record<string, number> = {
    kenri: 0,
    hourei: 0,
    zei: 0,
    gyouhou: 0,
  }
  for (const s of sessions) {
    for (const r of s.records) {
      if (r.correct) continue
      const cat = r.categoryRaw || ''
      if (cat.includes('権利') || cat.includes('民法')) missByPrefix.kenri = (missByPrefix.kenri ?? 0) + 1
      else if (cat.includes('法令')) missByPrefix.hourei = (missByPrefix.hourei ?? 0) + 1
      else if (cat.includes('税')) missByPrefix.zei = (missByPrefix.zei ?? 0) + 1
      else if (cat.includes('業法')) missByPrefix.gyouhou = (missByPrefix.gyouhou ?? 0) + 1
    }
  }

  const prefixOf = (topicId: string) => topicId.split('-')[0] ?? 'gyouhou'
  const sorted = [...allCases].sort((a, b) => {
    const wa = missByPrefix[prefixOf(a.coreTopicId)] ?? 0
    const wb = missByPrefix[prefixOf(b.coreTopicId)] ?? 0
    if (wb !== wa) return wb - wa
    return a.id.localeCompare(b.id)
  })

  const picked: T[] = []
  const usedAvatars = new Set<string>()
  for (const c of sorted) {
    if (picked.length >= count) break
    if (usedAvatars.has(c.visitor.avatarStyle)) continue
    usedAvatars.add(c.visitor.avatarStyle)
    picked.push(c)
  }

  const topPrefix = Object.entries(missByPrefix).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'kenri'
  return {
    caseIds: picked.map((c) => c.id),
    weakSubjectHint: topPrefix,
  }
}
