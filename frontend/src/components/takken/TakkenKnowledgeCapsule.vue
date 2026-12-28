<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ArrowRight, CollectionTag, Reading, RefreshRight, Star, WarningFilled } from '@element-plus/icons-vue'
import TakkenBilingualText from '@/components/takken/TakkenBilingualText.vue'
import TakkenReviewTable from '@/components/takken/TakkenReviewTable.vue'
import type { TakkenMistakeNote, TakkenQuestion } from '@/types/takken'
import { TAKKEN_TOPICS } from '@/utils/takkenData'
import { findMatchingTopics, resolveCoreTopic } from '@/utils/takkenKnowledge'
import { takkenReviewCard, takkenReviewTable } from '@/utils/takkenReviewCards'
import { REASON_PRESETS_BILINGUAL, useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  question: TakkenQuestion
  emphasize?: boolean
  note?: TakkenMistakeNote
  nextReview?: string
  transferQuestions?: TakkenQuestion[]
  transferCardCount?: number
  transferInjected?: boolean
}>()

const emit = defineEmits<{
  reason: [value: string]
  injectTransfer: []
  jumpQuestion: [questionId: string]
}>()

const { displayMode, t, both, topicName, topicSummary, isJaUi, heading, content, noteKind } = useTakkenDisplay()

const coreTopic = computed(() => resolveCoreTopic(props.question.tag, props.question.title, props.question.stem))
const card = computed(() => takkenReviewCard(props.question.id))
const table = computed(() => takkenReviewTable(card.value))
const relatedTopics = computed(() => findMatchingTopics(props.question, TAKKEN_TOPICS, 2))

const tableCovered = ref(false)
const revealedVariants = reactive<Record<number, boolean>>({})
/** In pure `ja` mode, Chinese-authored review-card supplements stay folded until explicitly opened. */
const showZhSupplementsInJa = ref(false)

watch(() => props.question.id, () => {
  tableCovered.value = false
  showZhSupplementsInJa.value = false
  for (const key of Object.keys(revealedVariants)) delete revealedVariants[Number(key)]
})

const supplementsVisible = computed(() => displayMode.value !== 'ja' || showZhSupplementsInJa.value)

function toggleVariant(index: number) {
  revealedVariants[index] = !revealedVariants[index]
}

function appendPresetReason(preset: { zh: string; ja: string }) {
  const label = isJaUi.value ? preset.ja : preset.zh
  const current = (props.note?.reason ?? '').trim()
  if (current.includes(preset.zh) || current.includes(preset.ja)) return
  const next = current ? `${current}；${label}` : label
  emit('reason', next)
}
</script>

