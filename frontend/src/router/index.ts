import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import { ElMessage } from 'element-plus'
import PublicLayout from '@/layouts/PublicLayout.vue'
import { useSettingsStore } from '@/stores/settings'
import { loadTakkenData } from '@/utils/takkenData'
import { loadExamBank } from '@/utils/examEngine'
import type { ManagedExamId } from '@/types/exam'

// The takken bank lives in MySQL behind an API. Load it before entering any takken route so the views
// can read it synchronously; on failure still enter the route (pages show their empty state) and tell
// the user, rather than trapping them on the previous page.
async function ensureTakkenData() {
  try {
    await loadTakkenData()
  } catch {
    ElMessage.error(useSettingsStore().text({
      'zh-CN': '题库加载失败，请检查网络后刷新重试',
      'ja-JP': '問題データを読み込めませんでした。通信環境を確認してページを再読み込みしてください',
    }))
  }
}

function ensureExamData(examId: ManagedExamId) {
  return async () => {
    try {
      await loadExamBank(examId)
    } catch {
      ElMessage.error(useSettingsStore().text({
        'zh-CN': '题库加载失败，请刷新重试',
        'ja-JP': '問題データを読み込めませんでした。ページを再読み込みしてください',
      }))
    }
  }
}

// /tools/takken used to be the whole-question quiz, so bookmarked or shared links that pick a filter or
// a question belong there now.
function forwardQuizLinks(to: RouteLocationNormalized) {
  const quizKeys = ['mode', 'category', 'tag', 'question']
  return quizKeys.some((key) => key in to.query) ? { name: 'takken-quiz', query: to.query } : true
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, behavior: 'smooth', top: 90 }
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      component: PublicLayout,
      children: [
        { path: '', name: 'home', component: () => import('@/views/ExamHubView.vue'), meta: { title: { zh: '考证训练营', ja: '資格試験トレーニング' } } },
        { path: 'toolbox', name: 'toolbox', component: () => import('@/views/HomeView.vue'), meta: { title: { zh: '实用工具箱', ja: '実用ツールボックス' } } },
        { path: 'tools', redirect: (to) => ({ path: '/toolbox', query: to.query }) },

        // Basic Information Technology Engineer (FE)
        { path: 'exam/fe', name: 'fe-study', beforeEnter: ensureExamData('fe'), component: () => import('@/views/ExamStudyView.vue'), props: { examId: 'fe' }, meta: { title: { zh: '基本情报 FE · 每日学习', ja: '基本情報 FE · 毎日演習' } } },
        { path: 'exam/fe/map', name: 'fe-map', beforeEnter: ensureExamData('fe'), component: () => import('@/views/ExamMapView.vue'), props: { examId: 'fe' }, meta: { title: { zh: '基本情报 FE · 考点地图', ja: '基本情報 FE · 論点マップ' } } },
        { path: 'exam/fe/mock', name: 'fe-mock', beforeEnter: ensureExamData('fe'), component: () => import('@/views/ExamMockView.vue'), props: { examId: 'fe' }, meta: { title: { zh: '基本情报 FE · 模拟考', ja: '基本情報 FE · 模擬試験' } } },
        { path: 'exam/fe/notes', name: 'fe-notes', beforeEnter: ensureExamData('fe'), component: () => import('@/views/ExamNotesView.vue'), props: { examId: 'fe' }, meta: { title: { zh: '基本情报 FE · 知识梳理', ja: '基本情報 FE · 論点まとめ' } } },

        // Nissho Boki (Level 3 + Level 2)
        { path: 'exam/boki', name: 'boki-study', beforeEnter: ensureExamData('boki'), component: () => import('@/views/ExamStudyView.vue'), props: { examId: 'boki' }, meta: { title: { zh: '日商簿记 · 每日学习', ja: '日商簿記 · 毎日演習' } } },
        { path: 'exam/boki/journal', name: 'boki-journal', beforeEnter: ensureExamData('boki'), component: () => import('@/views/BokiJournalView.vue'), meta: { title: { zh: '日商簿记 · 交互式分录特训', ja: '日商簿記 · 対話式仕訳特訓' } } },
        { path: 'exam/boki/map', name: 'boki-map', beforeEnter: ensureExamData('boki'), component: () => import('@/views/ExamMapView.vue'), props: { examId: 'boki' }, meta: { title: { zh: '日商簿记 · 考点地图', ja: '日商簿記 · 論点マップ' } } },
        { path: 'exam/boki/mock', name: 'boki-mock', beforeEnter: ensureExamData('boki'), component: () => import('@/views/ExamMockView.vue'), props: { examId: 'boki' }, meta: { title: { zh: '日商簿记 · 模拟考', ja: '日商簿記 · 模擬試験' } } },
        { path: 'exam/boki/notes', name: 'boki-notes', beforeEnter: ensureExamData('boki'), component: () => import('@/views/ExamNotesView.vue'), props: { examId: 'boki' }, meta: { title: { zh: '日商簿记 · 知识梳理与科目速查', ja: '日商簿記 · 論点まとめ＆勘定科目' } } },

        // Original 6 practical tools (100% preserved)
        { path: 'tools/highly-skilled', name: 'highly-skilled', component: () => import('@/views/HighlySkilledView.vue'), meta: { title: { zh: '高度人才积分计算', ja: '高度人材ポイント計算' } } },
        { path: 'tools/permanent-residence', redirect: '/toolbox' },
        { path: 'tools/rental-cost', name: 'rental-cost', component: () => import('@/views/RentalCostView.vue'), meta: { title: { zh: '租房初期费用诊断', ja: '賃貸初期費用診断' } } },
        { path: 'tools/purchase-yield', name: 'purchase-yield', component: () => import('@/views/PurchaseYieldView.vue'), meta: { title: { zh: '买房费用与回报率', ja: '購入費用・利回り計算' } } },
        { path: 'tools/japan-date', name: 'japan-date', component: () => import('@/views/JapanDateView.vue'), meta: { title: { zh: '日本日期与工作日', ja: '日本の日付・営業日計算' } } },
        { path: 'tools/pay', name: 'pay', component: () => import('@/views/PayView.vue'), meta: { title: { zh: '工资与役员报酬', ja: '給与・役員報酬' } } },
        // Addresses of the pages that /tools/pay replaced; bookmarks and sent links keep working.
        { path: 'tools/salary', redirect: '/tools/pay' },
        { path: 'tools/executive-compensation', redirect: '/tools/pay?type=executive' },
        { path: 'tools/payroll', redirect: '/tools/pay' },
        { path: 'tools/standard-remuneration', redirect: '/tools/pay' },
        { path: 'tools/pension', redirect: '/toolbox' },
        { path: 'tools/stay-days', name: 'stay-days', component: () => import('@/views/StayDaysView.vue'), meta: { title: { zh: '在日天数与出入境记录', ja: '在日日数・出入国記録' } } },

        // Takken (5-question exemption 45Q suite)
        { path: 'tools/takken', name: 'takken', beforeEnter: [forwardQuizLinks, ensureTakkenData], component: () => import('@/views/TakkenTrainView.vue'), meta: { title: { zh: '宅建每日学习', ja: '宅建毎日トレーニング' } } },
        { path: 'tools/takken-map', name: 'takken-map', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenMapView.vue'), meta: { title: { zh: '宅建考点地图', ja: '宅建論点マップ' } } },
        { path: 'tools/takken-mock', name: 'takken-mock', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenMockView.vue'), meta: { title: { zh: '宅建45题模拟考（5问免除）', ja: '宅建45問模擬試験（5問免除）' } } },
        { path: 'tools/takken-quiz', name: 'takken-quiz', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenQuizView.vue'), meta: { title: { zh: '宅建整题练习', ja: '宅建過去問演習' } } },
        { path: 'tools/takken-notes', name: 'takken-notes', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenTopicsView.vue'), meta: { title: { zh: '宅建考点速查', ja: '宅建要点整理' } } },
        { path: 'tools/takken-analysis', name: 'takken-analysis', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenAnalysisView.vue'), meta: { title: { zh: '宅建薄弱分析', ja: '宅建弱点分析' } } },
        { path: 'tools/takken-desk', name: 'takken-desk', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenDeskGameView.vue'), meta: { title: { zh: '宅建签约检问所', ja: '宅建 契約検問所' } } },
        { path: 'tools/takken-audit', redirect: '/tools/takken-desk' },
        { path: 'tools/highly-skilled-pr', redirect: '/tools/highly-skilled' },
        { path: 'tools/j-skip', redirect: '/tools/highly-skilled' },
        { path: 'guide', redirect: '/' },
        { path: 'privacy', name: 'privacy', component: () => import('@/views/LegalView.vue'), props: { page: 'privacy' }, meta: { title: { zh: '隐私政策', ja: 'プライバシーポリシー' } } },
        { path: 'terms', name: 'terms', component: () => import('@/views/LegalView.vue'), props: { page: 'terms' }, meta: { title: { zh: '使用条款', ja: '利用規約' } } },
        { path: 'disclaimer', name: 'disclaimer', component: () => import('@/views/LegalView.vue'), props: { page: 'disclaimer' }, meta: { title: { zh: '免责声明', ja: '免責事項' } } },
        { path: ':pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue'), meta: { title: { zh: '页面未找到', ja: 'ページが見つかりません' } } },
      ],
    },
  ],
})

export default router
