<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, ArrowUp, CollectionTag, Reading, Search, Star, WarningFilled } from '@element-plus/icons-vue'
import TakkenBilingualText from '@/components/takken/TakkenBilingualText.vue'
import TakkenReviewTable from '@/components/takken/TakkenReviewTable.vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import type { TakkenTopic } from '@/types/takken'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import { TAKKEN_TOPICS } from '@/utils/takkenData'
import { buildTakkenCards } from '@/utils/takkenCards'
import { TAKKEN_CATEGORY_ORDER, type TakkenCategory } from '@/utils/takkenCategories'
import { allTakkenReviewCards, allTakkenReviewTables } from '@/utils/takkenReviewCards'
import { buildCoreTopicDossiers, buildTablesByCategory, searchTakkenKnowledge } from '@/utils/takkenSummary'
import { loadTakkenAttempts, loadTakkenCardRecords } from '@/utils/takkenStorage'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const route = useRoute()
const router = useRouter()
const { displayMode, t, isJaUi, categoryLabel, topicName, topicSummary, heading, source, content } = useTakkenDisplay()

const questions = TAKKEN_QUESTIONS
const cards = buildTakkenCards(questions)
const topics = TAKKEN_TOPICS
const reviewCards = allTakkenReviewCards()
const reviewTables = allTakkenReviewTables()
const questionRecords = loadTakkenAttempts()
const cardRecords = loadTakkenCardRecords()

const dossiers = computed(() =>
  buildCoreTopicDossiers(questions, cards, topics, reviewCards, reviewTables, questionRecords, cardRecords),
)
const tablesByCategory = computed(() => buildTablesByCategory(dossiers.value))
const totalTableCount = computed(() => tablesByCategory.value.reduce((sum, g) => sum + g.tables.length, 0))
const sprintTopics = computed(() => topics.filter((topic) => topic.examSprint))

type HubTab = 'tree' | 'tables' | 'sprint'
const initialTab: HubTab = route.query.sprint === '1'
  ? 'sprint'
  : route.query.tab === 'tables'
    ? 'tables'
    : 'tree'
const activeTab = ref<HubTab>(initialTab)

const initialCoreId = typeof route.query.coreTopic === 'string' ? route.query.coreTopic : null
const selectedCoreId = ref<string>(
  initialCoreId && dossiers.value.some((d) => d.topic.id === initialCoreId)
    ? initialCoreId
    : dossiers.value[0]?.topic.id ?? '',
)

const selectedTableCategory = ref<Exclude<TakkenCategory, '其他'> | 'all'>('all')
const searchKeyword = ref(typeof route.query.q === 'string' ? route.query.q : '')

watch(activeTab, (tab) => {
  void router.replace({
    query: {
      ...route.query,
      sprint: tab === 'sprint' ? '1' : undefined,
      tab: tab === 'tables' ? 'tables' : undefined,
    },
  })
})

const HOT_KEYWORDS: { label: { zh: string; ja: string }; query: { zh: string; ja: string } }[] = [
  { label: { zh: '35条重要事项', ja: '35条重要事項' }, query: { zh: '35条', ja: '35条' } },
  { label: { zh: '37条书面', ja: '37条書面' }, query: { zh: '37条', ja: '37条' } },
  { label: { zh: '8种限制', ja: '8種制限' }, query: { zh: '8种', ja: '8種' } },
  { label: { zh: '借地借家法', ja: '借地借家法' }, query: { zh: '借地借家', ja: '借地借家' } },
  { label: { zh: '抵当权', ja: '抵当権' }, query: { zh: '抵当', ja: '抵当権' } },
  { label: { zh: '建筑确认', ja: '建築確認' }, query: { zh: '建筑确认', ja: '建築確認' } },
  { label: { zh: '农地法', ja: '農地法' }, query: { zh: '农地', ja: '農地' } },
  { label: { zh: '报酬额', ja: '報酬額' }, query: { zh: '报酬', ja: '報酬' } },
  { label: { zh: '时效', ja: '時効' }, query: { zh: '时效', ja: '時効' } },
]

function applyHotSearch(item: { query: { zh: string; ja: string } }) {
  searchKeyword.value = isJaUi.value ? item.query.ja : item.query.zh
}

