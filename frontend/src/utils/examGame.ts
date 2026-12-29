import { reactive, ref } from 'vue'

export type GameExamId = 'takken' | 'fe' | 'boki'
export type GameSoundKind = 'correct' | 'combo' | 'levelup' | 'wrong'

export interface ExamGameState {
  totalXp: number
  xpByExam: Record<GameExamId, number>
  combo: number
  bestCombo: number
  streakDays: number
  lastStudyDate: string | null
  todayDate: string
  dailyAnswered: number
  dailyReviewed: number
  dailyBestCombo: number
  dailyBonusClaimed: boolean
  soundMuted: boolean
}

export interface GameLevelInfo {
  level: number
  rank: { zh: string; ja: string }
  currentLevelXp: number
  nextLevelXp: number
  xpIntoLevel: number
  xpForLevel: number
  percent: number
}

export interface GameDailyGoal {
  id: 'answered' | 'reviewed' | 'combo'
  label: { zh: string; ja: string }
  current: number
  target: number
  done: boolean
}

export interface GameAnswerInput {
  examId: GameExamId
  correct: boolean
  wasReviewOrTransfer?: boolean
  isJournal?: boolean
  silent?: boolean
  now?: Date
}

export interface GameAnswerOutcome {
  xpGained: number
  dailyBonusGained: number
  combo: number
  isComboMilestone: boolean
  leveledUp: boolean
  newLevel: number
  sound: GameSoundKind
  at: number
}

export const EXAM_GAME_STORAGE_KEY = 'sunrise-exam-game-v1'

const LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000, 5000]

const LEVEL_RANKS: { zh: string; ja: string }[] = [
  { zh: '初学启程', ja: '学習スタート' },
  { zh: '备考新秀', ja: '合格ルーキー' },
  { zh: '刷题达人', ja: '演習チャレンジャー' },
  { zh: '考点猎手', ja: '論点ハンター' },
  { zh: '进阶学者', ja: '合格エキスパート' },
  { zh: '实战精英', ja: '実践エリート' },
  { zh: '考证大师', ja: '試験マスター' },
  { zh: '殿堂级学霸', ja: '合格グランドマスター' },
]

export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function previousDateKey(date: Date): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1)
  return localDateKey(prev)
}

export function createEmptyGameState(now: Date = new Date()): ExamGameState {
  return {
    totalXp: 0,
    xpByExam: { takken: 0, fe: 0, boki: 0 },
    combo: 0,
    bestCombo: 0,
    streakDays: 0,
    lastStudyDate: null,
    todayDate: localDateKey(now),
    dailyAnswered: 0,
    dailyReviewed: 0,
    dailyBestCombo: 0,
    dailyBonusClaimed: false,
    soundMuted: false,
  }
}

export function normalizeGameState(raw: Partial<ExamGameState> | null | undefined, now: Date = new Date()): ExamGameState {
  const base = createEmptyGameState(now)
  if (!raw || typeof raw !== 'object') return base
  const today = localDateKey(now)
  const sameDay = raw.todayDate === today
  const yesterday = previousDateKey(now)
  const lastStudy = typeof raw.lastStudyDate === 'string' ? raw.lastStudyDate : null
  const streakActive = lastStudy === today || lastStudy === yesterday
  const xpByExamRaw = raw.xpByExam && typeof raw.xpByExam === 'object' ? raw.xpByExam : ({} as Partial<Record<GameExamId, number>>)
  return {
    totalXp: Number.isFinite(raw.totalXp) && (raw.totalXp ?? 0) >= 0 ? Math.floor(raw.totalXp!) : 0,
    xpByExam: {
      takken: Number.isFinite(xpByExamRaw.takken) && (xpByExamRaw.takken ?? 0) >= 0 ? Math.floor(xpByExamRaw.takken!) : 0,
      fe: Number.isFinite(xpByExamRaw.fe) && (xpByExamRaw.fe ?? 0) >= 0 ? Math.floor(xpByExamRaw.fe!) : 0,
      boki: Number.isFinite(xpByExamRaw.boki) && (xpByExamRaw.boki ?? 0) >= 0 ? Math.floor(xpByExamRaw.boki!) : 0,
    },
    combo: sameDay && Number.isFinite(raw.combo) && (raw.combo ?? 0) >= 0 ? Math.floor(raw.combo!) : 0,
    bestCombo: Number.isFinite(raw.bestCombo) && (raw.bestCombo ?? 0) >= 0 ? Math.floor(raw.bestCombo!) : 0,
    streakDays: streakActive && Number.isFinite(raw.streakDays) && (raw.streakDays ?? 0) >= 0 ? Math.floor(raw.streakDays!) : 0,
    lastStudyDate: lastStudy,
    todayDate: today,
    dailyAnswered: sameDay && Number.isFinite(raw.dailyAnswered) && (raw.dailyAnswered ?? 0) >= 0 ? Math.floor(raw.dailyAnswered!) : 0,
    dailyReviewed: sameDay && Number.isFinite(raw.dailyReviewed) && (raw.dailyReviewed ?? 0) >= 0 ? Math.floor(raw.dailyReviewed!) : 0,
    dailyBestCombo: sameDay && Number.isFinite(raw.dailyBestCombo) && (raw.dailyBestCombo ?? 0) >= 0 ? Math.floor(raw.dailyBestCombo!) : 0,
    dailyBonusClaimed: sameDay ? Boolean(raw.dailyBonusClaimed) : false,
    soundMuted: Boolean(raw.soundMuted),
  }
}

