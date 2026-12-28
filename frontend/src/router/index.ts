import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import { ElMessage } from 'element-plus'
import PublicLayout from '@/layouts/PublicLayout.vue'
import { useSettingsStore } from '@/stores/settings'
import { loadTakkenData } from '@/utils/takkenData'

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
        { path: '', name: 'home', component: () => import('@/views/HomeView.vue'), meta: { title: { zh: '工具箱', ja: 'ツールボックス' } } },
        { path: 'tools', redirect: (to) => ({ path: '/', query: to.query }) },
        { path: 'tools/highly-skilled', name: 'highly-skilled', component: () => import('@/views/HighlySkilledView.vue'), meta: { title: { zh: '高度人才积分计算', ja: '高度人材ポイント計算' } } },
        { path: 'tools/permanent-residence', redirect: '/' },
        { path: 'tools/rental-cost', name: 'rental-cost', component: () => import('@/views/RentalCostView.vue'), meta: { title: { zh: '租房初期费用诊断', ja: '賃貸初期費用診断' } } },
        { path: 'tools/purchase-yield', name: 'purchase-yield', component: () => import('@/views/PurchaseYieldView.vue'), meta: { title: { zh: '买房费用与回报率', ja: '購入費用・利回り計算' } } },
        { path: 'tools/japan-date', name: 'japan-date', component: () => import('@/views/JapanDateView.vue'), meta: { title: { zh: '日本日期与工作日', ja: '日本の日付・営業日計算' } } },
        { path: 'tools/pay', name: 'pay', component: () => import('@/views/PayView.vue'), meta: { title: { zh: '工资与役员报酬', ja: '給与・役員報酬' } } },
        // Addresses of the pages that /tools/pay replaced; bookmarks and sent links keep working.
        { path: 'tools/salary', redirect: '/tools/pay' },
        { path: 'tools/executive-compensation', redirect: '/tools/pay?type=executive' },
        { path: 'tools/payroll', redirect: '/tools/pay' },
        { path: 'tools/standard-remuneration', redirect: '/tools/pay' },
        { path: 'tools/pension', redirect: '/tools' },
        { path: 'tools/stay-days', name: 'stay-days', component: () => import('@/views/StayDaysView.vue'), meta: { title: { zh: '在日天数与出入境记录', ja: '在日日数・出入国記録' } } },
        { path: 'tools/takken', name: 'takken', beforeEnter: [forwardQuizLinks, ensureTakkenData], component: () => import('@/views/TakkenTrainView.vue'), meta: { title: { zh: '宅建每日学习', ja: '宅建毎日トレーニング' } } },
        { path: 'tools/takken-map', name: 'takken-map', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenMapView.vue'), meta: { title: { zh: '宅建考点地图', ja: '宅建論点マップ' } } },
        { path: 'tools/takken-mock', name: 'takken-mock', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenMockView.vue'), meta: { title: { zh: '宅建45题模拟考（5问免除）', ja: '宅建45問模擬試験（5問免除）' } } },
        { path: 'tools/takken-quiz', name: 'takken-quiz', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenQuizView.vue'), meta: { title: { zh: '宅建整题练习', ja: '宅建過去問演習' } } },
        { path: 'tools/takken-notes', name: 'takken-notes', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenTopicsView.vue'), meta: { title: { zh: '宅建考点速查', ja: '宅建要点整理' } } },
        { path: 'tools/takken-analysis', name: 'takken-analysis', beforeEnter: ensureTakkenData, component: () => import('@/views/TakkenAnalysisView.vue'), meta: { title: { zh: '宅建薄弱分析', ja: '宅建弱点分析' } } },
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