const isSearching = computed(() => searchKeyword.value.trim().length > 0)
const searchResults = computed(() =>
  searchTakkenKnowledge(searchKeyword.value, dossiers.value, topics, questions, reviewCards),
)
const totalSearchHits = computed(() =>
  searchResults.value.coreTopics.length +
  searchResults.value.tables.length +
  searchResults.value.notes.length +
  searchResults.value.questions.length,
)

const dossiersByCategory = computed(() =>
  TAKKEN_CATEGORY_ORDER.map((category) => ({
    category,
    items: dossiers.value.filter((d) => d.topic.category === category),
  })),
)

const activeDossier = computed(() =>
  dossiers.value.find((d) => d.topic.id === selectedCoreId.value) ?? dossiers.value[0],
)

const filteredTableGroups = computed(() =>
  selectedTableCategory.value === 'all'
    ? tablesByCategory.value
    : tablesByCategory.value.filter((g) => g.category === selectedTableCategory.value),
)

const coveredTables = reactive<Record<string, boolean>>({})
function toggleCover(tableId: string) {
  coveredTables[tableId] = !coveredTables[tableId]
}

const showZhTablesInJa = ref(false)
const showZhSupplements = computed(() => displayMode.value !== 'ja' || showZhTablesInJa.value)

const expandedNotes = reactive<Record<string, boolean>>({})
function toggleNote(id: string) {
  expandedNotes[id] = !expandedNotes[id]
}

