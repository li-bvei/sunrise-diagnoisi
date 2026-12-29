<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import ExamSubnav from '@/components/exam/ExamSubnav.vue'
import type { BokiElement, ExamBankData, ManagedExamId } from '@/types/exam'
import { getExamBankSync, loadExamBank, searchExamKnowledge } from '@/utils/examEngine'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  examId: ManagedExamId
}>()

const route = useRoute()
const router = useRouter()
const { displayMode, t, both } = useTakkenDisplay()

const bank = ref<ExamBankData | null>(getExamBankSync(props.examId) ?? null)
const query = ref('')
const selectedSection = ref<string | null>(null)
const activeTab = ref<'topics' | 'accounts'>('topics')
const selectedElement = ref<BokiElement | 'all'>('all')
const coveredTables = ref<Set<string>>(new Set())

async function init(id: ManagedExamId) {
  bank.value = getExamBankSync(id) ?? (await loadExamBank(id))
  selectedSection.value = null
  activeTab.value = 'topics'
  query.value = ''
  const coreParam = typeof route.query.coreTopic === 'string' ? route.query.coreTopic : null
  if (coreParam && bank.value) {
    const topic = bank.value.coreTopics.find((c) => c.id === coreParam)
    if (topic) query.value = displayMode.value === 'ja' ? topic.nameJa : topic.name
  }
}

watch(() => props.examId, (id) => { void init(id) })
onMounted(() => { void init(props.examId) })

const HOT_KEYWORDS = computed(() => props.examId === 'fe'
  ? [
      { zh: 'SQL 正规化', ja: '正規化' },
      { zh: 'TCP/IP', ja: 'TCP/IP' },
      { zh: '加密 签名', ja: '暗号' },
      { zh: '排序 计算量', ja: '計算量' },
      { zh: '伪代码', ja: '擬似言語' },
      { zh: '稼动率', ja: '稼働率' },
    ]
  : [
      { zh: '折旧', ja: '減価償却' },
      { zh: '坏账', ja: '貸倒引当金' },
      { zh: '有价证券', ja: '有価証券' },
      { zh: '合并', ja: '連結' },
      { zh: '标准成本', ja: '標準原価' },
      { zh: '损益分岐', ja: 'CVP' },
    ])

const ELEMENT_META: { id: BokiElement; label: { zh: string; ja: string }; side: { zh: string; ja: string } }[] = [
  { id: 'asset', label: { zh: '资产', ja: '資産' }, side: { zh: '借方增加 / 贷方减少（资产负债表左）', ja: '借方増・貸方減（B/S左）' } },
  { id: 'liability', label: { zh: '负债', ja: '負債' }, side: { zh: '贷方增加 / 借方减少（资产负债表右）', ja: '貸方増・借方減（B/S右）' } },
  { id: 'equity', label: { zh: '纯资产', ja: '純資産' }, side: { zh: '贷方增加 / 借方减少（资产负债表右）', ja: '貸方増・借方減（B/S右）' } },
  { id: 'revenue', label: { zh: '收益', ja: '収益' }, side: { zh: '贷方发生（损益表右）', ja: '貸方発生（P/L右）' } },
  { id: 'expense', label: { zh: '费用', ja: '費用' }, side: { zh: '借方发生（损益表左）', ja: '借方発生（P/L左）' } },
]

const searchHits = computed(() =>
  bank.value ? searchExamKnowledge(bank.value, query.value, selectedSection.value) : [],
)

const filteredAccounts = computed(() => {
  const list = bank.value?.accountRef ?? []
  const q = query.value.trim().toLowerCase()
  return list.filter((acc) => {
    if (selectedElement.value !== 'all' && acc.element !== selectedElement.value) return false
    if (!q) return true
    return `${acc.ja} ${acc.zh} ${acc.noteJa} ${acc.noteZh}`.toLowerCase().includes(q)
  })
})

function toggleCover(tableId: string) {
  const next = new Set(coveredTables.value)
  if (next.has(tableId)) next.delete(tableId)
  else next.add(tableId)
  coveredTables.value = next
}

function drillTopic(coreTopicId: string) {
  void router.push({ path: `/exam/${props.examId}`, query: { coreTopic: coreTopicId } })
}

function applyKeyword(kw: { zh: string; ja: string }) {
  query.value = displayMode.value === 'ja' ? kw.ja : kw.zh
}
</script>