<template>
  <div class="tk-capsule" :class="{ 'is-emphasized': emphasize }">
    <div class="tk-capsule-head">
      <span class="tk-capsule-badge">
        <el-icon aria-hidden="true"><CollectionTag /></el-icon>
        {{ t('核心考点', '重要論点') }} · {{ topicName(coreTopic) }}
      </span>
      <span v-if="card" class="tk-capsule-imp" :class="`imp-${card.importance}`">
        {{ t('重要度', '重要度') }}：{{ card.importance }}
      </span>
      <span v-if="nextReview" class="tk-capsule-next">
        {{ t('下次复习', '次回予定') }}：{{ nextReview }}
      </span>
    </div>

    <p class="tk-capsule-summary"><TakkenBilingualText :content="topicSummary(coreTopic)" /></p>
    <div class="tk-capsule-hub-link">
      <RouterLink :to="{ path: '/tools/takken-notes', query: { coreTopic: coreTopic.id } }" class="text-link">
        {{ t('查阅本考点完整知识梳理与对比表', 'この論点の総まとめ・比較表を開く') }}<el-icon aria-hidden="true"><ArrowRight /></el-icon>
      </RouterLink>
    </div>

    <!-- In pure Japanese mode, keep Chinese-authored review-card notes cleanly tucked away unless toggled -->
    <div v-if="displayMode === 'ja' && card" class="tk-ja-supplement-toggle">
      <button type="button" class="tk-mini-btn" @click="showZhSupplementsInJa = !showZhSupplementsInJa">
        {{ showZhSupplementsInJa ? '中国語ノート・類題アレンジを閉じる' : '中国語ノート・比較表・類題アレンジを見る' }}
      </button>
    </div>

    <template v-if="supplementsVisible">
      <section v-if="card" class="tk-capsule-block">
        <h4><el-icon aria-hidden="true"><Reading /></el-icon>{{ t('核心法则与判题依据', 'コア原則・判断根拠（中国語解説）') }}</h4>
        <p class="tk-capsule-answer">{{ card.answer }}</p>
        <p v-for="(item, index) in card.notes ?? []" :key="index" class="takken-review-note">
          <b>{{ noteKind(item.kind) }}</b>{{ item.text }}
        </p>
      </section>

      <section v-if="card?.variants?.length" class="tk-capsule-block tk-capsule-variants">
        <h4><el-icon aria-hidden="true"><RefreshRight /></el-icon>{{ t('举一反三 · 变式自测（先想答案，再点展开）', '類題アレンジ自習（考えてからタップで確認）') }}</h4>
        <div class="tk-variant-list">
          <div v-for="(variant, index) in card.variants" :key="index" class="tk-variant-item">
            <button
              type="button"
              class="tk-variant-q"
              :aria-expanded="!!revealedVariants[index]"
              @click="toggleVariant(index)"
            >
              <span class="tk-variant-num">{{ t(`变式 ${index + 1}`, `応用 ${index + 1}`) }}</span>
              <span class="tk-variant-text">{{ variant.q }}</span>
              <span class="tk-variant-toggle">{{ revealedVariants[index] ? t('收起', '閉じる') : t('看答案', '解説を見る') }}</span>
            </button>
            <p v-if="revealedVariants[index]" class="tk-variant-a">{{ variant.a }}</p>
          </div>
        </div>
      </section>

      <section v-if="table" class="tk-capsule-block">
        <div class="tk-capsule-row-head">
          <h4>{{ t('对比速记表', '比較まとめ表') }} · {{ table.title }}</h4>
          <button type="button" class="tk-mini-btn" @click="tableCovered = !tableCovered">
            {{ tableCovered ? t('显示完整答案', 'すべて表示') : t('遮挡自测', '隠してチェック') }}
          </button>
        </div>
        <TakkenReviewTable :table="table" :covered="tableCovered" />
        <p class="takken-review-hint">{{ t('条文依据', '根拠条文') }}：{{ table.law }}</p>
      </section>

      <section v-if="card?.confusions?.length" class="tk-capsule-block">
        <h4><el-icon aria-hidden="true"><WarningFilled /></el-icon>{{ t('易混陷阱对照', '混同しやすいひっかけ') }}</h4>
        <ul class="tk-capsule-list">
          <li v-for="(item, index) in card.confusions" :key="index">{{ item }}</li>
        </ul>
      </section>
    </template>

    <section v-if="emphasize || note?.reason" class="tk-capsule-block tk-capsule-reason">
      <h4>{{ t('3 秒记录错因（下次复习直接提醒自己）', '間違い原因メモ（次回復習で表示）') }}</h4>
      <div class="tk-reason-chips">
        <button
          v-for="preset in REASON_PRESETS_BILINGUAL"
          :key="preset.zh"
          type="button"
          class="tk-reason-chip"
          :class="{ active: (note?.reason ?? '').includes(preset.zh) || (note?.reason ?? '').includes(preset.ja) }"
          @click="appendPresetReason(preset)"
        >
          {{ both(preset) }}
        </button>
      </div>
      <textarea
        class="takken-reason"
        rows="2"
        :aria-label="t('错因笔记', '間違い原因メモ')"
        :placeholder="t('补充错因：漏看了哪个关键词、要件或例外？', '見落としたキーワード・要件・ただし書をメモ')"
        :value="note?.reason ?? ''"
        @input="emit('reason', ($event.target as HTMLTextAreaElement).value)"
      />
    </section>

    <details v-if="relatedTopics.length" class="tk-capsule-notes">
      <summary>
        <span>{{ t(`展开配套知识点精讲（${relatedTopics.length} 篇考点速查）`, `関連要点ノートを開く（${relatedTopics.length} 件）`) }}</span>
      </summary>
      <div class="tk-capsule-notes-body">
        <article v-for="topic in relatedTopics" :key="topic.id" class="tk-inline-topic">
          <h5><TakkenBilingualText :content="topic.title" /></h5>
          <div v-for="(section, sIdx) in topic.sections" :key="sIdx" class="tk-inline-section">
            <strong>{{ heading(section.heading) }}</strong>
            <template v-for="(block, bIdx) in section.blocks" :key="bIdx">
              <p v-if="block.type === 'text'"><TakkenBilingualText :content="block.content" /></p>
              <ul v-else-if="block.type === 'list' && block.style === 'unordered'">
                <li v-for="(item, iIdx) in block.items" :key="iIdx"><TakkenBilingualText :content="item" /></li>
              </ul>
              <ol v-else-if="block.type === 'list' && block.style === 'ordered'">
                <li v-for="(item, iIdx) in block.items" :key="iIdx"><TakkenBilingualText :content="item" /></li>
              </ol>
              <div v-else-if="block.type === 'mnemonic'" class="takken-mnemonic-block">
                <el-icon><Star /></el-icon><TakkenBilingualText :content="block.content" />
              </div>
              <div v-else-if="block.type === 'trap'" class="takken-trap-block">
                <el-icon><WarningFilled /></el-icon><TakkenBilingualText :content="block.content" />
              </div>
              <div v-else-if="block.type === 'table'" class="takken-table" :style="{ '--takken-table-cols': block.headers.length }">
                <div class="takken-table-row takken-table-row--head">
                  <div v-for="(header, hIdx) in block.headers" :key="hIdx" class="takken-table-cell">
                    <TakkenBilingualText :content="header" />
                  </div>
                </div>
                <div v-for="(row, rIdx) in block.rows" :key="rIdx" class="takken-table-row">
                  <div v-for="(cell, cIdx) in row" :key="cIdx" class="takken-table-cell">
                    <span class="takken-table-cell-label">{{ block.headers[cIdx] ? content(block.headers[cIdx]) : '' }}</span>
                    <TakkenBilingualText :content="cell" />
                  </div>
                </div>
              </div>
            </template>
          </div>
        </article>
      </div>
    </details>

    <div v-if="(transferCardCount ?? 0) > 0 || (transferQuestions && transferQuestions.length > 0)" class="tk-transfer-bar">
      <template v-if="(transferCardCount ?? 0) > 0">
        <div class="tk-transfer-copy">
          <strong>{{ t('举一反三 · 同考点迁移验证', '類題ドリル · 同一論点で定着チェック') }}</strong>
          <span>{{ t(`不背原题，立刻用「${topicName(coreTopic)}」的其他年份真题检验是否真正掌握`, `「${topicName(coreTopic)}」の別年度過去問で応用力をその場で確認`) }}</span>
        </div>
        <button
          type="button"
          class="tk-transfer-btn"
          :disabled="transferInjected"
          @click="emit('injectTransfer')"
        >
          {{ transferInjected ? t('已加入接下来的队列 ✓', '次のキューに追加済み ✓') : t(`插队加练 ${transferCardCount} 张同考点卡`, `同論点の肢を ${transferCardCount} 枚追加`) }}
        </button>
      </template>

      <template v-if="transferQuestions && transferQuestions.length > 0">
        <div class="tk-transfer-copy">
          <strong>{{ t('举一反三 · 同考点同类真题', '類題演習 · 同一論点の別年度過去問') }}</strong>
          <span>{{ t(`换一道「${topicName(coreTopic)}」真题趁热打铁：`, `同じ「${topicName(coreTopic)}」の別問題に挑戦：`) }}</span>
        </div>
        <div class="tk-transfer-links">
          <button
            v-for="sibling in transferQuestions"
            :key="sibling.id"
            type="button"
            class="tk-transfer-chip"
            @click="emit('jumpQuestion', sibling.id)"
          >
            {{ sibling.title }}
            <el-icon aria-hidden="true"><ArrowRight /></el-icon>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>
