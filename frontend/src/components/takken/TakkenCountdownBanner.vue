<script setup lang="ts">
import { computed, ref } from 'vue'
import { getTakkenCountdown, setTakkenExamDate } from '@/utils/takkenProfile'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  unmasteredCards?: number
  compact?: boolean
}>()

const { t } = useTakkenDisplay()
const version = ref(0)
const editing = ref(false)

const info = computed(() => {
  void version.value
  return getTakkenCountdown(props.unmasteredCards ?? 600)
})

const dateModel = computed({
  get: () => info.value.examDate,
  set: (value: string | null) => {
    setTakkenExamDate(value || null)
    version.value += 1
    editing.value = false
  },
})

function resetDefault() {
  setTakkenExamDate(null)
  version.value += 1
  editing.value = false
}

const formattedDate = computed(() => info.value.examDate.replace(/-/g, '/'))
</script>

<template>
  <section class="tk-countdown-banner" :class="[info.phase, { compact }]">
    <div class="tk-countdown-left">
      <div class="tk-countdown-days">
        <span class="tk-countdown-tag">{{ t(info.phaseLabel.zh, info.phaseLabel.ja) }}</span>
        <div class="tk-countdown-num-row">
          <template v-if="info.daysLeft > 0">
            <span class="tk-countdown-prefix">{{ t('距离宅建本试验还有', '宅建本試験まであと') }}</span>
            <strong>{{ info.daysLeft }}</strong>
            <span class="tk-countdown-unit">{{ t('天', '日') }}</span>
          </template>
          <template v-else-if="info.daysLeft === 0">
            <strong>{{ t('今天就是宅建考试日！加油！', '本日が宅建本試験です！') }}</strong>
          </template>
          <template v-else>
            <span class="tk-countdown-prefix">{{ t('目标日期已过', '設定日から経過') }}</span>
            <strong>{{ Math.abs(info.daysLeft) }}</strong>
            <span class="tk-countdown-unit">{{ t('天', '日') }}</span>
          </template>
        </div>
      </div>
      <div class="tk-countdown-sub">
        <span>{{ t(`目标考试日：${formattedDate}`, `目標試験日：${formattedDate}`) }}</span>
        <span v-if="!compact && info.daysLeft > 0">
          · {{ t(`按剩余天数建议每天练 ${info.recommendedDailyCards} 张判断卡`, `残り日数目安：毎日 ${info.recommendedDailyCards} 肢`) }}
        </span>
      </div>
    </div>

    <div v-if="!compact" class="tk-countdown-right">
      <template v-if="editing">
        <el-date-picker
          v-model="dateModel"
          type="date"
          size="small"
          value-format="YYYY-MM-DD"
          format="YYYY/MM/DD"
          :placeholder="t('选择考试日期', '試験日を選択')"
        />
        <button v-if="info.isCustom" type="button" class="tk-mini-btn" @click="resetDefault">
          {{ t('恢复默认', '標準に戻す') }}
        </button>
      </template>
      <button v-else type="button" class="tk-mini-btn" @click="editing = true">
        {{ t('调整日期', '日程変更') }}
      </button>
    </div>
  </section>
</template>