<template>
  <div class="page-surface tk-page">
    <section class="section">
      <div class="container takken-shell tk-shell">
        <ExamSubnav :exam-id="examId" />

        <header class="tk-card exam-notes-hero">
          <span class="eyebrow">{{ examId === 'fe' ? t('基本情报 FE · 知识梳理与全文速查', '基本情報 FE · 論点まとめ＆全文検索') : t('日商簿记 3级・2级 · 知识梳理与五要素科目速查', '日商簿記 3級・2級 · 論点まとめ＆勘定科目一覧') }}</span>
          <h1>{{ t('考点对比表与全文知识库', '比較表・論点ナレッジ検索') }}</h1>

          <div v-if="examId === 'boki'" class="exam-notes-tabs">
            <button type="button" :class="{ active: activeTab === 'topics' }" @click="activeTab = 'topics'">
              {{ t('16 大考点与对比表', '16 重要論点・比較表') }}
            </button>
            <button type="button" :class="{ active: activeTab === 'accounts' }" @click="activeTab = 'accounts'">
              {{ t(`五要素会计科目速查表（${bank?.accountRef?.length ?? 0}）`, `5要素 勘定科目一覧（${bank?.accountRef?.length ?? 0}）`) }}
            </button>
          </div>

          <div class="exam-search-bar">
            <el-input
              v-model="query"
              size="large"
              clearable
              :placeholder="t('搜索关键词、公式、对比表或科目名称（支持中日双语）', 'キーワード・公式・比較表・科目名を検索（日中両対応）')"
            >
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <div class="exam-hot-chips">
              <span class="tk-note">{{ t('高频速查：', 'よく検索される語：') }}</span>
              <button v-for="kw in HOT_KEYWORDS" :key="kw.ja" type="button" class="exam-hot-chip" @click="applyKeyword(kw)">
                {{ both(kw) }}
              </button>
            </div>
          </div>

          <div v-if="activeTab === 'topics' && bank" class="exam-section-pills">
            <button type="button" :class="{ active: selectedSection === null }" @click="selectedSection = null">{{ t('全部科目', '全分野') }}</button>
            <button
              v-for="sec in bank.sections"
              :key="sec.id"
              type="button"
              :class="{ active: selectedSection === sec.id }"
              @click="selectedSection = sec.id"
            >
              {{ both(sec.shortLabel) }}
            </button>
          </div>
        </header>

        <!-- BOKI 5-ELEMENT ACCOUNT REFERENCE -->
        <section v-if="examId === 'boki' && activeTab === 'accounts'" class="tk-card boki-ref-card">
          <div class="exam-section-pills">
            <button type="button" :class="{ active: selectedElement === 'all' }" @click="selectedElement = 'all'">{{ t('全部五要素', '全5要素') }}</button>
            <button
              v-for="el in ELEMENT_META"
              :key="el.id"
              type="button"
              :class="{ active: selectedElement === el.id }"
              @click="selectedElement = el.id"
            >
              {{ both(el.label) }}
            </button>
          </div>

          <div class="boki-element-legend">
            <div v-for="el in ELEMENT_META" :key="el.id" class="boki-legend-pill" :class="el.id">
              <strong>{{ both(el.label) }}</strong>
              <span>{{ t(el.side.zh, el.side.ja) }}</span>
            </div>
          </div>

          <div class="tk-table-scroll">
            <table class="tk-compare-table boki-account-table">
              <thead>
                <tr>
                  <th>{{ t('会计科目', '勘定科目') }}</th>
                  <th>{{ t('五要素', '5要素') }}</th>
                  <th>{{ t('级别', '級') }}</th>
                  <th>{{ t('高频考点与实务说明', '頻出ポイント・解説') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="acc in filteredAccounts" :key="acc.ja">
                  <td><strong>{{ both({ zh: acc.zh, ja: acc.ja }) }}</strong></td>
                  <td>
                    <span class="boki-acc-chip" :class="acc.element">
                      {{ both(ELEMENT_META.find((e) => e.id === acc.element)?.label ?? { zh: acc.element, ja: acc.element }) }}
                    </span>
                  </td>
                  <td>{{ acc.level === '3' ? t('3级', '3級') : t('2级', '2級') }}</td>
                  <td>{{ both({ zh: acc.noteZh, ja: acc.noteJa }) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- CORE TOPICS & COMPARISON TABLES -->
        <div v-else class="exam-notes-list">
          <div v-if="!searchHits.length" class="takken-empty">
            <h3>{{ t('没有找到匹配的考点内容', '一致する論点が見つかりませんでした') }}</h3>
            <button type="button" class="tk-ghost" @click="query = ''">{{ t('清空搜索词', '検索条件をクリア') }}</button>
          </div>

          <article v-for="hit in searchHits" :key="hit.topic.id" class="tk-card exam-note-dossier">
            <div class="exam-note-head">
              <div>
                <h2>{{ both({ zh: hit.topic.name, ja: hit.topic.nameJa }) }}</h2>
                <p class="tk-note">{{ both({ zh: hit.topic.summary, ja: hit.topic.summaryJa }) }}</p>
              </div>
              <button type="button" class="tk-primary tk-sm" @click="drillTopic(hit.topic.id)">
                {{ t('刷该考点题', 'この論点を演習') }}
              </button>
            </div>

            <div v-for="tbl in hit.tables" :key="tbl.id" class="tk-capsule-table-wrap">
              <div class="tk-capsule-table-head">
                <strong>{{ both({ zh: tbl.title, ja: tbl.titleJa }) }}</strong>
                <button type="button" class="tk-mini-btn" @click="toggleCover(tbl.id)">
                  {{ coveredTables.has(tbl.id) ? t('显示结论列', '結論を表示') : t('遮挡结论自测', '結論を隠して自習') }}
                </button>
              </div>
              <div class="tk-table-scroll">
                <table class="tk-compare-table">
                  <thead>
                    <tr>
                      <th v-for="(col, colIdx) in tbl.headers" :key="colIdx">{{ both(col) }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, rowIdx) in tbl.rows" :key="rowIdx">
                      <td
                        v-for="(cell, colIdx) in row"
                        :key="colIdx"
                        :class="{ covered: coveredTables.has(tbl.id) && colIdx === row.length - 1 }"
                        @click="coveredTables.delete(tbl.id)"
                      >
                        {{ both(cell) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p v-if="tbl.refNote" class="tk-table-ref">{{ both(tbl.refNote) }}</p>
            </div>

            <details v-if="hit.matchedQuestions.length" class="exam-note-questions">
              <summary>{{ t(`关联核心例题与口诀（${hit.matchedQuestions.length} 题）`, `関連問題・コア原則（${hit.matchedQuestions.length} 問）`) }}</summary>
              <div class="exam-note-q-list">
                <div v-for="q in hit.matchedQuestions.slice(0, 6)" :key="q.id" class="exam-note-q-item">
                  <strong>{{ q.title }}</strong>
                  <p>{{ both({ zh: q.takeawayZh, ja: q.takeawayJa }) }}</p>
                </div>
              </div>
            </details>
          </article>
        </div>
      </div>
    </section>
  </div>
</template>