export function getLevelThreshold(level: number): number {
  if (level <= 1) return 0
  if (level <= LEVEL_THRESHOLDS.length) return LEVEL_THRESHOLDS[level - 1]!
  const last = LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1]!
  return last + (level - LEVEL_THRESHOLDS.length) * 1200
}

export function getLevelInfo(totalXp: number): GameLevelInfo {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0))
  let level = 1
  while (safeXp >= getLevelThreshold(level + 1)) {
    level += 1
  }
  const currentLevelXp = getLevelThreshold(level)
  const nextLevelXp = getLevelThreshold(level + 1)
  const xpIntoLevel = safeXp - currentLevelXp
  const xpForLevel = Math.max(1, nextLevelXp - currentLevelXp)
  const rank = LEVEL_RANKS[Math.min(level - 1, LEVEL_RANKS.length - 1)]!
  return {
    level,
    rank,
    currentLevelXp,
    nextLevelXp,
    xpIntoLevel,
    xpForLevel,
    percent: Math.min(100, Math.round((xpIntoLevel / xpForLevel) * 100)),
  }
}

export function getDailyGoals(state: ExamGameState): GameDailyGoal[] {
  return [
    {
      id: 'answered',
      label: { zh: '今日练满 20 题', ja: '本日20問演習' },
      current: Math.min(state.dailyAnswered, 20),
      target: 20,
      done: state.dailyAnswered >= 20,
    },
    {
      id: 'reviewed',
      label: { zh: '攻克 3 道错题/复习', ja: '弱点・復習を3問クリア' },
      current: Math.min(state.dailyReviewed, 3),
      target: 3,
      done: state.dailyReviewed >= 3,
    },
    {
      id: 'combo',
      label: { zh: '达成 5 连击', ja: '5連続正解を達成' },
      current: Math.min(state.dailyBestCombo, 5),
      target: 5,
      done: state.dailyBestCombo >= 5,
    },
  ]
}

export function isComboMilestone(combo: number): boolean {
  return combo === 3 || combo === 5 || (combo >= 10 && combo % 5 === 0)
}

export function applyGameAnswer(
  prevState: ExamGameState,
  input: GameAnswerInput,
): { state: ExamGameState; outcome: GameAnswerOutcome } {
  const now = input.now ?? new Date()
  const state = normalizeGameState(prevState, now)
  const today = localDateKey(now)
  const yesterday = previousDateKey(now)
  const prevLevel = getLevelInfo(state.totalXp).level

  if (state.lastStudyDate !== today) {
    state.streakDays = state.lastStudyDate === yesterday ? state.streakDays + 1 : 1
    state.lastStudyDate = today
  }

  state.dailyAnswered += 1
  if (input.correct && input.wasReviewOrTransfer) {
    state.dailyReviewed += 1
  }

  let xpGained = 0
  if (input.correct) {
    state.combo += 1
    if (state.combo > state.bestCombo) state.bestCombo = state.combo
    if (state.combo > state.dailyBestCombo) state.dailyBestCombo = state.combo

    const baseXp = input.isJournal || input.wasReviewOrTransfer ? 20 : 15
    const comboBonus = state.combo >= 10 ? 15 : state.combo >= 5 ? 10 : state.combo >= 3 ? 5 : 0
    xpGained = baseXp + comboBonus
  } else {
    state.combo = 0
    xpGained = 3
  }

  let dailyBonusGained = 0
  if (!state.dailyBonusClaimed && getDailyGoals(state).every((goal) => goal.done)) {
    state.dailyBonusClaimed = true
    dailyBonusGained = 50
  }

  const totalGain = xpGained + dailyBonusGained
  state.totalXp += totalGain
  state.xpByExam[input.examId] = (state.xpByExam[input.examId] ?? 0) + totalGain

  const newLevel = getLevelInfo(state.totalXp).level
  const leveledUp = newLevel > prevLevel
  const milestone = input.correct && isComboMilestone(state.combo)
  const sound: GameSoundKind = !input.correct
    ? 'wrong'
    : leveledUp
      ? 'levelup'
      : milestone
        ? 'combo'
        : 'correct'

  return {
    state,
    outcome: {
      xpGained: totalGain,
      dailyBonusGained,
      combo: state.combo,
      isComboMilestone: milestone,
      leveledUp,
      newLevel,
      sound,
      at: now.getTime(),
    },
  }
}