const dossierRef = ref<HTMLElement | null>(null)
function selectCoreTopic(coreId: string) {
  selectedCoreId.value = coreId
  activeTab.value = 'tree'
  searchKeyword.value = ''
  void router.replace({ query: { coreTopic: coreId } })
  if (window.innerWidth < 860) {
    setTimeout(() => dossierRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
}

function openNoteInDossier(topic: TakkenTopic, coreId: string) {
  selectedCoreId.value = coreId
  activeTab.value = topic.examSprint ? 'sprint' : 'tree'
  expandedNotes[topic.id] = true
  searchKeyword.value = ''
}

function drillCards(coreId: string) {
  void router.push({ path: '/tools/takken', query: { coreTopic: coreId } })
}

function drillQuiz(coreId: string) {
  void router.push({ path: '/tools/takken-quiz', query: { coreTopic: coreId } })
}

function openQuestion(questionId: string) {
  void router.push({ path: '/tools/takken-quiz', query: { question: questionId } })
}

function statusLabel(status: 'unpracticed' | 'needsReview' | 'mastered'): string {
  if (status === 'mastered') return t('已掌握', '定着済')
  if (status === 'needsReview') return t('待强化', '要復習')
  return t('未练', '未演習')
}

const showBackToTop = ref(false)
function onScroll() {
  showBackToTop.value = window.scrollY > 360
}
onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
onUnmounted(() => window.removeEventListener('scroll', onScroll))
function backToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="page-surface takken-page">
    <section class="page-hero compact takken-hero">
      <div class="container takken-hero-inner">
        <div class="takken-hero-text">
          <span class="eyebrow">{{ t('宅建知识梳理与速查', '宅建 論点まとめ・横断検索') }}</span>
          <h1>{{ t('知识点梳理总结中心', '重要論点まとめ ＆ 全文検索') }}</h1>
        </div>
        <div class="takken-hero-actions">
          <span class="takken-hero-status">
            {{ t(`25 核心考点 · ${totalTableCount} 张对比表 · ${topics.length} 篇速查 · ${questions.length} 真题联动`, `25 重要論点・${totalTableCount} 比較表・${topics.length} 要点ノート・${questions.length} 過去問連携`) }}
          </span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container takken-shell tk-hub-shell">
        <TakkenSubnav />

        <!-- Global full-text search across core topics, comparison tables, notes & past questions -->
        <section class="tk-hub-search-card">
          <el-input
            v-model="searchKeyword"
            class="takken-search"
            size="large"
            clearable
            :placeholder="t('搜任意知识点、数字、法条或真题，如「35条」「8日」「建蔽率」「1000万」', '論点・数字・条文・過去問を全文検索（例：35条、8日、建蔽率、1000万）')"
            :prefix-icon="Search"
          />
          <div class="tk-hot-chips">
            <span class="tk-hot-label">{{ t('高频速查：', 'よく調べる論点：') }}</span>
            <button
              v-for="item in HOT_KEYWORDS"
              :key="item.label.zh"
              type="button"
              class="tk-hot-chip"
              @click="applyHotSearch(item)"
            >
              {{ isJaUi ? item.label.ja : item.label.zh }}
            </button>
          </div>
        </section>

        <!-- INSTANT FULL-TEXT SEARCH RESULTS -->
        <template v-if="isSearching">
          <div class="tk-search-summary">
            <span>{{ t(`找到 ${totalSearchHits} 条相关结果`, `${totalSearchHits} 件ヒット`) }}</span>
            <button type="button" class="text-link" @click="searchKeyword = ''">{{ t('清空搜索，返回知识体系', '検索をクリアして一覧へ戻る') }}</button>
          </div>

          <div v-if="totalSearchHits === 0" class="takken-empty">
            <el-icon :size="34"><WarningFilled /></el-icon>
            <h3>{{ t('没有找到匹配的内容', '該当する内容が見つかりませんでした') }}</h3>
            <p>{{ t('换个简短关键词（比如「35条」「抵当」「解除」「建蔽率」），支持空格多词组合。', '短いキーワード（例：35条、抵当権、解除、建蔽率）やスペース区切りで再検索してください。') }}</p>
          </div>

          <div v-else class="tk-search-groups">
            <!-- 1. Matched core topics -->
            <section v-if="searchResults.coreTopics.length" class="tk-card tk-search-section">
              <h2>{{ t(`核心考点梳理（${searchResults.coreTopics.length}）`, `重要論点まとめ（${searchResults.coreTopics.length}）`) }}</h2>
              <div class="tk-search-topic-grid">
                <button
                  v-for="d in searchResults.coreTopics"
                  :key="d.topic.id"
                  type="button"
                  class="tk-search-topic-item"
                  @click="selectCoreTopic(d.topic.id)"
                >
                  <div class="tk-search-topic-top">
                    <strong>{{ topicName(d.topic) }}</strong>
                    <span>{{ categoryLabel(d.topic.category) }}</span>
                  </div>
                  <p><TakkenBilingualText :content="topicSummary(d.topic)" /></p>
                  <div class="tk-search-topic-foot">
                    <span>{{ t(`${d.tables.length} 对比表 · ${d.notes.length} 速查 · ${d.questions.length} 真题`, `比較表 ${d.tables.length}・ノート ${d.notes.length}・過去問 ${d.questions.length}`) }}</span>
                    <el-icon><ArrowRight /></el-icon>
                  </div>
                </button>
              </div>
            </section>

            <!-- 2. Matched comparison tables -->
            <section v-if="searchResults.tables.length" class="tk-card tk-search-section">
              <div class="tk-section-head">
                <h2>{{ t(`匹配的对比速记表（${searchResults.tables.length}）`, `ヒットした比較まとめ表（${searchResults.tables.length}）`) }}</h2>
                <button v-if="displayMode === 'ja'" type="button" class="tk-mini-btn" @click="showZhTablesInJa = !showZhTablesInJa">
                  {{ showZhTablesInJa ? '中国語比較表を隠す' : '中国語比較表を表示' }}
                </button>
              </div>
              <div v-if="showZhSupplements" class="tk-table-cards">
                <div v-for="entry in searchResults.tables" :key="entry.id" class="tk-table-card">
                  <div class="tk-capsule-row-head">
                    <div>
                      <strong>{{ entry.table.title }}</strong>
                      <span class="tk-table-origin">{{ topicName(entry.coreTopic) }}</span>
                    </div>
                    <button type="button" class="tk-mini-btn" @click="toggleCover(entry.id)">
                      {{ coveredTables[entry.id] ? t('显示完整答案', 'すべて表示') : t('遮挡自测', '隠してチェック') }}
                    </button>
                  </div>
                  <TakkenReviewTable :table="entry.table" :covered="!!coveredTables[entry.id]" />
                  <p class="takken-review-hint">{{ t('条文依据', '根拠条文') }}：{{ entry.table.law }}</p>
                </div>
              </div>
              <p v-else class="tk-note">{{ t('对比表正文含中文总结，点右上角按钮可展开。', '比較まとめ表には中国語解説が含まれます。右上のボタンから表示できます。') }}</p>
            </section>

            <!-- 3. Matched reference notes -->
            <section v-if="searchResults.notes.length" class="tk-card tk-search-section">
              <h2>{{ t(`匹配的精讲速查笔记（${searchResults.notes.length}）`, `ヒットした要点ノート（${searchResults.notes.length}）`) }}</h2>
              <div class="tk-search-note-list">
                <button
                  v-for="hit in searchResults.notes"
                  :key="hit.topic.id"
                  type="button"
                  class="tk-search-note-row"
                  @click="openNoteInDossier(hit.topic, hit.coreTopic.id)"
                >
                  <div class="tk-search-note-main">
                    <strong>{{ content(hit.topic.title) }}</strong>
                    <span class="tk-search-note-meta">{{ topicName(hit.coreTopic) }} · {{ source(hit.topic.source) }}</span>
                    <p class="tk-search-snippet"><TakkenBilingualText :content="hit.snippet" /></p>
                  </div>
                  <el-icon><ArrowRight /></el-icon>
                </button>
              </div>
            </section>

            <!-- 4. Matched past exam questions -->
            <section v-if="searchResults.questions.length" class="tk-card tk-search-section">
              <h2>{{ t(`相关历年真题（${searchResults.questions.length}）`, `関連する過去問（${searchResults.questions.length}）`) }}</h2>
              <div class="tk-search-q-grid">
                <button
                  v-for="hit in searchResults.questions"
                  :key="hit.question.id"
                  type="button"
                  class="tk-search-q-item"
                  @click="openQuestion(hit.question.id)"
                >
                  <div>
                    <strong>{{ hit.question.title }}</strong>
                    <span>{{ topicName(hit.coreTopic) }}</span>
                  </div>
                  <el-icon><ArrowRight /></el-icon>
                </button>
              </div>
            </section>
          </div>
        </template>

        <!-- BROWSE MODES (when not searching) -->
        <template v-else>
          <div class="tk-hub-tabs" role="tablist">
            <button type="button" role="tab" :aria-selected="activeTab === 'tree'" :class="{ active: activeTab === 'tree' }" @click="activeTab = 'tree'">
              <el-icon><CollectionTag /></el-icon>
              {{ t('知识体系梳理（25考点）', '体系別まとめ（25論点）') }}
            </button>
            <button type="button" role="tab" :aria-selected="activeTab === 'tables'" :class="{ active: activeTab === 'tables' }" @click="activeTab = 'tables'">
              <el-icon><Reading /></el-icon>
              {{ t(`对比速记表大全（${totalTableCount}）`, `比較まとめ表一覧（${totalTableCount}）`) }}
            </button>
            <button type="button" role="tab" :aria-selected="activeTab === 'sprint'" :class="{ active: activeTab === 'sprint' }" @click="activeTab = 'sprint'">
              🔥 {{ t(`考前冲刺专项（${sprintTopics.length}）`, `直前総まとめ（${sprintTopics.length}）`) }}
            </button>
          </div>

          <!-- TAB 1: 4 Subjects x 25 Core Topics Structured Summary Hub -->
          <div v-if="activeTab === 'tree' && activeDossier" class="tk-hub-layout">
            <aside class="tk-hub-sidebar">
              <div v-for="group in dossiersByCategory" :key="group.category" class="tk-tree-group">
                <h3>{{ categoryLabel(group.category) }}</h3>
                <button
                  v-for="item in group.items"
                  :key="item.topic.id"
                  type="button"
                  class="tk-tree-item"
                  :class="{ active: item.topic.id === activeDossier.topic.id }"
                  @click="selectCoreTopic(item.topic.id)"
                >
                  <span class="tk-tree-name">{{ topicName(item.topic) }}</span>
                  <span class="tk-tree-meta">
                    {{ t(`${item.questions.length}题`, `${item.questions.length}問`) }} · {{ Math.round(item.masteryRatio * 100) }}%
                  </span>
                </button>
              </div>
            </aside>

            <main ref="dossierRef" class="tk-hub-main">
              <!-- Dossier Overview Header -->
              <section class="tk-card tk-dossier-head">
                <div class="tk-dossier-top">
                  <span class="tk-chip">{{ categoryLabel(activeDossier.topic.category) }}</span>
                  <span class="tk-bank-pill">
                    {{ t(`考纲约占 ${activeDossier.topic.examWeight} 题 · 收录 ${activeDossier.questions.length} 真题`, `出題目安 ${activeDossier.topic.examWeight} 問・収録 ${activeDossier.questions.length} 問`) }}
                  </span>
                </div>
                <h2>{{ topicName(activeDossier.topic) }}</h2>
                <p class="tk-dossier-summary"><TakkenBilingualText :content="topicSummary(activeDossier.topic)" /></p>

                <div class="tk-map-meter-row">
                  <div class="tk-meter"><i :style="{ '--ratio': activeDossier.masteryRatio, '--i': 0 }"></i></div>
                  <span>{{ Math.round(activeDossier.masteryRatio * 100) }}%</span>
                </div>

                <div class="tk-dossier-actions">
                  <button type="button" class="tk-primary tk-sm" @click="drillCards(activeDossier.topic.id)">
                    {{ t('判断卡专项突破', '肢別カード特訓') }}
                  </button>
                  <button type="button" class="tk-ghost tk-sm" @click="drillQuiz(activeDossier.topic.id)">
                    {{ t('刷本考点全部真题', 'この論点の過去問を解く') }}<el-icon><ArrowRight /></el-icon>
                  </button>
                </div>
              </section>

              <!-- Section A: Aggregated Comparison Tables -->
              <section v-if="activeDossier.tables.length" class="tk-card tk-dossier-section">
                <div class="tk-section-head">
                  <h3>{{ t(`高频对比速记表（${activeDossier.tables.length} 张）`, `頻出比較まとめ表（${activeDossier.tables.length} 表）`) }}</h3>
                  <button v-if="displayMode === 'ja'" type="button" class="tk-mini-btn" @click="showZhTablesInJa = !showZhTablesInJa">
                    {{ showZhTablesInJa ? '中国語比較表を隠す' : '中国語比較表を表示' }}
                  </button>
                </div>
                <div v-if="showZhSupplements" class="tk-table-cards">
                  <div v-for="entry in activeDossier.tables" :key="entry.id" class="tk-table-card">
                    <div class="tk-capsule-row-head">
                      <strong>{{ entry.table.title }}</strong>
                      <button type="button" class="tk-mini-btn" @click="toggleCover(entry.id)">
                        {{ coveredTables[entry.id] ? t('显示完整答案', 'すべて表示') : t('遮挡自测', '隠してチェック') }}
                      </button>
                    </div>
                    <TakkenReviewTable :table="entry.table" :covered="!!coveredTables[entry.id]" />
                    <p class="takken-review-hint">{{ t('条文依据', '根拠条文') }}：{{ entry.table.law }}</p>
                  </div>
                </div>
                <p v-else class="tk-note">{{ t('对比表正文含中文总结，点击上方按钮展开。', '比較まとめ表には中国語解説が含まれます。上のボタンから表示できます。') }}</p>
              </section>

              <!-- Section B: Aggregated Confusions & Memory Hooks (hidden by default in pure ja mode) -->
              <section v-if="(activeDossier.confusions.length || activeDossier.takeaways.length) && showZhSupplements" class="tk-card tk-dossier-section">
                <h3>{{ t('高频易错陷阱与记忆口诀', '頻出ひっかけ・記憶ポイント') }}</h3>
                <div v-if="activeDossier.confusions.length" class="tk-dossier-subblock">
                  <h4><el-icon><WarningFilled /></el-icon>{{ t('易混点对照', '混同しやすいポイント') }}</h4>
                  <ul class="tk-capsule-list">
                    <li v-for="(item, idx) in activeDossier.confusions" :key="idx">
                      {{ item.text }} <span class="tk-source-inline">（{{ item.source }}）</span>
                    </li>
                  </ul>
                </div>
                <div v-if="activeDossier.takeaways.length" class="tk-dossier-subblock">
                  <h4><el-icon><Star /></el-icon>{{ t('一句话口诀汇总', 'ひと言まとめ') }}</h4>
                  <ul class="tk-capsule-list">
                    <li v-for="(item, idx) in activeDossier.takeaways" :key="idx">
                      {{ item.text }} <span class="tk-source-inline">（{{ item.source }}）</span>
                    </li>
                  </ul>
                </div>
              </section>

              <!-- Section C: Structured Reference Notes (takken-topics) -->
              <section v-if="activeDossier.notes.length" class="tk-card tk-dossier-section">
                <h3>{{ t(`配套深度精讲笔记（${activeDossier.notes.length} 篇）`, `要点解説ノート（${activeDossier.notes.length} 件）`) }}</h3>
                <div class="tk-note-accordion">
                  <div v-for="note in activeDossier.notes" :key="note.id" class="tk-note-panel">
                    <button type="button" class="tk-note-trigger" :aria-expanded="!!expandedNotes[note.id]" @click="toggleNote(note.id)">
                      <div>
                        <strong>{{ content(note.title) }}</strong>
                        <span>{{ source(note.source) }}</span>
                      </div>
                      <span class="tk-variant-toggle">{{ expandedNotes[note.id] ? t('收起', '閉じる') : t('展开精讲', '開く') }}</span>
                    </button>
                    <div v-if="expandedNotes[note.id]" class="tk-note-content">
                      <div v-for="(sec, sIdx) in note.sections" :key="sIdx" class="takken-topic-section">
                        <h4>{{ heading(sec.heading) }}</h4>
                        <template v-for="(block, bIdx) in sec.blocks" :key="bIdx">
                          <p v-if="block.type === 'text'" class="takken-topic-text"><TakkenBilingualText :content="block.content" /></p>
                          <ul v-else-if="block.type === 'list' && block.style === 'unordered'" class="takken-topic-list">
                            <li v-for="(item, iIdx) in block.items" :key="iIdx"><TakkenBilingualText :content="item" /></li>
                          </ul>
                          <ol v-else-if="block.type === 'list' && block.style === 'ordered'" class="takken-topic-list">
                            <li v-for="(item, iIdx) in block.items" :key="iIdx"><TakkenBilingualText :content="item" /></li>
                          </ol>
                          <div v-else-if="block.type === 'table'" class="takken-table" :style="{ '--takken-table-cols': block.headers.length }">
                            <div class="takken-table-row takken-table-row--head">
                              <div v-for="(header, hIdx) in block.headers" :key="hIdx" class="takken-table-cell">
                                <TakkenBilingualText :content="header" />
                              </div>
                            </div>
                            <div v-for="(row, rIdx) in block.rows" :key="rIdx" class="takken-table-row">
                              <div v-for="(cell, cIdx) in row" :key="cIdx" class="takken-table-cell">
                                <span class="takken-table-cell-label">{{ content(block.headers[cIdx]!) }}</span>
                                <TakkenBilingualText :content="cell" />
                              </div>
                            </div>
                          </div>
                          <div v-else-if="block.type === 'mnemonic'" class="takken-mnemonic-block"><el-icon><Star /></el-icon><TakkenBilingualText :content="block.content" /></div>
                          <div v-else-if="block.type === 'trap'" class="takken-trap-block"><el-icon><WarningFilled /></el-icon><TakkenBilingualText :content="block.content" /></div>
                        </template>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <!-- Section D: Past Exam Question Index (newest first) -->
              <section class="tk-card tk-dossier-section">
                <h3>{{ t(`本考点历年真题索引（${activeDossier.questions.length} 题，按年份由新到旧）`, `この論点の過去問一覧（${activeDossier.questions.length} 問・新年度順）`) }}</h3>
                <div class="tk-dossier-q-list">
                  <button
                    v-for="item in activeDossier.questions"
                    :key="item.question.id"
                    type="button"
                    class="tk-dossier-q-row"
                    @click="openQuestion(item.question.id)"
                  >
                    <span class="tk-dossier-q-title">{{ item.question.title }}</span>
                    <span class="tk-dossier-q-stem" lang="ja">{{ item.question.stem.slice(0, 48) }}{{ item.question.stem.length > 48 ? '…' : '' }}</span>
                    <span class="takken-picker-badge" :class="item.status">{{ statusLabel(item.status) }}</span>
                  </button>
                </div>
              </section>
            </main>
          </div>

          <!-- TAB 2: All Comparison Tables Pocket Book -->
          <div v-else-if="activeTab === 'tables'">
            <div class="tk-map-controls">
              <div class="filter-pills takken-pills-wrap">
                <button type="button" :class="{ active: selectedTableCategory === 'all' }" @click="selectedTableCategory = 'all'">
                  {{ t('全部 4 科', '全 4 科目') }}
                </button>
                <button
                  v-for="cat in TAKKEN_CATEGORY_ORDER"
                  :key="cat"
                  type="button"
                  :class="{ active: selectedTableCategory === cat }"
                  @click="selectedTableCategory = cat"
                >
                  {{ categoryLabel(cat) }}
                </button>
              </div>
              <button v-if="displayMode === 'ja'" type="button" class="tk-mini-btn" @click="showZhTablesInJa = !showZhTablesInJa">
                {{ showZhTablesInJa ? '中国語比較表を隠す' : '中国語比較表を表示' }}
              </button>
            </div>

            <p v-if="!showZhSupplements" class="tk-card tk-note">
              {{ t('对比速记表含中文归纳，点击上方按钮即可展开查阅。', '比較まとめ表には中国語解説が含まれます。右上の「中国語比較表を表示」から閲覧できます。') }}
            </p>
            <template v-else>
              <section v-for="group in filteredTableGroups" :key="group.category" class="tk-map-group">
                <header class="tk-map-group-head">
                  <h2>{{ categoryLabel(group.category) }}</h2>
                  <span>{{ t(`共 ${group.tables.length} 张对比表`, `計 ${group.tables.length} 表`) }}</span>
                </header>
                <div class="tk-table-cards">
                  <div v-for="entry in group.tables" :key="entry.id" class="tk-card tk-table-card">
                    <div class="tk-capsule-row-head">
                      <div>
                        <strong>{{ entry.table.title }}</strong>
                        <button type="button" class="tk-table-origin-link" @click="selectCoreTopic(entry.coreTopic.id)">
                          {{ topicName(entry.coreTopic) }}
                        </button>
                      </div>
                      <button type="button" class="tk-mini-btn" @click="toggleCover(entry.id)">
                        {{ coveredTables[entry.id] ? t('显示完整答案', 'すべて表示') : t('遮挡自测', '隠してチェック') }}
                      </button>
                    </div>
                    <TakkenReviewTable :table="entry.table" :covered="!!coveredTables[entry.id]" />
                    <p class="takken-review-hint">{{ t('条文依据', '根拠条文') }}：{{ entry.table.law }}</p>
                  </div>
                </div>
              </section>
            </template>
          </div>

          <!-- TAB 3: Exam Sprint Summary -->
          <div v-else class="tk-sprint-list">
            <article v-for="topic in sprintTopics" :key="topic.id" :id="topic.id" class="takken-topic">
              <span class="takken-tag">🔥 {{ t('考前冲刺专项', '直前総まとめ') }}</span>
              <h2><TakkenBilingualText :content="topic.title" /></h2>
              <p class="takken-topic-source">{{ t('来源', '出典') }}：{{ source(topic.source) }}</p>

              <div v-for="(sec, sIdx) in topic.sections" :key="sIdx" class="takken-topic-section">
                <h3>{{ heading(sec.heading) }}</h3>
                <template v-for="(block, bIdx) in sec.blocks" :key="bIdx">
                  <p v-if="block.type === 'text'" class="takken-topic-text"><TakkenBilingualText :content="block.content" /></p>
                  <ul v-else-if="block.type === 'list' && block.style === 'unordered'" class="takken-topic-list">
                    <li v-for="(item, iIdx) in block.items" :key="iIdx"><TakkenBilingualText :content="item" /></li>
                  </ul>
                  <ol v-else-if="block.type === 'list' && block.style === 'ordered'" class="takken-topic-list">
                    <li v-for="(item, iIdx) in block.items" :key="iIdx"><TakkenBilingualText :content="item" /></li>
                  </ol>
                  <div v-else-if="block.type === 'table'" class="takken-table" :style="{ '--takken-table-cols': block.headers.length }">
                    <div class="takken-table-row takken-table-row--head">
                      <div v-for="(header, hIdx) in block.headers" :key="hIdx" class="takken-table-cell">
                        <TakkenBilingualText :content="header" />
                      </div>
                    </div>
                    <div v-for="(row, rIdx) in block.rows" :key="rIdx" class="takken-table-row">
                      <div v-for="(cell, cIdx) in row" :key="cIdx" class="takken-table-cell">
                        <span class="takken-table-cell-label">{{ content(block.headers[cIdx]!) }}</span>
                        <TakkenBilingualText :content="cell" />
                      </div>
                    </div>
                  </div>
                  <div v-else-if="block.type === 'mnemonic'" class="takken-mnemonic-block"><el-icon><Star /></el-icon><TakkenBilingualText :content="block.content" /></div>
                  <div v-else-if="block.type === 'trap'" class="takken-trap-block"><el-icon><WarningFilled /></el-icon><TakkenBilingualText :content="block.content" /></div>
                </template>
              </div>
            </article>
          </div>
        </template>
      </div>
    </section>

    <button v-if="showBackToTop" type="button" class="takken-back-to-top" :aria-label="t('回到顶部', 'トップへ戻る')" @click="backToTop">
      <el-icon :size="18"><ArrowUp /></el-icon>
    </button>
  </div>
</template>
