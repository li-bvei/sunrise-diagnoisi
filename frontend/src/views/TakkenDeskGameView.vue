<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, Bell, Check, Close, Reading, RefreshRight } from '@element-plus/icons-vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import DeskBoothCanvas, { type BoothMood } from '@/components/takken/DeskBoothCanvas.vue'
import deskData from '@/data/takken-desk-cases.json'
import {
  AUDIT_CASE_COUNT,
  AUDIT_CLAUSE_COUNT,
  AUDIT_CREDIT,
  AUDIT_PROBE_COST,
  AUDIT_PROBE_POINTS,
  auditRank,
  buildDeclarationAuditShift,
  judgeAudit,
  type AuditEnding,
  type AuditMarks,
  type AuditOutcome,
  type AuditScope,
  type DeclarationCard,
  type DeclarationCase,
} from '@/utils/takkenAudit'
import { playDeskSound } from '@/utils/takkenDeskAudio'
import {
  DESK_UPGRADES,
  getAdaptiveDifficulty,
  useDeskMeta,
  type DeskUpgradeId,
} from '@/utils/takkenDeskMeta'
import { buildTakkenMockProfile } from '@/utils/takkenProfile'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import { appendTakkenDailyLog } from '@/utils/takkenStorage'
import { useExamGame } from '@/utils/examGame'
import { useTakkenDisplay, type TakkenDisplayMode } from '@/utils/takkenI18n'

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

const BreachArenaCanvas = defineAsyncComponent(() => import('@/components/takken/BreachArenaCanvas.vue'))