export function loadExamGameState(now: Date = new Date()): ExamGameState {
  if (typeof localStorage === 'undefined') return createEmptyGameState(now)
  try {
    const raw = localStorage.getItem(EXAM_GAME_STORAGE_KEY)
    if (!raw) return createEmptyGameState(now)
    return normalizeGameState(JSON.parse(raw) as Partial<ExamGameState>, now)
  } catch {
    return createEmptyGameState(now)
  }
}

export function saveExamGameState(state: ExamGameState): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(EXAM_GAME_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage quota errors
  }
}

let sharedAudioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor()
    if (sharedAudioCtx.state === 'suspended') void sharedAudioCtx.resume()
    return sharedAudioCtx
  } catch {
    return null
  }
}

export function playGameSound(kind: GameSoundKind, muted = false): void {
  if (muted) return
  const ctx = getAudioContext()
  if (!ctx) return
  const now = ctx.currentTime

  const playTone = (freq: number, start: number, duration: number, type: OscillatorType, gainPeak: number) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }

  if (kind === 'correct') {
    playTone(523.25, now, 0.09, 'triangle', 0.08)
    playTone(659.25, now + 0.065, 0.13, 'triangle', 0.09)
  } else if (kind === 'combo') {
    playTone(523.25, now, 0.08, 'triangle', 0.08)
    playTone(659.25, now + 0.055, 0.08, 'triangle', 0.09)
    playTone(783.99, now + 0.11, 0.09, 'triangle', 0.1)
    playTone(1046.5, now + 0.17, 0.16, 'sine', 0.11)
  } else if (kind === 'levelup') {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5]
    notes.forEach((freq, idx) => {
      playTone(freq, now + idx * 0.075, idx === notes.length - 1 ? 0.24 : 0.09, 'triangle', 0.1)
    })
  } else {
    playTone(220, now, 0.09, 'sine', 0.05)
    playTone(174.61, now + 0.07, 0.11, 'sine', 0.045)
  }
}

const reactiveState = reactive<ExamGameState>(loadExamGameState())
const lastOutcome = ref<GameAnswerOutcome | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

export function useExamGame() {
  function syncFromStorage() {
    Object.assign(reactiveState, loadExamGameState())
  }

  function recordAnswer(input: GameAnswerInput): GameAnswerOutcome {
    const { state, outcome } = applyGameAnswer(reactiveState, input)
    Object.assign(reactiveState, state)
    saveExamGameState(state)
    if (!input.silent) {
      playGameSound(outcome.sound, state.soundMuted)
      lastOutcome.value = outcome
      if (toastTimer) clearTimeout(toastTimer)
      toastTimer = setTimeout(() => {
        lastOutcome.value = null
      }, 1800)
    }
    return outcome
  }

  function recordMockCompletion(examId: GameExamId, correctCount: number, totalCount: number): GameAnswerOutcome {
    const now = new Date()
    const state = normalizeGameState(reactiveState, now)
    const today = localDateKey(now)
    const yesterday = previousDateKey(now)
    const prevLevel = getLevelInfo(state.totalXp).level
    if (state.lastStudyDate !== today) {
      state.streakDays = state.lastStudyDate === yesterday ? state.streakDays + 1 : 1
      state.lastStudyDate = today
    }
    state.dailyAnswered += totalCount
    const xpGained = Math.max(20, correctCount * 10 + (totalCount - correctCount) * 2)
    let dailyBonusGained = 0
    if (!state.dailyBonusClaimed && getDailyGoals(state).every((goal) => goal.done)) {
      state.dailyBonusClaimed = true
      dailyBonusGained = 50
    }
    const totalGain = xpGained + dailyBonusGained
    state.totalXp += totalGain
    state.xpByExam[examId] = (state.xpByExam[examId] ?? 0) + totalGain
    const newLevel = getLevelInfo(state.totalXp).level
    const leveledUp = newLevel > prevLevel
    const sound: GameSoundKind = leveledUp ? 'levelup' : correctCount / Math.max(1, totalCount) >= 0.6 ? 'combo' : 'correct'
    Object.assign(reactiveState, state)
    saveExamGameState(state)
    playGameSound(sound, state.soundMuted)
    const outcome: GameAnswerOutcome = {
      xpGained: totalGain,
      dailyBonusGained,
      combo: state.combo,
      isComboMilestone: false,
      leveledUp,
      newLevel,
      sound,
      at: now.getTime(),
    }
    lastOutcome.value = outcome
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      lastOutcome.value = null
    }, 2400)
    return outcome
  }

  function toggleMute() {
    reactiveState.soundMuted = !reactiveState.soundMuted
    saveExamGameState(reactiveState)
    if (!reactiveState.soundMuted) playGameSound('correct', false)
  }

  return {
    state: reactiveState,
    lastOutcome,
    syncFromStorage,
    recordAnswer,
    recordMockCompletion,
    toggleMute,
  }
}
