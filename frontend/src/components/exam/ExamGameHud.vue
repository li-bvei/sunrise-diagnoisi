<script setup lang="ts">
import { computed } from 'vue'
import { getDailyGoals, getLevelInfo, useExamGame, type GameExamId } from '@/utils/examGame'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  examId?: GameExamId
  compact?: boolean
}>()

const { t } = useTakkenDisplay()
const { state, lastOutcome, toggleMute } = useExamGame()

const levelInfo = computed(() => getLevelInfo(state.totalXp))
const dailyGoals = computed(() => getDailyGoals(state))
const goalsDoneCount = computed(() => dailyGoals.value.filter((g) => g.done).length)
const examXp = computed(() => (props.examId ? state.xpByExam[props.examId] ?? 0 : state.totalXp))

const toastText = computed(() => {
  const ev = lastOutcome.value
  if (!ev) return ''
  if (ev.leveledUp) {
    return t(`升级 Lv.${ev.newLevel} · +${ev.xpGained} XP`, `レベルアップ Lv.${ev.newLevel}・+${ev.xpGained} XP`)
  }
  if (ev.dailyBonusGained > 0) {
    return t(`今日 3 目标全达成 · +${ev.xpGained} XP`, `本日の目標すべて達成・+${ev.xpGained} XP`)
  }
  if (ev.isComboMilestone) {
    return t(`${ev.combo} 连击达成 · +${ev.xpGained} XP`, `${ev.combo} 連続正解・+${ev.xpGained} XP`)
  }
  if (ev.combo > 0) {
    return t(`+${ev.xpGained} XP · ${ev.combo} 连击`, `+${ev.xpGained} XP・${ev.combo} 連続`)
  }
  return t(`+${ev.xpGained} XP · 复盘记牢`, `+${ev.xpGained} XP・復習で定着`)
})
</script>

<template>
  <div class="game-hud" :class="{ compact }">
    <div class="game-hud-main">
      <div class="game-level-box">
        <span class="game-level-pill">Lv.{{ levelInfo.level }}</span>
        <div class="game-level-meta">
          <div class="game-level-top">
            <strong>{{ t(levelInfo.rank.zh, levelInfo.rank.ja) }}</strong>
            <span class="game-xp-text">{{ state.totalXp }} XP</span>
          </div>
          <div class="game-xp-bar" role="progressbar" :aria-valuenow="levelInfo.percent" aria-valuemin="0" aria-valuemax="100">
            <span :style="{ width: `${levelInfo.percent}%` }" />
          </div>
        </div>
      </div>

      <div class="game-hud-badges">
        <span class="game-chip combo" :class="{ hot: state.combo >= 3, blazing: state.combo >= 5 }">
          <span aria-hidden="true">🔥</span>
          <strong>{{ state.combo }}</strong>
          <em>{{ t('连击', '連続') }}</em>
        </span>

        <span class="game-chip streak">
          <span aria-hidden="true">📅</span>
          <strong>{{ state.streakDays }}</strong>
          <em>{{ t('天打卡', '日継続') }}</em>
        </span>

        <span v-if="!compact && examId" class="game-chip exam-xp">
          <em>{{ t('本科', '本科目') }}</em>
          <strong>{{ examXp }} XP</strong>
        </span>

        <button
          type="button"
          class="game-sound-btn"
          :class="{ muted: state.soundMuted }"
          :aria-label="state.soundMuted ? t('开启音效', '効果音をオン') : t('静音', 'ミュート')"
          :title="state.soundMuted ? t('开启音效', '効果音をオン') : t('静音', 'ミュート')"
          @click="toggleMute"
        >
          {{ state.soundMuted ? '🔇' : '🔊' }}
        </button>
      </div>
    </div>

    <div v-if="!compact" class="game-goals-row">
      <span class="game-goals-title">
        {{ t(`今日打卡 ${goalsDoneCount}/3`, `本日の目標 ${goalsDoneCount}/3`) }}
      </span>
      <div class="game-goals-list">
        <span v-for="goal in dailyGoals" :key="goal.id" class="game-goal-pill" :class="{ done: goal.done }">
          <i>{{ goal.done ? '✓' : '○' }}</i>
          {{ t(goal.label.zh, goal.label.ja) }}
          <em>{{ goal.current }}/{{ goal.target }}</em>
        </span>
      </div>
    </div>

    <Transition name="game-toast">
      <div
        v-if="lastOutcome"
        :key="lastOutcome.at"
        class="game-toast"
        :class="{
          levelup: lastOutcome.leveledUp,
          milestone: lastOutcome.isComboMilestone,
          wrong: lastOutcome.sound === 'wrong',
        }"
        aria-live="polite"
      >
        {{ toastText }}
      </div>
    </Transition>
  </div>
</template>