const PORTRAIT_MAP: Record<string, string> = {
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

interface DeskShiftMeta {
  id: string
  dayNumber: number
  difficulty: 'rookie' | 'veteran' | 'nightmare'
  titleZh: string
  titleJa: string
  briefZh: string
  briefJa: string
  caseIds: string[]
}

interface RawDeskCase {
  id: string
  shiftId: string
  coreTopicId: string
  isFake: boolean
  visitor: {
    nameZh: string
    nameJa: string
    roleZh: string
    roleJa: string
    avatarStyle: string
  }
  explainZh: string
  explainJa: string
  lawRefZh: string
  lawRefJa: string
}

interface RulebookTab {
  id: string
  tabZh: string
  tabJa: string
  cards: { badge: string; titleZh: string; titleJa: string; ruleZh: string; ruleJa: string }[]
}

const shifts = deskData.shifts as DeskShiftMeta[]
const allRawCases = deskData.cases as unknown as RawDeskCase[]
const allVillainCases = allRawCases.filter((c) => c.isFake)
const rulebook = deskData.rulebook as RulebookTab[]

const router = useRouter()
const examGame = useExamGame()
const deskMeta = useDeskMeta()
const { displayMode, setDisplayMode, t, both, categoryLabel } = useTakkenDisplay()
const showJa = computed(() => displayMode.value !== 'zh')
const showZh = computed(() => displayMode.value !== 'ja')

const LANG_MODES = computed<{ value: TakkenDisplayMode; label: string }[]>(() => [
  { value: 'ja', label: '日本語' },
  { value: 'bilingual', label: t('双语', '併記') },
  { value: 'zh', label: '中文' },
])

const SCOPE_PILLS: { id: AuditScope; zh: string; ja: string }[] = [
  { id: 'all', zh: '综合智能随机', ja: '総合スマート' },
  { id: 'wanted', zh: '追缉未捕坏人', ja: '未検挙を追跡' },
  { id: 'kenri', zh: '权利关系', ja: '権利関係' },
  { id: 'hourei', zh: '法令制限', ja: '法令上の制限' },
  { id: 'gyouhou', zh: '宅建业法', ja: '宅建業法' },
  { id: 'zei', zh: '税法评定', ja: '税・評定' },
]

const FAREWELL: Record<AuditEnding, { zh: string; ja: string }> = {
  busted: { zh: '“等、等一下！我可以解释！”', ja: '「ま、待ってください！説明させてください！」' },
  escaped: { zh: '“多谢放行。有一条您没看出来吧？”', ja: '「どうも。気づかなかった条項がありますよ？」' },
  offended: { zh: '“明明合法，凭什么说我违规！”', ja: '「適法なのに、違反とはどういうことだ！」' },
  cleared: { zh: '“辛苦了。雨天路滑，您也当心。”', ja: '「お疲れさまです。雨ですから、お気をつけて。」' },
}

const weakTopicIds = computed(() => {
  const profile = buildTakkenMockProfile(TAKKEN_QUESTIONS)
  return [...profile.externalProfile.topicErrorRate.entries()]
    .filter(([, rate]) => rate >= 0.35)
    .map(([id]) => id)
})

const adaptiveDiff = computed(() => getAdaptiveDifficulty(deskMeta.state.difficultyRating))
const recentAccPct = computed(() => {
  const list = deskMeta.state.recentOutcomes
  if (list.length === 0) return null
  return Math.round((list.filter(Boolean).length / list.length) * 100)
})

type Stage = 'lobby' | 'play' | 'summary'
type LobbyTab = 'shifts' | 'armory' | 'gallery'

const stage = ref<Stage>('lobby')
const lobbyTab = ref<LobbyTab>('shifts')
const selectedScope = ref<AuditScope>('all')
const showClassicShifts = ref(false)
const classicMixMultiFault = ref(false)
const activeShiftLabel = ref<{ zh: string; ja: string }>({ zh: '综合智能逐条审核班', ja: '総合スマート逐条審査' })

const queue = ref<DeclarationCase[]>([])
const index = ref(0)
const marks = reactive<AuditMarks>({})
const outcomes = ref<AuditOutcome[]>([])
const credit = ref(AUDIT_CREDIT)
const combo = ref(0)
const bestCombo = ref(0)
const breachReward = ref(0)
const lastShiftIds = ref<string[]>([])
const newlyUnlockedCount = ref(0)

const current = computed(() => queue.value[index.value])
const outcome = computed(() => outcomes.value[index.value])
const cards = computed(() => current.value?.cards ?? [])
const markedCount = computed(() => cards.value.filter((c) => marks[c.id] !== undefined).length)
const isOver = computed(() => index.value + 1 >= queue.value.length || credit.value <= 0)

const revealed = ref(0)
const isSettled = computed(() => !!outcome.value && revealed.value >= cards.value.length)
const shownResult = (card: DeclarationCard) =>
  outcome.value && cards.value.indexOf(card) + 1 <= revealed.value ? outcome.value.results[card.id] : undefined

const rewardTotal = computed(() =>
  outcomes.value.reduce((sum, item, i) => sum + (i === index.value && !isSettled.value ? 0 : item.reward), 0) + breachReward.value,
)

const villainCapturedCount = computed(() =>
  allVillainCases.filter((c) => deskMeta.state.capturedIds.includes(c.id)).length,
)

const sound = (kind: Parameters<typeof playDeskSound>[0]) => playDeskSound(kind, examGame.state.soundMuted)
const yen = (amount: number) => `¥${amount.toLocaleString('ja-JP')}`

// ---- timers ----
let timers: number[] = []
function later(run: () => void, ms: number) {
  timers.push(window.setTimeout(run, ms))
}
let typing = 0
function stopTimers() {
  timers.forEach((id) => window.clearTimeout(id))
  timers = []
  window.clearInterval(typing)
}
onUnmounted(stopTimers)

// ---- booth state ----
const boothRef = ref<InstanceType<typeof DeskBoothCanvas> | null>(null)
const playRef = ref<HTMLElement | null>(null)
const topRef = ref<HTMLElement | null>(null)
const mouse = reactive({ x: 0.5, y: 0.5 })
const bubble = reactive({ zh: '', ja: '', shown: 0, stressed: false, askedIdx: 0 })
const isSpeaking = computed(() => bubble.shown < Math.max(bubble.zh.length, bubble.ja.length))
const bpm = ref(74)
const mood = ref<BoothMood>('neutral')
const shake = ref(false)
const shutterSealed = ref(false)

function say(line: { zh: string; ja: string }, opts: { stressed?: boolean; askedIdx?: number } = {}) {
  window.clearInterval(typing)
  bubble.zh = line.zh
  bubble.ja = line.ja
  bubble.shown = 0
  bubble.stressed = Boolean(opts.stressed)
  bubble.askedIdx = opts.askedIdx ?? 0
  typing = window.setInterval(() => {
    bubble.shown += 2
    if (!isSpeaking.value) window.clearInterval(typing)
  }, 24)
}

function fastForwardSpeech() {
  if (!isSpeaking.value) return
  window.clearInterval(typing)
  bubble.shown = Math.max(bubble.zh.length, bubble.ja.length)
}

function onPointer(event: PointerEvent) {
  mouse.x = event.clientX / Math.max(1, window.innerWidth)
  mouse.y = event.clientY / Math.max(1, window.innerHeight)
}

// ---- probes & tools ----
const points = ref(AUDIT_PROBE_POINTS)
const asked = reactive<Record<string, { nervous: boolean; bpm: number; zh: string; ja: string }>>({})
const scanned = reactive<Record<string, boolean>>({})
const registryChecked = ref(false)
const activeHotline = ref<'110' | '220' | '330'>('110')
const radarLeft = ref(2)
const radarOpen = ref(false)
const freeAskLeft = ref(0)
const rulebookOpen = ref(false)
const activeRuleTab = ref(rulebook[0]?.id ?? 'rb-license')

const currentRulebookTab = computed(() => rulebook.find((r) => r.id === activeRuleTab.value) ?? rulebook[0])

const uvCost = computed(() => (deskMeta.state.upgrades.wideUv ? 2 : AUDIT_PROBE_COST.uv))
const canAsk = (card: DeclarationCard) =>
  !outcome.value && !asked[card.id] && scanned[card.id] === undefined && (points.value >= AUDIT_PROBE_COST.ask || freeAskLeft.value > 0)
const canRegistry = computed(() => !outcome.value && !registryChecked.value && points.value >= AUDIT_PROBE_COST.registry)
const canUv = (card: DeclarationCard) => !outcome.value && scanned[card.id] === undefined && points.value >= uvCost.value

function askCard(card: DeclarationCard, idx: number) {
  if (!canAsk(card)) return
  if (freeAskLeft.value > 0 && points.value < AUDIT_PROBE_COST.ask) {
    freeAskLeft.value -= 1
  } else {
    points.value -= AUDIT_PROBE_COST.ask
  }
  const nervous = card.intercomNervous
  const nextBpm = nervous ? 116 + Math.floor(Math.random() * 18) : 74 + Math.floor(Math.random() * 14)
  bpm.value = nextBpm
  mood.value = nervous ? 'sweating' : 'neutral'
  asked[card.id] = { nervous, bpm: nextBpm, zh: card.intercomReplyZh, ja: card.intercomReplyJa }
  say({ zh: card.intercomReplyZh, ja: card.intercomReplyJa }, { stressed: nervous, askedIdx: idx + 1 })
  sound('intercom')
  boothRef.value?.triggerEffect('interrogate')
}

function checkRegistry() {
  if (!canRegistry.value || !current.value) return
  points.value -= AUDIT_PROBE_COST.registry
  registryChecked.value = true
  activeHotline.value = '110'
  sound('dtmf')
  boothRef.value?.triggerEffect('phone')
}

function scanCard(card: DeclarationCard) {
  if (!canUv(card)) return
  points.value -= uvCost.value
  scanned[card.id] = card.lawful
  marks[card.id] = card.lawful
  sound('uv')
}

function useRadar() {
  if (outcome.value || radarOpen.value || radarLeft.value <= 0) return
  radarLeft.value -= 1
  radarOpen.value = true
  sound('intercom')
}

function markCard(card: DeclarationCard, lawful: boolean) {
  if (outcome.value || scanned[card.id] !== undefined) return
  marks[card.id] = lawful
  sound('circle')
}

function scrollTop() {
  void nextTick(() => {
    playRef.value?.scrollTo({ top: 0 })
    if (stage.value !== 'play') topRef.value?.scrollIntoView({ block: 'start' })
  })
}

function openCase() {
  stopTimers()
  for (const store of [marks, asked, scanned]) {
    for (const k of Object.keys(store)) delete store[k]
  }
  points.value = AUDIT_PROBE_POINTS
  registryChecked.value = false
  radarOpen.value = false
  revealed.value = 0
  shake.value = false
  shutterSealed.value = false
  mood.value = 'neutral'
  bpm.value = 72 + Math.floor(Math.random() * 10)
  if (current.value) {
    say({ zh: current.value.visitor.speechZh, ja: current.value.visitor.speechJa })
  }
  sound('bell')
  later(() => sound('paper'), 240)
  scrollTop()
}

function startShift(opts: { scope?: AuditScope; shiftId?: string }) {
  stopTimers()
  let built: DeclarationCase[]
  if (opts.shiftId) {
    const meta = shifts.find((s) => s.id === opts.shiftId)
    activeShiftLabel.value = meta
      ? { zh: meta.titleZh, ja: meta.titleJa }
      : { zh: '经典剧情逐条审核班', ja: '本編ストーリー逐条審査' }
    built = buildDeclarationAuditShift({
      shiftId: opts.shiftId,
      mix: classicMixMultiFault.value,
      capturedIds: deskMeta.state.capturedIds,
      weakTopicIds: weakTopicIds.value,
    })
  } else {
    const scope = opts.scope ?? selectedScope.value
    const pill = SCOPE_PILLS.find((p) => p.id === scope)
    activeShiftLabel.value = pill
      ? { zh: `${pill.zh} · 逐条审核班`, ja: `${pill.ja}・逐条審査` }
      : { zh: '综合智能逐条审核班', ja: '総合スマート逐条審査' }
    built = buildDeclarationAuditShift({
      scope,
      capturedIds: deskMeta.state.capturedIds,
      weakTopicIds: weakTopicIds.value,
      exclude: lastShiftIds.value,
    })
  }
  if (!built.length) {
    ElMessage.warning(t('案卷加载失败，请重试。', '案件データの読込に失敗しました。'))
    return
  }
  queue.value = built
  lastShiftIds.value = built.map((c) => c.id)
  outcomes.value = []
  index.value = 0
  credit.value = AUDIT_CREDIT
  combo.value = 0
  bestCombo.value = 0
  breachReward.value = 0
  breachState.value = 'ready'
  newlyUnlockedCount.value = 0
  radarLeft.value = deskMeta.state.upgrades.extraRadar ? 4 : 2
  freeAskLeft.value = deskMeta.state.upgrades.extraCoffee ? 2 : 0
  rulebookOpen.value = false
  stage.value = 'play'
  openCase()
}

const REDUCED_MOTION = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function recordLearningAndDossier(item: DeclarationCase, judged: AuditOutcome) {
  const at = new Date().toISOString()
  for (const card of item.cards) {
    const known = judged.results[card.id] === 'right' && scanned[card.id] === undefined
    appendTakkenDailyLog({
      itemId: card.id,
      questionId: card.sourceCaseId,
      coreTopicId: card.coreTopicId,
      kind: 'card',
      result: known ? 'correct' : scanned[card.id] !== undefined ? 'guess' : 'wrong',
      at,
    })
    examGame.recordAnswer({ examId: 'takken', correct: known, silent: true })
  }
  deskMeta.recordDifficultyOutcome(judged.perfect)

  // Unlock villain in 坏人通缉目录 when caught & arrested!
  if (judged.ending === 'busted') {
    const ownFaultCard = item.cards.find((c) => !c.lawful && c.sourceCaseId === item.id) ?? item.cards.find((c) => !c.lawful)
    const isNew = deskMeta.recordCapture(item.id, false)
    deskMeta.recordDossierCapture({
      id: item.id,
      codenameZh: item.verdictTitleZh,
      codenameJa: item.verdictTitleJa,
      nameZh: item.visitor.nameZh,
      nameJa: item.visitor.nameJa,
      roleZh: item.visitor.roleZh,
      roleJa: item.visitor.roleJa,
      avatarStyle: item.visitor.avatarStyle,
      coreTopicId: item.coreTopicId,
      lawRefZh: ownFaultCard?.lawRefZh ?? '',
      lawRefJa: ownFaultCard?.lawRefJa ?? '',
      crimeClause: ownFaultCard ? `${ownFaultCard.big}（${ownFaultCard.subJa}）` : '',
      explainZh: ownFaultCard?.explainZh ?? '',
      explainJa: ownFaultCard?.explainJa ?? '',
      capturedAt: at,
      breachStopped: false,
    })
    if (isNew) {
      newlyUnlockedCount.value += 1
      ElMessage.success(t('🔓 坏人通缉目录已解封！罪证档案已永久收录。', '🔓 悪徳業者ファイル解放！罪証記録を永久収録しました。'))
    }
  }
}

function settle(staked: boolean) {
  const item = current.value
  if (!item || outcome.value || markedCount.value < cards.value.length) return
  const spent = AUDIT_PROBE_POINTS - points.value
  const judged = judgeAudit(item, marks, { spent, combo: combo.value, staked })
  outcomes.value.push(judged)
  recordLearningAndDossier(item, judged)
  deskMeta.earnYen(judged.reward)
  sound('stamp')
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 960px)').matches) scrollTop()

  cards.value.forEach((card, i) => {
    later(() => {
      revealed.value = i + 1
      sound(judged.results[card.id] === 'right' ? 'blip' : 'citation')
    }, REDUCED_MOTION ? 0 : 380 * (i + 1))
  })
  later(() => finishCase(judged), REDUCED_MOTION ? 0 : 380 * (cards.value.length + 1))
}

