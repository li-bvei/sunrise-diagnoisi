<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSettingsStore } from '@/stores/settings'
import { tools } from '@/data/tools'

const settings = useSettingsStore()
const router = useRouter()

const menuOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)

const utilityTools = computed(() => tools.filter((item) => item.id !== 'takken'))

const copy = computed(() => settings.locale === 'zh-CN' ? {
  brand: '考证训练营',
  toolbox: '实用工具',
  allTools: '查看全部实用工具',
} : {
  brand: '資格試験トレーニング',
  toolbox: '実用ツール',
  allTools: '実用ツール一覧を見る',
})

function openRoute(path?: string) {
  menuOpen.value = false
  if (path) void router.push(path)
}

function handleOutsideClick(event: MouseEvent) {
  if (!menuOpen.value) return
  if (menuRef.value && event.target instanceof Node && !menuRef.value.contains(event.target)) {
    menuOpen.value = false
  }
}

onMounted(() => document.addEventListener('click', handleOutsideClick))
onUnmounted(() => document.removeEventListener('click', handleOutsideClick))
</script>

<template>
  <header class="site-header toolbox-header">
    <div class="container header-inner">
      <RouterLink class="toolbox-brand" to="/">{{ copy.brand }}</RouterLink>

      <div class="header-right-actions">
        <div ref="menuRef" class="header-utility-menu">
          <button
            type="button"
            class="header-utility-trigger"
            :aria-expanded="menuOpen"
            @click="menuOpen = !menuOpen"
          >
            {{ copy.toolbox }}
            <span class="caret" aria-hidden="true">▾</span>
          </button>
          <div v-if="menuOpen" class="header-utility-dropdown" role="menu">
            <button
              v-for="item in utilityTools"
              :key="item.id"
              type="button"
              class="header-utility-item"
              role="menuitem"
              @click="openRoute(item.route)"
            >
              {{ settings.text(item.name) }}
            </button>
            <div class="header-utility-divider" />
            <button type="button" class="header-utility-item all" role="menuitem" @click="openRoute('/toolbox')">
              {{ copy.allTools }}
            </button>
          </div>
        </div>

        <div class="language-switch" aria-label="Language">
          <button :class="{ active: settings.locale === 'zh-CN' }" type="button" @click="settings.setLocale('zh-CN')">中文</button>
          <button :class="{ active: settings.locale === 'ja-JP' }" type="button" @click="settings.setLocale('ja-JP')">日本語</button>
        </div>
      </div>
    </div>
  </header>
</template>