function finishCase(judged: AuditOutcome) {
  combo.value = judged.perfect ? combo.value + 1 : 0
  bestCombo.value = Math.max(bestCombo.value, combo.value)
  if (judged.losesCredit) {
    credit.value -= 1
    shake.value = true
    later(() => { shake.value = false }, 280)
  }
  const gain = judged.reward ? `+${yen(judged.reward)}` : ''
  const loss = judged.losesCredit ? 'CREDIT -1' : gain
  say(FAREWELL[judged.ending], { stressed: judged.ending !== 'cleared' })

  if (judged.ending === 'busted') {
    mood.value = 'busted'
    bpm.value = 152
    boothRef.value?.triggerEffect('catch-ok', `CUFFED! ${gain}`)
    sound('siren')
    later(() => sound('handcuff'), 520)
    later(() => {
      sound('slam-shutter')
      shutterSealed.value = true
    }, 1920)
  } else if (judged.ending === 'cleared') {
    mood.value = 'happy'
    boothRef.value?.triggerEffect('approve-ok', gain)
    sound('catch')
  } else {
    mood.value = judged.ending === 'escaped' ? 'smug' : 'offended'
    boothRef.value?.triggerEffect(judged.ending === 'escaped' ? 'missed-fake' : 'false-reject', loss)
    sound('citation')
  }
}

function nextVisitor() {
  if (!isSettled.value) return
  if (isOver.value) {
    stopTimers()
    stage.value = 'summary'
    sound('printer')
    scrollTop()
    return
  }
  index.value += 1
  openCase()
}

function leaveShift() {
  stopTimers()
  stage.value = 'lobby'
  scrollTop()
}

function purchaseUpgrade(id: DeskUpgradeId) {
  const ok = deskMeta.buyUpgrade(id)
  if (ok) {
    sound('catch')
    ElMessage.success(t('装备已永久升级并生效！', '装備の強化が完了しました！'))
  }
}

function drillTopic(coreTopicId: string) {
  void router.push({ path: '/tools/takken', query: { coreTopic: coreTopicId } })
}

function resultLabel(card: DeclarationCard): string {
  const res = shownResult(card)
  if (res === 'right') return card.lawful ? t('判断正确 · 适法', '正しい判断・適法') : t('查出违规', '違反を摘発')
  return res === 'missed' ? t('漏查 · 实为违规', '見落とし・実態は違反') : t('误判 · 实为适法', '誤認・実態は適法')
}

const ENDING_TEXT = computed<Record<AuditEnding, string>>(() => ({
  busted: t('全部查出，警官当场押走', 'すべて摘発・警官が連行'),
  cleared: t('全部适法，礼貌放行', 'すべて適法・正常承認'),
  escaped: t('漏掉违规条款，嫌犯溜走了', '違反を見落とし、逃げられた'),
  offended: t('冤枉适法条款，遭到投诉', '適法条項を誤却下・苦情発生'),
}))

const bonusSummary = computed(() => {
  const j = outcome.value
  if (!j) return ''
  return [
    j.ironEye && t('铁眼 +50%', '鉄の眼 +50%'),
    j.perfect && combo.value >= 2 && t(`连击 ×${combo.value}`, `コンボ ×${combo.value}`),
    j.losesCredit && t('信用 −1', '信用 −1'),
  ].filter(Boolean).join(' · ')
})

const report = computed(() => {
  const judged = outcomes.value.map((item, i) => ({ item, audit: queue.value[i]! }))
  const right = judged.reduce((sum, { item }) => sum + item.right, 0)
  const total = queue.value.length * AUDIT_CLAUSE_COUNT
  const mistakes = judged.flatMap(({ item, audit }) =>
    audit.cards
      .filter((card) => item.results[card.id] !== 'right')
      .map((card) => ({ card, audit, missed: item.results[card.id] === 'missed' })),
  )
  return {
    right,
    total,
    rank: auditRank(right, total),
    ironEyes: judged.filter(({ item }) => item.ironEye).length,
    mistakes,
    early: outcomes.value.length < queue.value.length,
  }
})

// ---- A/S-rank 3D Checkpoint Finale ----
const breachState = ref<'ready' | 'running' | 'done'>('ready')
const finaleSuspectCase = computed(() => {
  const idx = outcomes.value.map((item) => item.ending).lastIndexOf('busted')
  return idx >= 0 ? queue.value[idx] : undefined
})
const finaleOpen = computed(() => ['S', 'A'].includes(report.value.rank) && !!finaleSuspectCase.value && breachState.value !== 'done')
const BREACH_REWARD = 30000

function onBreachResolved({ success }: { success: boolean }) {
  breachState.value = 'done'
  if (!success) return
  breachReward.value = BREACH_REWARD
  deskMeta.earnYen(BREACH_REWARD)
  sound('handcuff')
  ElMessage.success(t('检查站压轴拦截成功！额外入账 +¥30,000！', '最終検問の迎撃に成功！ボーナス +¥30,000 獲得！'))
}
</script>

<template>
  <div class="page-surface tk-page">
    <!-- LOBBY & SUMMARY SHELL -->
    <section v-if="stage !== 'play'" class="section">
      <div class="container takken-shell desk-shell">
        <TakkenSubnav />
        <div ref="topRef" class="audit-top" />

        <!-- LOBBY -->
        <section v-if="stage === 'lobby'" class="desk-booth unified-lobby">
          <div class="desk-lobby-top-row">
            <div>
              <span class="desk-demo-pill">{{ t('宅建签约检问所 · NIGHT SHIFT', '宅建 契約検問所・NIGHT SHIFT') }}</span>
              <h1>{{ t('签约检问所：逐条多雷审核', '契約検問所：逐条マルチ監査') }}</h1>
            </div>
            <div class="desk-bank-chips">
              <span class="desk-stat-pill money">{{ yen(deskMeta.state.bankYen) }}</span>
              <span class="desk-stat-pill">{{ t(`坏人解封 ${villainCapturedCount}/${allVillainCases.length}`, `検挙図鑑 ${villainCapturedCount}/${allVillainCases.length}`) }}</span>
            </div>
          </div>

          <!-- 3 CLEAN LOBBY TABS -->
          <div class="desk-lobby-tabs" role="tablist">
            <button type="button" :class="{ active: lobbyTab === 'shifts' }" @click="lobbyTab = 'shifts'">
              {{ t('今夜执勤', '今夜のシフト') }}
            </button>
            <button type="button" :class="{ active: lobbyTab === 'armory' }" @click="lobbyTab = 'armory'">
              {{ t('检问台装备室', '検問装備室') }}
            </button>
            <button type="button" :class="{ active: lobbyTab === 'gallery' }" @click="lobbyTab = 'gallery'">
              {{ t(`坏人通缉目录 (${villainCapturedCount}/${allVillainCases.length})`, `悪徳業者ファイル (${villainCapturedCount}/${allVillainCases.length})`) }}
            </button>
          </div>

          <!-- TAB 1: UNIFIED RANDOM AUDIT CONSOLE + CLASSIC DRAWER -->
          <template v-if="lobbyTab === 'shifts'">
            <section class="desk-adaptive-console">
              <div class="desk-adaptive-head">
                <div>
                  <span
                    class="desk-diff-tag"
                    :class="adaptiveDiff.level >= 3 ? 'nightmare' : adaptiveDiff.level === 2 ? 'veteran' : 'rookie'"
                  >
                    {{ t(adaptiveDiff.labelZh, adaptiveDiff.labelJa) }}
                  </span>
                  <h2>{{ t('90 案精制申报短卡 · 0～3 处多雷逐条审核', '全90件 精選申告カード・0〜3か所マルチ違反監査') }}</h2>
                  <p>
                    {{ t('每案 4 张真实申报短卡（零大段考卷原题），可能有 0～3 处违规！逐条盖「适法 / 违规」，善用 3 点查证（盘问 1 / 底档 2 / UV 3）与「铁眼 +50% / 赌警徽 ×2」，评级 A 以上解锁 3D 检查站压轴战。', '1件4枚の申告カード（過去問長文なし）に0〜3か所の違反が潜む！全条に「適法／違反」を押印し、調査3点（尋問1・台帳2・UV3）と「鉄の眼+50%／バッジ賭け×2」で勝負。ランクA以上で3D最終迎撃戦が解放。') }}
                  </p>
                </div>
                <div class="desk-diff-meter">
                  <div class="desk-diff-meter-head">
                    <span>{{ t('警戒等级', '警戒レベル') }}</span>
                    <strong>LV.{{ adaptiveDiff.level }}</strong>
                  </div>
                  <div class="desk-diff-track">
                    <div class="desk-diff-fill" :class="`lv-${adaptiveDiff.level}`" :style="{ width: `${deskMeta.state.difficultyRating}%` }" />
                  </div>
                  <span class="desk-diff-sub">
                    {{
                      recentAccPct !== null
                        ? t(`近 12 案全对率 ${recentAccPct}% · 模考弱项自动加权`, `直近12件全問正解率 ${recentAccPct}%・模試弱点を優先`)
                        : t('已接入 90 案精制双语申报单与模考弱项画像', '全90件の日中併記カード＋模試弱点プロファイル連動')
                    }}
                  </span>
                </div>
              </div>

              <!-- 6 COMPACT SCOPE PILLS -->
              <div class="desk-scope-row">
                <span class="desk-scope-label">{{ t('出勤范围：', '出題範囲：') }}</span>
                <div class="desk-scope-pills" role="radiogroup">
                  <button
                    v-for="pill in SCOPE_PILLS"
                    :key="pill.id"
                    type="button"
                    class="desk-scope-pill"
                    :class="{ active: selectedScope === pill.id }"
                    @click="selectedScope = pill.id"
                  >
                    {{ t(pill.zh, pill.ja) }}
                  </button>
                </div>
              </div>

              <div class="desk-adaptive-foot">
                <button
                  type="button"
                  class="desk-stamp-btn reject desk-primary-launch"
                  @click="startShift({ scope: selectedScope })"
                >
                  <el-icon><Bell /></el-icon>
                  <span>
                    <strong>{{ t(`开启今夜逐条审核班（${AUDIT_CASE_COUNT} 位访客）`, `今夜の逐条審査シフト開始（${AUDIT_CASE_COUNT}名）`) }}</strong>
                    <small>{{ t('全对 ¥60,000 · 铁眼 +50% · 赌警徽 ×2 · 同步复习与坏人目录', '全問正解 ¥60,000・鉄の眼+50%・バッジ×2・復習＆図鑑連動') }}</small>
                  </span>
                </button>
              </div>
            </section>

            <!-- COLLAPSED CLASSIC 15 SHIFTS DRAWER -->
            <div class="desk-classic-drawer">
              <button
                type="button"
                class="desk-classic-toggle"
                @click="showClassicShifts = !showClassicShifts"
              >
                <span>{{ t(`📁 经典手写剧情班（NIGHT 01～${String(shifts.length).padStart(2, '0')} · 共 ${allRawCases.length} 案）`, `📁 本編ストーリーシフト（NIGHT 01〜${String(shifts.length).padStart(2, '0')}・全${allRawCases.length}件）`) }}</span>
                <span>{{ showClassicShifts ? t('收起 ▲', '閉じる ▲') : t('展开选择 ▼', '開く ▼') }}</span>
              </button>
              <template v-if="showClassicShifts">
                <label class="desk-mode-toggle unified-mix-toggle">
                  <input v-model="classicMixMultiFault" type="checkbox">
                  <span>{{ t('经典班也开启「0～3 处多雷混装」（不勾则保持原班每案 0 或 1 处违规）', '本編シフトでも「0〜3か所マルチ混装」を有効化（オフで元の0〜1か所構成）') }}</span>
                </label>
                <div class="desk-shift-grid four-cols">
                  <article
                    v-for="shift in shifts"
                    :key="shift.id"
                    class="desk-shift-card"
                    :class="`diff-${shift.difficulty}`"
                  >
                    <div class="desk-shift-meta-row">
                      <span class="desk-shift-day">NIGHT {{ String(shift.dayNumber).padStart(2, '0') }}</span>
                    </div>
                    <h2>{{ t(shift.titleZh, shift.titleJa) }}</h2>
                    <p>{{ t(shift.briefZh, shift.briefJa) }}</p>
                    <button
                      type="button"
                      class="desk-stamp-btn"
                      :class="shift.difficulty === 'nightmare' ? 'reject' : 'approve'"
                      @click="startShift({ shiftId: shift.id })"
                    >
                      <el-icon><Bell /></el-icon>
                      <span>
                        <strong>{{ t('进入此班（6 案）', '開始（6名）') }}</strong>
                        <small>{{ classicMixMultiFault ? t('多雷混装 · 逐条审核', 'マルチ混装・逐条審査') : t('原班剧情 · 逐条审核', '本編構成・逐条審査') }}</small>
                      </span>
                    </button>
                  </article>
                </div>
              </template>
            </div>
          </template>

          <!-- TAB 2: ARMORY UPGRADES -->
          <div v-else-if="lobbyTab === 'armory'" class="desk-armory-grid">
            <article
              v-for="up in DESK_UPGRADES"
              :key="up.id"
              class="desk-armory-card"
              :class="{ owned: deskMeta.state.upgrades[up.id] }"
            >
              <div class="desk-shift-meta-row">
                <span class="desk-diff-tag rookie">{{ t(up.badgeZh, up.badgeJa) }}</span>
                <strong class="desk-armory-price">
                  {{ deskMeta.state.upgrades[up.id] ? t('已装备', '装備済') : yen(up.cost) }}
                </strong>
              </div>
              <h3>{{ t(up.titleZh, up.titleJa) }}</h3>
              <p>
                {{
                  up.id === 'wideUv'
                    ? t('UV 验明消耗由 3 点查证降至 2 点，轻松搭配盘问锁定暗雷！', 'UV判定の消費が3点→2点に軽減され、尋問と併用可能に！')
                    : up.id === 'extraCoffee'
                      ? t('每班额外获得 2 次「免点数盘问」，不耗查证点也能看嫌犯反应！', '1シフトあたり消費0の尋問を2回追加、調査点を節約可能！')
                      : t(up.descZh, up.descJa)
                }}
              </p>
              <button
                type="button"
                class="desk-stamp-btn"
                :class="deskMeta.state.upgrades[up.id] ? 'approve' : 'reject'"
                :disabled="deskMeta.state.upgrades[up.id] || deskMeta.state.bankYen < up.cost"
                @click="purchaseUpgrade(up.id)"
              >
                <strong>
                  {{
                    deskMeta.state.upgrades[up.id]
                      ? t('✓ 已永久生效', '✓ 装備完了')
                      : deskMeta.state.bankYen >= up.cost
                        ? t('立即花佣金解锁', '資金で購入・装備')
                        : t('佣金不足（执勤赚取）', '資金不足')
                  }}
                </strong>
              </button>
            </article>
          </div>

          <!-- TAB 3: REDACTED VILLAIN DIRECTORY -->
          <div v-else class="desk-gallery-wrap">
            <div class="desk-gallery-toolbar">
              <div>
                <span class="desk-diff-tag nightmare">{{ t('机密黑名单 · 查获押走后永久解封', '極秘ブラックリスト・検挙連行で永久解放') }}</span>
                <h2>{{ t(`坏人通缉目录：已解封 ${villainCapturedCount} / ${allVillainCases.length}`, `悪徳業者ファイル：解放済 ${villainCapturedCount} / ${allVillainCases.length}`) }}</h2>
                <p>
                  {{ t('所有尚未在检问台全部查出违规并押走的坏人，均以黑影隐藏身份与法条；点击右侧「追缉未捕坏人」优先派出未解封目标！', '検問ブースで違反をすべて摘発・連行する前の悪徳業者はシルエット＆黒塗りで秘匿。右の「未検挙を追跡」で未解放ターゲットを優先出題！') }}
                </p>
              </div>
              <div class="desk-gallery-actions">
                <button
                  type="button"
                  class="desk-stamp-btn reject"
                  @click="startShift({ scope: 'wanted' })"
                >
                  <el-icon><Bell /></el-icon>
                  <span>
                    <strong>{{ t('追缉未捕坏人（6 名）', '未検挙を追跡（6名）') }}</strong>
                    <small>{{ t('优先派出黑影目标', '未解放ターゲット優先') }}</small>
                  </span>
                </button>
              </div>
            </div>

            <div class="desk-gallery-grid">
              <article
                v-for="(item, idx) in allVillainCases"
                :key="item.id"
                class="desk-gallery-card"
                :class="{ locked: !deskMeta.state.capturedIds.includes(item.id) }"
              >
                <div class="desk-gallery-portrait">
                  <img
                    :src="PORTRAIT_MAP[item.visitor.avatarStyle] || PORTRAIT_MAP['suit-dark']"
                    :alt="deskMeta.state.capturedIds.includes(item.id) ? item.visitor.nameJa : 'CLASSIFIED'"
                  >
                  <div v-if="!deskMeta.state.capturedIds.includes(item.id)" class="desk-classified-veil" aria-hidden="true">
                    <span class="desk-classified-q">?</span>
                    <span class="desk-classified-tag">CLASSIFIED</span>
                  </div>
                  <span v-if="deskMeta.state.capturedIds.includes(item.id)" class="desk-gallery-stamp">
                    {{ t('已押解', '検挙済') }}
                  </span>
                  <span v-else class="desk-gallery-stamp unknown">
                    #{{ String(idx + 1).padStart(2, '0') }} · {{ t('未解封', '未判明') }}
                  </span>
                </div>
                <div class="desk-gallery-body">
                  <template v-if="deskMeta.state.capturedIds.includes(item.id)">
                    <strong>{{ both({ zh: item.visitor.nameZh, ja: item.visitor.nameJa }) }}</strong>
                    <span class="desk-gallery-role">{{ both({ zh: item.visitor.roleZh, ja: item.visitor.roleJa }) }}</span>
                    <span class="desk-gallery-law">{{ both({ zh: item.lawRefZh, ja: item.lawRefJa }) }}</span>
                    <p>{{ both({ zh: item.explainZh, ja: item.explainJa }) }}</p>
                    <button type="button" class="desk-mini-dark" @click="drillTopic(item.coreTopicId)">
                      {{ t('去刷同考点真题 →', '同論点を演習 →') }}
                    </button>
                  </template>
                  <template v-else>
                    <span class="desk-redacted-bar">{{ t(`机密对象 #${String(idx + 1).padStart(2, '0')}`, `極秘対象 #${String(idx + 1).padStart(2, '0')}`) }}</span>
                    <strong class="desk-redacted-name">████ ████</strong>
                    <span class="desk-gallery-law redacted">{{ t('[ 罪证未查明 · 档案未解封 ]', '[ 罪証未判明・ファイル未解放 ]') }}</span>
                    <p class="desk-gallery-hint">
                      {{ t('在逐条审核班中全部查出该嫌犯违规条款并由警官押走后解封真容与法条卷宗。', '逐条審査シフトで違反をすべて摘発・連行すると真の姿と法条ファイルが解放されます。') }}
                    </p>
                  </template>
                </div>
              </article>
            </div>
          </div>
        </section>

        <!-- SUMMARY REPORT -->
        <section v-else class="desk-booth">
          <div class="desk-report-paper">
            <div class="desk-report-head">
              <div>
                <span class="desk-demo-pill">{{ t(activeShiftLabel.zh, activeShiftLabel.ja) }}</span>
                <h1>{{ t('夜班逐条审核 · 考核日报', '夜勤逐条審査・査定日報') }}</h1>
                <p v-if="report.early" class="audit-early">
                  {{ t(`信用耗尽，第 ${outcomes.length} 位访客后提前收班。未审条款不计入正确。`, `信用ゼロにより${outcomes.length}人目で業務終了。未審査条項は正解に含まれません。`) }}
                </p>
              </div>
              <div class="desk-rank-seal" :class="`rank-${report.rank}`">
                <span>RANK</span>
                <strong>{{ report.rank }}</strong>
              </div>
            </div>

            <!-- A/S-RANK 3D CHECKPOINT FINALE BANNER -->
            <div v-if="finaleOpen && finaleSuspectCase" class="audit-finale">
              <div>
                <strong>
                  {{ t(`${finaleSuspectCase.visitor.nameZh} 挣脱押解，正强行冲撞第 04 关门！`, `${finaleSuspectCase.visitor.nameJa}が連行を振り切り、第04関門を強行突破中！`) }}
                </strong>
                <span>
                  {{ t(`本班评级 ${report.rank} 专属压轴 3D 拦截战，成功制服额外奖励 +${yen(BREACH_REWARD)}`, `ランク${report.rank}限定の3D最終迎撃戦！制圧成功で +${yen(BREACH_REWARD)}`) }}
                </span>
              </div>
              <button type="button" class="desk-stamp-btn reject" @click="breachState = 'running'">
                <strong>{{ t('上岗 3D 拦截', '3D迎撃へ出動') }}</strong>
              </button>
            </div>
            <div v-else-if="breachState === 'done'" class="audit-finale" :class="{ won: breachReward > 0 }">
              <strong>
                {{
                  breachReward > 0
                    ? t(`压轴 3D 拦截成功！额外入账 +${yen(breachReward)}`, `最終3D迎撃に成功！+${yen(breachReward)} 獲得`)
                    : t('嫌犯已由防爆闸隔断，本次无额外赏金', '防爆ゲートで遮断完了（追加報酬なし）')
                }}
              </strong>
            </div>

            <div class="desk-report-metrics audit-metrics">
              <div><strong>{{ report.right }} / {{ report.total }}</strong><span>{{ t('判对申报条数', '正解した条項') }}</span></div>
              <div><strong>{{ report.ironEyes }}</strong><span>{{ t('铁眼全对', '鉄の眼') }}</span></div>
              <div><strong>×{{ bestCombo }}</strong><span>{{ t('最高连击', '最大コンボ') }}</span></div>
              <div><strong>{{ yen(rewardTotal) }}</strong><span>{{ t('本班净入账', 'シフト収益') }}</span></div>
            </div>

            <div v-if="newlyUnlockedCount > 0" class="unified-unlock-banner">
              🔓 {{ t(`本班新解封 ${newlyUnlockedCount} 名坏人通缉档案！可返回大厅「坏人通缉目录」查阅。`, `今回新たに ${newlyUnlockedCount} 名の悪徳業者ファイルを解放！ロビーの図鑑で確認できます。`) }}
            </div>

            <div v-if="report.mistakes.length" class="desk-report-missed">
              <h3>{{ t(`本班判错的申报条（${report.mistakes.length}）`, `誤った申告条項（${report.mistakes.length}）`) }}</h3>
              <div v-for="m in report.mistakes" :key="`${m.audit.id}-${m.card.id}`" class="desk-missed-row">
                <div>
                  <strong>
                    {{ m.missed ? t('漏查（实为违规）', '見落とし（違反）') : t('误判（实为适法）', '誤認（適法）') }}
                    · {{ both({ zh: m.card.lawRefZh, ja: m.card.lawRefJa }) }}
                  </strong>
                  <p>
                    <strong>{{ showJa ? m.card.big : m.card.bigZh }}</strong>
                    — {{ both({ zh: m.card.explainZh, ja: m.card.explainJa }) }}
                  </p>
                </div>
                <button type="button" class="tk-primary tk-sm" @click="drillTopic(m.card.coreTopicId)">
                  {{ t('去刷同考点真题', '同論点を演習') }}
                </button>
              </div>
            </div>

            <div class="desk-report-actions">
              <button type="button" class="desk-stamp-btn approve" @click="startShift({ scope: selectedScope })">
                <el-icon><RefreshRight /></el-icon>
                <strong>{{ t('再来一班（换新访客与新组合）', 'もう1シフト（別の来客・構成）') }}</strong>
              </button>
              <button type="button" class="desk-ghost-btn dark" @click="leaveShift">
                {{ t('返回检问所大厅', 'ロビーへ戻る') }}
              </button>
            </div>
          </div>
        </section>
      </div>
    </section>

    <!-- ACTIVE UNIFIED PLAY STAGE -->
    <div
      v-else-if="current"
      ref="playRef"
      class="noir-fullscreen unified-play"
      :class="{ shake, 'alarm-mode': isSettled && outcome?.losesCredit }"
      @pointermove="onPointer"
    >
      <!-- STICKY TOP STATUS BAR (NEVER SCROLLS AWAY!) -->
      <header class="noir-topbar unified-sticky-topbar">
        <div class="noir-top-left">
          <button type="button" class="desk-mini-dark" @click="leaveShift">← {{ t('退出', '終了') }}</button>
          <span class="tac-shift-title">{{ t(activeShiftLabel.zh, activeShiftLabel.ja) }}</span>
          <span class="tac-case-index">{{ String(index + 1).padStart(2, '0') }} / {{ String(queue.length).padStart(2, '0') }}</span>
          <span v-if="combo >= 2" class="desk-combo-pill">COMBO ×{{ combo }}</span>
        </div>
        <div class="noir-top-right">
          <div class="tac-hud-metric" :class="{ low: credit <= 1 }">
            <span class="tac-metric-label">{{ t('信用', '信用') }}</span>
            <div class="tac-seg-bar" aria-hidden="true">
              <span v-for="n in AUDIT_CREDIT" :key="n" class="tac-seg" :class="{ filled: n <= credit, cyan: credit > 1, crimson: credit <= 1 }" />
            </div>
            <span class="tac-metric-val">{{ credit }}/{{ AUDIT_CREDIT }}</span>
          </div>
          <span class="desk-stat-pill money">{{ yen(rewardTotal) }}</span>
          <div class="tk-lang-switch tk-lang-compact noir-lang" role="group" :aria-label="t('刷题语言模式', '表示言語モード')">
            <button
              v-for="item in LANG_MODES"
              :key="item.value"
              type="button"
              :class="{ active: displayMode === item.value }"
              @click="setDisplayMode(item.value)"
            >
              {{ item.label }}
            </button>
          </div>
          <button type="button" class="desk-mini-dark" @click="rulebookOpen = !rulebookOpen">
            <el-icon><Reading /></el-icon> {{ t('速查卡', '早見') }}
          </button>
          <button type="button" class="desk-mini-dark" @click="examGame.toggleMute()">
            {{ examGame.state.soundMuted ? t('静音', '消音') : t('音效', '音声') }}
          </button>
        </div>
      </header>

      <div class="noir-cockpit unified-cockpit">
        <!-- LEFT COLUMN: BOOTH + LIVE INVESTIGATIVE CONSOLE (NO EMPTY VOID!) -->
        <section class="noir-left unified-left">
          <div class="desk-canvas-wrap cinema-stage" :class="{ locked: shutterSealed }">
            <DeskBoothCanvas
              ref="boothRef"
              :visitor-key="`${current.id}-${index}`"
              :avatar-style="current.visitor.avatarStyle"
              :mood="mood"
              :is-fake="false"
              :shift-clock="current.clock"
              :bpm="bpm"
              :is-speaking="isSpeaking"
              :uv-active="false"
              :mouse-norm-x="mouse.x"
              :mouse-norm-y="mouse.y"
              :siren-active="isSettled && outcome?.losesCredit"
              :lockdown-active="isSettled && outcome?.ending === 'busted'"
            />

            <div class="tac-case-card">
              <div class="tac-case-kicker">
                <span>CASE {{ String(index + 1).padStart(2, '0') }}</span>
                <span>/</span>
                <span>{{ current.clock }}</span>
              </div>
              <strong>{{ both({ zh: current.visitor.nameZh, ja: current.visitor.nameJa }) }}</strong>
              <span class="tac-case-role">{{ both({ zh: current.visitor.roleZh, ja: current.visitor.roleJa }) }}</span>
            </div>

            <!-- SPEECH BUBBLE: HIDES ON SHUTTER SEAL, TUCKS COMPACTLY DURING ARREST SO IT NEVER COVERS OFFICERS OR LOCKED! -->
            <div
              v-if="!shutterSealed"
              class="cinema-speech-anchor"
              :class="{ 'arrest-tuck': isSettled && outcome?.ending === 'busted' }"
              @click="fastForwardSpeech"
            >
              <div v-if="bubble.askedIdx && !isSettled" class="cinema-officer-prompt">
                <span class="cinema-prompt-who">{{ t('你', '審査官') }}</span>
                <span>{{ both({ zh: `第 ${bubble.askedIdx} 条申报，请再确认一下。`, ja: `第${bubble.askedIdx}条の申告内容を確認します。` }) }}</span>
              </div>
              <div class="cinema-speech-bubble" :class="{ stressed: bubble.stressed }" role="status">
                <div class="cinema-bubble-head">
                  <span class="tac-wave-icon" :class="{ active: isSpeaking }" aria-hidden="true"><i /><i /><i /></span>
                  <strong>{{ both({ zh: current.visitor.nameZh, ja: current.visitor.nameJa }) }}</strong>
                </div>
                <p v-if="showJa" class="cinema-bubble-ja" lang="ja">{{ bubble.ja.slice(0, bubble.shown) }}</p>
                <p v-if="showZh" class="cinema-bubble-zh">{{ bubble.zh.slice(0, bubble.shown) }}</p>
              </div>
            </div>
          </div>

          <!-- LIVE INVESTIGATIVE CONSOLE (FILLS SPACE BELOW BOOTH WITH USEFUL TELEMETRY & BUREAU LEDGER!) -->
          <div class="unified-console-card">
            <div class="unified-console-row">
              <span class="unified-subject-pill">{{ categoryLabel(current.category) }}</span>
              <span class="audit-points" :aria-label="t(`查证点数 ${points}`, `調査点 ${points}`)">
                {{ t('查证点', '調査点') }}
                <i v-for="n in AUDIT_PROBE_POINTS" :key="n" :class="{ on: n <= points }" aria-hidden="true" />
                <b>{{ points }}/{{ AUDIT_PROBE_POINTS }}</b>
              </span>
              <span class="unified-ironeye-pill" :class="{ active: points === AUDIT_PROBE_POINTS }">
                {{ points === AUDIT_PROBE_POINTS ? t('👁 铁眼 +50% 待命中', '👁 鉄の眼 +50% 維持') : t('已动用查证', '調査済') }}
              </span>
            </div>

            <div class="unified-console-actions">
              <button
                type="button"
                class="unified-bureau-btn"
                :disabled="!canRegistry"
                @click="checkRegistry"
              >
                📞 {{ t('官方底档照会（查违规总数 + 110/220/330）', '公式台帳照会（違反数＋110/220/330）') }}
                <i>{{ AUDIT_PROBE_COST.registry }}</i>
              </button>
              <button
                type="button"
                class="unified-radar-btn"
                :disabled="!!outcome || radarOpen || radarLeft <= 0"
                @click="useRadar"
              >
                📡 {{ t(`法条雷达 ×${radarLeft}`, `法条レーダー ×${radarLeft}`) }}
              </button>
            </div>

            <!-- RADAR HINT STRIP -->
            <div v-if="radarOpen" class="unified-radar-box">
              <strong>RADAR //</strong>
              <span>{{ both({ zh: current.radarHintZh, ja: current.radarHintJa }) }}</span>
            </div>

            <!-- BUREAU REGISTRY RESULT -->
            <div v-if="registryChecked" class="unified-registry-box">
              <div class="unified-registry-head">
                <strong class="unified-violation-count">
                  {{ t(`底档回传：本案 4 条中共有 ${current.violations} 处违规`, `台帳照会：本件4条のうち違反は ${current.violations} か所`) }}
                </strong>
                <div class="unified-hotline-tabs">
                  <button
                    v-for="code in (['110', '220', '330'] as const)"
                    :key="code"
                    type="button"
                    :class="{ active: activeHotline === code }"
                    @click="activeHotline = code"
                  >
                    {{ code }}
                  </button>
                </div>
              </div>
              <p v-if="showJa" lang="ja">{{ current.phoneChecks[activeHotline].ja }}</p>
              <p v-if="showZh" class="zh">{{ current.phoneChecks[activeHotline].zh }}</p>
            </div>
            <p v-else class="unified-console-hint">
              {{
                freeAskLeft > 0
                  ? t(`提示：可直接在右侧短卡点「盘问(1) / UV(${uvCost})」，当前含免费盘问 ×${freeAskLeft}。不查全对拿铁眼 +50%！`, `ヒント：右カードで「尋問(1)／UV(${uvCost})」可（無料尋問 ×${freeAskLeft}）。無調査全問正解で鉄の眼 +50%！`)
                  : t(`提示：可在右侧每条申报卡点「盘问(1)」看反应或「UV(${uvCost})」直接验真；一点不查全对触发「铁眼 +50%」！`, `ヒント：右の申告カードで「尋問(1)」や「UV(${uvCost})」が使用可能。無調査で全問正解すると「鉄の眼 +50%」！`)
              }}
            </p>
          </div>

          <!-- POST-VERDICT RESULT BAR -->
          <div
            v-if="isSettled && outcome"
            class="audit-verdict"
            :class="outcome.losesCredit ? 'bad' : outcome.perfect ? 'good' : 'half'"
            role="status"
          >
            <strong>{{ ENDING_TEXT[outcome.ending] }}</strong>
            <span>
              {{ t(`判对 ${outcome.right} / 4`, `正解 ${outcome.right} / 4`) }}
              <template v-if="bonusSummary"> · {{ bonusSummary }}</template>
            </span>
            <b>{{ outcome.reward ? `+${yen(outcome.reward)}` : '¥0' }}</b>
          </div>
        </section>

        <!-- RIGHT COLUMN: COMPACT 2x2 DECLARATION CARD GRID (ALL 4 CARDS SCANNABLE AT ONCE!) -->
        <section class="noir-right unified-right">
          <div class="unified-cards-grid">
            <article
              v-for="(card, cardIdx) in cards"
              :key="card.id"
              class="decl-card"
              :class="[
                shownResult(card) ? (shownResult(card) === 'right' ? 'right' : 'wrong') : '',
                {
                  waiting: outcome && !shownResult(card),
                  markedOk: !outcome && marks[card.id] === true,
                  markedNg: !outcome && marks[card.id] === false,
                },
              ]"
            >
              <header class="decl-card-head">
                <span class="decl-card-num">
                  <span class="decl-icon" aria-hidden="true">{{ card.icon }}</span>
                  {{ t(`第 ${cardIdx + 1} 条`, `第${cardIdx + 1}条`) }} · {{ both({ zh: card.tagZh, ja: card.tagJa }) }}
                </span>
                <div v-if="!outcome" class="decl-card-probes">
                  <button
                    type="button"
                    class="audit-probe"
                    :disabled="!canAsk(card)"
                    @click="askCard(card, cardIdx)"
                  >
                    {{ t('盘问', '尋問') }}<i>{{ AUDIT_PROBE_COST.ask }}</i>
                  </button>
                  <button
                    type="button"
                    class="audit-probe uv"
                    :disabled="!canUv(card)"
                    @click="scanCard(card)"
                  >
                    UV<i>{{ uvCost }}</i>
                  </button>
                </div>
              </header>

              <!-- SCANNABLE BILINGUAL DECLARATION HEADLINE & FACT -->
              <div class="decl-card-body">
                <strong v-if="showJa" class="decl-big" lang="ja">{{ card.big }}</strong>
                <strong v-if="showZh && (!showJa || card.bigZh !== card.big)" class="decl-big zh">{{ card.bigZh }}</strong>
                <p v-if="showJa" class="decl-sub" lang="ja">{{ card.subJa }}</p>
                <p v-if="showZh && (!showJa || card.subZh !== card.subJa)" class="decl-sub zh">{{ card.subZh }}</p>
              </div>

              <!-- INTERCOM REACTION CLUE -->
              <div v-if="asked[card.id]" class="audit-tell" :class="{ nervous: asked[card.id]!.nervous }">
                <b>♥ {{ asked[card.id]!.bpm }}</b>
                {{ asked[card.id]!.nervous ? t('神色慌张', '動揺') : t('神色如常', '平静') }}：
                {{ both({ zh: asked[card.id]!.zh, ja: asked[card.id]!.ja }) }}
              </div>

              <!-- UV FORENSIC INK REVEAL -->
              <div v-if="scanned[card.id] !== undefined" class="audit-tell uv">
                <strong>{{ scanned[card.id] ? t('UV 验明：适法', 'UV判定：適法') : t('UV 验明：违规', 'UV判定：違反') }}</strong>
                <span> · {{ both({ zh: card.uvHintZh, ja: card.uvHintJa }) }}</span>
              </div>

              <!-- DUAL-STATE TACTILE STAMPS -->
              <div class="audit-stamps">
                <button
                  type="button"
                  class="ok"
                  :class="{ on: marks[card.id] === true }"
                  :aria-pressed="marks[card.id] === true"
                  :disabled="!!outcome || scanned[card.id] !== undefined"
                  @click="markCard(card, true)"
                >
                  <el-icon aria-hidden="true"><Check /></el-icon>{{ t('适法', '適法') }}
                </button>
                <button
                  type="button"
                  class="ng"
                  :class="{ on: marks[card.id] === false }"
                  :aria-pressed="marks[card.id] === false"
                  :disabled="!!outcome || scanned[card.id] !== undefined"
                  @click="markCard(card, false)"
                >
                  <el-icon aria-hidden="true"><Close /></el-icon>{{ t('违规', '違反') }}
                </button>
              </div>

              <!-- POST-VERDICT LAW REVEAL & EXPLANATION -->
              <details v-if="shownResult(card)" class="audit-explain" :open="shownResult(card) !== 'right'">
                <summary>{{ resultLabel(card) }}</summary>
                <div class="decl-explain-body">
                  <span class="decl-law-badge">{{ both({ zh: card.lawRefZh, ja: card.lawRefJa }) }}</span>
                  <p v-if="showJa" lang="ja">{{ card.explainJa }}</p>
                  <p v-if="showZh">{{ card.explainZh }}</p>
                </div>
              </details>
            </article>
          </div>

          <!-- CLEAN NON-OVERLAPPING BOTTOM ACTION DOCK -->
          <footer class="audit-dock unified-dock">
            <div class="audit-status">
              <span>{{ t(`已盖章 ${markedCount} / ${cards.length}`, `押印 ${markedCount} / ${cards.length}`) }}</span>
              <span class="audit-points" :aria-label="t(`查证点数 ${points}`, `調査点 ${points}`)">
                {{ t('查证', '調査') }}
                <i v-for="n in AUDIT_PROBE_POINTS" :key="n" :class="{ on: n <= points }" aria-hidden="true" />
              </span>
            </div>
            <template v-if="!outcome">
              <button
                type="button"
                class="desk-stamp-btn approve"
                :disabled="markedCount < cards.length"
                @click="settle(false)"
              >
                <strong>{{ t('盖章裁决', '裁決する') }}</strong>
              </button>
              <button
                type="button"
                class="desk-stamp-btn reject"
                :disabled="markedCount < cards.length"
                @click="settle(true)"
              >
                <strong>{{ t('赌警徽 ×2', 'バッジを賭ける ×2') }}</strong>
              </button>
            </template>
            <button
              v-else
              type="button"
              class="desk-stamp-btn approve audit-next"
              :disabled="!isSettled"
              @click="nextVisitor"
            >
              <strong>
                {{
                  !isSettled
                    ? t('逐条揭晓中...', '1条ずつ判定中...')
                    : isOver
                      ? t('查看本班考核日报', '査定日報を見る')
                      : t('下一位访客', '次の来客へ')
                }}
              </strong>
              <el-icon v-if="isSettled" aria-hidden="true"><ArrowRight /></el-icon>
            </button>
          </footer>
        </section>
      </div>

      <!-- FLOATING RULEBOOK DRAWER -->
      <Transition name="desk-slip">
        <aside v-if="rulebookOpen" class="desk-manual-drawer noir-floating-manual">
          <div class="desk-manual-head">
            <strong>{{ t('桌面六法速查卡', '六法ビジュアル早見カード') }}</strong>
            <button type="button" class="desk-mini-dark" @click="rulebookOpen = false">✕</button>
          </div>
          <div class="desk-manual-tabs">
            <button
              v-for="tab in rulebook"
              :key="tab.id"
              type="button"
              :class="{ active: activeRuleTab === tab.id }"
              @click="activeRuleTab = tab.id"
            >
              {{ t(tab.tabZh, tab.tabJa) }}
            </button>
          </div>
          <div v-if="currentRulebookTab" class="desk-manual-body">
            <div v-for="rc in currentRulebookTab.cards" :key="rc.titleJa" class="desk-cheat-card">
              <span class="desk-cheat-badge">{{ rc.badge }}</span>
              <div>
                <h4>{{ both({ zh: rc.titleZh, ja: rc.titleJa }) }}</h4>
                <p>{{ both({ zh: rc.ruleZh, ja: rc.ruleJa }) }}</p>
              </div>
            </div>
          </div>
        </aside>
      </Transition>
    </div>

    <!-- A/S-RANK 3D CHECKPOINT FINALE OVERLAY -->
    <BreachArenaCanvas
      v-if="breachState === 'running' && finaleSuspectCase"
      :avatar-style="finaleSuspectCase.visitor.avatarStyle"
      :suspect-name-zh="finaleSuspectCase.visitor.nameZh"
      :suspect-name-ja="finaleSuspectCase.visitor.nameJa"
      :law-ref-zh="finaleSuspectCase.verdictTitleZh"
      :law-ref-ja="finaleSuspectCase.verdictTitleJa"
      :rapid-turret="deskMeta.state.upgrades.rapidTurret"
      :muted="examGame.state.soundMuted"
      @resolved="onBreachResolved"
    />
  </div>
</template>

<style scoped>
.audit-top { scroll-margin-top: 84px; }
.unified-lobby { display: grid; gap: 16px; }
.unified-mix-toggle { margin: 2px 0 4px; color: #fde68a; }
.unified-unlock-banner {
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(16, 185, 129, .14);
  border: 1px solid rgba(52, 211, 153, .45);
  color: #065f46;
  font-size: 13px;
  font-weight: 700;
}

.unified-play { display: flex; flex-direction: column; min-height: 100vh; }
.unified-sticky-topbar { position: sticky; top: 0; z-index: 30; backdrop-filter: blur(10px); }
.unified-cockpit { align-items: start; padding-bottom: 24px; }
.unified-left { position: sticky; top: 62px; display: grid; gap: 12px; }
.unified-right { display: flex; flex-direction: column; gap: 12px; }

/* Tuck speech bubble cleanly at bottom-right during police arrest so officers + CUFFED! are 100% clear! */
.cinema-speech-anchor.arrest-tuck {
  top: auto;
  bottom: 10px;
  left: 10px;
  right: 10px;
  max-width: none;
  pointer-events: none;
}
.cinema-speech-anchor.arrest-tuck .cinema-speech-bubble {
  padding: 8px 12px;
  background: rgba(15, 23, 42, .88);
}
.cinema-speech-anchor.arrest-tuck .cinema-speech-bubble::before { display: none; }

/* Live Investigative Console under left booth */
.unified-console-card {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgba(15, 23, 42, .88);
  border: 1px solid rgba(148, 163, 184, .22);
  color: #e2e8f0;
}
.unified-console-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.unified-subject-pill {
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(251, 191, 36, .16);
  border: 1px solid rgba(251, 191, 36, .42);
  color: #fde68a;
  font-size: 12px;
  font-weight: 800;
}
.unified-ironeye-pill {
  margin-left: auto;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  color: #94a3b8;
  background: rgba(51, 65, 85, .55);
  border: 1px solid rgba(148, 163, 184, .25);
}
.unified-ironeye-pill.active {
  color: #a7f3d0;
  background: rgba(6, 95, 70, .48);
  border-color: rgba(52, 211, 153, .55);
}

.unified-console-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.unified-bureau-btn,
.unified-radar-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: 9px;
  font: inherit;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  transition: background .15s, border-color .15s, opacity .15s;
}
.unified-bureau-btn {
  flex: 1 1 auto;
  justify-content: center;
  background: rgba(146, 64, 14, .32);
  border: 1px solid rgba(251, 191, 36, .45);
  color: #fef3c7;
}
.unified-bureau-btn i {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #d97706;
  color: #fff;
  font-style: normal;
  font-size: 11px;
}
.unified-bureau-btn:not(:disabled):hover { background: rgba(180, 83, 9, .5); }
.unified-radar-btn {
  background: rgba(30, 58, 138, .38);
  border: 1px solid rgba(96, 165, 250, .45);
  color: #dbeafe;
}
.unified-radar-btn:not(:disabled):hover { background: rgba(37, 99, 235, .52); }
.unified-bureau-btn:disabled,
.unified-radar-btn:disabled { opacity: .4; cursor: not-allowed; }

.unified-radar-box {
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(30, 58, 138, .34);
  border-left: 3px solid #60a5fa;
  font-size: 12px;
  line-height: 1.55;
  color: #dbeafe;
}
.unified-radar-box strong { color: #93c5fd; margin-right: 6px; }

.unified-registry-box {
  display: grid;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 9px;
  background: rgba(120, 53, 15, .32);
  border: 1px solid rgba(251, 191, 36, .45);
}
.unified-registry-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.unified-violation-count { color: #fde68a; font-size: 13px; }
.unified-hotline-tabs { display: inline-flex; gap: 4px; }
.unified-hotline-tabs button {
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid rgba(251, 191, 36, .4);
  background: rgba(15, 23, 42, .7);
  color: #fde68a;
  font: inherit;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.unified-hotline-tabs button.active { background: #d97706; color: #fff; border-color: #fbbf24; }
.unified-registry-box p { margin: 0; font-size: 12px; line-height: 1.55; color: #f8fafc; }
.unified-registry-box p.zh { color: #fde68a; }
.unified-console-hint { margin: 0; font-size: 12px; line-height: 1.55; color: #94a3b8; }

.audit-verdict {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 14px;
  align-items: center;
  padding: 12px 16px;
  border-radius: 12px;
  border: 1px solid;
}
.audit-verdict strong { font-size: 15px; }
.audit-verdict span { grid-row: 2; font-size: 12px; }
.audit-verdict b { grid-row: 1 / 3; grid-column: 2; font-size: 21px; font-variant-numeric: tabular-nums; }
.audit-verdict.good { background: #064e3b; border-color: #34d399; color: #d1fae5; }
.audit-verdict.half { background: #78350f; border-color: #fbbf24; color: #fef3c7; }
.audit-verdict.bad { background: #7f1d1d; border-color: #f87171; color: #fee2e2; }

/* 2x2 Scannable Declaration Card Grid */
.unified-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.decl-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 13px;
  background: #fbf7ee;
  color: #1c1917;
  border: 2px solid #d6cbb5;
  box-shadow: 0 8px 20px rgba(0, 0, 0, .24);
  transition: border-color .18s, transform .18s, opacity .18s;
}
.decl-card.markedOk { border-color: #0f766e; background: #f4fbf8; }
.decl-card.markedNg { border-color: #b91c1c; background: #fef6f6; }
.decl-card.waiting { opacity: .58; }
.decl-card.right { border-color: #10b981; background: #ecfdf5; animation: audit-turn .26s ease; }
.decl-card.wrong { border-color: #dc2626; background: #fef2f2; animation: audit-turn .26s ease; }
@keyframes audit-turn { from { transform: scale(1.03); } }

.decl-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 6px;
  border-bottom: 1px dashed #c8bca4;
}
.decl-card-num {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 800;
  color: #92400e;
}
.decl-icon { font-size: 14px; }
.decl-card-probes { display: inline-flex; gap: 5px; }

.audit-probe {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 2px 5px 2px 9px;
  border-radius: 999px;
  border: 1px solid #a16207;
  background: #fff;
  color: #854d0e;
  font: inherit;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.audit-probe i {
  display: inline-grid;
  place-items: center;
  width: 17px;
  height: 17px;
  border-radius: 999px;
  background: #a16207;
  color: #fff;
  font-style: normal;
  font-size: 10px;
}
.audit-probe.uv { border-color: #7e22ce; color: #6b21a8; }
.audit-probe.uv i { background: #7e22ce; }
.audit-probe:not(:disabled):hover { background: #fef9c3; }
.audit-probe.uv:not(:disabled):hover { background: #f3e8ff; }
.audit-probe:disabled { opacity: .34; cursor: not-allowed; }

.decl-card-body { display: grid; gap: 3px; flex: 1 1 auto; }
.decl-big { font-size: 16px; line-height: 1.35; color: #0f172a; }
.decl-big.zh { font-size: 15px; color: #1e293b; }
.decl-sub { margin: 0; font-size: 13px; line-height: 1.5; color: #44403c; }
.decl-sub.zh { color: #57534e; }

.audit-tell {
  padding: 6px 9px;
  border-radius: 8px;
  background: #ecfeff;
  color: #155e75;
  font-size: 12px;
  line-height: 1.5;
}
.audit-tell.nervous { background: #ffe4e6; color: #9f1239; }
.audit-tell.uv { background: #f3e8ff; color: #6b21a8; }
.audit-tell b { margin-right: 6px; font-variant-numeric: tabular-nums; }

.audit-stamps { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin-top: auto; }
.audit-stamps button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  border-radius: 9px;
  border: 2px solid #d6cbb5;
  background: #fff;
  color: #44403c;
  font: inherit;
  font-size: 13px;
  font-weight: 800;
  cursor: pointer;
}
.audit-stamps button:disabled { cursor: default; }
.audit-stamps button:disabled:not(.on) { opacity: .42; }
.audit-stamps .ok:not(:disabled):hover { border-color: #0f766e; color: #0f766e; }
.audit-stamps .ng:not(:disabled):hover { border-color: #b91c1c; color: #b91c1c; }
.audit-stamps .on { animation: audit-stamp .18s cubic-bezier(.2, 1.4, .4, 1); }
/* Lock crisp white text across hover / focus / active so focused selected buttons never blank out! */
.audit-stamps .ok.on,
.audit-stamps .ok.on:hover,
.audit-stamps .ok.on:focus,
.audit-stamps .ok.on:focus-visible { background: #0f766e; border-color: #0f766e; color: #ffffff; }
.audit-stamps .ng.on,
.audit-stamps .ng.on:hover,
.audit-stamps .ng.on:focus,
.audit-stamps .ng.on:focus-visible { background: #b91c1c; border-color: #b91c1c; color: #ffffff; }
@keyframes audit-stamp { from { transform: scale(1.14) rotate(-2deg); } }

.audit-explain summary { cursor: pointer; font-size: 12px; font-weight: 800; }
.decl-card.right .audit-explain summary { color: #047857; }
.decl-card.wrong .audit-explain summary { color: #b91c1c; }
.decl-explain-body { display: grid; gap: 4px; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(15, 23, 42, .12); }
.decl-law-badge {
  display: inline-block;
  width: fit-content;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(15, 23, 42, .08);
  color: #1e293b;
  font-size: 11px;
  font-weight: 800;
}
.decl-explain-body p { margin: 0; font-size: 12px; line-height: 1.55; color: #334155; }

/* Non-overlapping bottom dock */
.unified-dock {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 13px;
  background: rgba(15, 23, 42, .94);
  border: 1px solid #475569;
  color: #f8fafc;
}
.unified-dock .desk-stamp-btn { padding: 10px 16px; }
.audit-status { display: grid; gap: 4px; margin-right: auto; font-size: 13px; font-weight: 700; }
.audit-points { display: inline-flex; align-items: center; gap: 5px; color: #fde68a; font-size: 12px; font-weight: 800; }
.audit-points i { width: 10px; height: 10px; border-radius: 999px; border: 1px solid #fbbf24; }
.audit-points i.on { background: #fbbf24; }

.audit-early { margin: 6px 0 0; font-size: 13px; color: #991b1b; }
.audit-metrics strong { white-space: nowrap; }
.audit-finale {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 12px;
  background: #7f1d1d;
  color: #fee2e2;
}
.audit-finale div { display: grid; gap: 2px; }
.audit-finale.won { background: #064e3b; color: #d1fae5; }
.audit-finale strong { font-size: 15px; }
.audit-finale span { font-size: 13px; }

@media (max-width: 960px) {
  .unified-left { position: static; }
  .audit-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .unified-cards-grid { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .decl-card.right, .decl-card.wrong, .audit-stamps .on { animation: none; }
}
</style>
