import type { TakkenAttemptMap, TakkenQuestion } from '@/types/takken'
import type { WantedImpostorSeed } from '@/utils/takkenDeskMeta'
import { buildTakkenCards, groupExplainByOption, readStemAsk, type TakkenCard } from '@/utils/takkenCards'
import { classifyTakkenTag, type TakkenCategory } from '@/utils/takkenCategories'
import { resolveCoreTopic, TAKKEN_CORE_TOPICS, type TakkenCoreTopic } from '@/utils/takkenKnowledge'
import { buildTakkenMockProfile } from '@/utils/takkenProfile'
import { splitTakkenExplain } from '@/utils/takkenQuestionModel'
import { isDueToday, isMastered, needsReview } from '@/utils/takkenStorage'

export type DeskBankMode =
  | 'bank-smart'
  | 'bank-mock-wrong'
  | 'bank-kenri'
  | 'bank-hourei'
  | 'bank-gyouhou'
  | 'bank-zei'

export interface DeskBankModeMeta {
  id: DeskBankMode
  accent: 'nightmare' | 'veteran' | 'rookie'
  badgeZh: string
  badgeJa: string
  titleZh: string
  titleJa: string
  descZh: string
  descJa: string
}

export const DESK_BANK_MODES: DeskBankModeMeta[] = [
  {
    id: 'bank-smart',
    accent: 'nightmare',
    badgeZh: '528 题直连 · 智能弱项',
    badgeJa: '全528問直結・弱点自動編成',
    titleZh: 'DB-AUTO · 智能随机夜班（6 案）',
    titleJa: 'DB-AUTO・スマート混成シフト（6件）',
    descZh: '融合精制剧情案卷与全库 528 题智能抽样，按四科比例与模考薄弱项动态派发来访者，裁决自动同步每日复习队列。',
    descJa: '厳選ストーリー案件と全528問DBを融合編成。4科目配分と模試弱点に応じて自動出題し、結果は復習キューへ同期。',
  },
  {
    id: 'bank-mock-wrong',
    accent: 'nightmare',
    badgeZh: '联动 6 次模考错题',
    badgeJa: '模試ミス問題 集中摘発',
    titleZh: 'DB-MOCK · 模考错题清剿班（6 案）',
    titleJa: 'DB-MOCK・模試誤答リベンジシフト（6件）',
    descZh: '专抽你 6 次真实模考中失分的薄弱考点化为高危黑心嫌犯上门，识破后大概率触发 3D 检查站拦截战。',
    descJa: '過去の模試で失点した論点を優先的に悪徳容疑者として編成。見破ると高確率で3D検問所の迎撃戦が発生。',
  },
  {
    id: 'bank-kenri',
    accent: 'veteran',
    badgeZh: '权利关系・民法',
    badgeJa: '権利関係・民法',
    titleZh: 'DB-01 · 权利关系（民法・借地借家・区分）',
    titleJa: 'DB-01・権利関係（民法・借地借家・区分）',
    descZh: '民法、借地借家、区分所有、不动产登记专项夜班。',
    descJa: '民法・借地借家法・区分所有法・不動産登記法の集中審査。',
  },
  {
    id: 'bank-hourei',
    accent: 'veteran',
    badgeZh: '法令制限・建基法',
    badgeJa: '法令上の制限・建基法',
    titleZh: 'DB-02 · 法令制限（都计・建基・农地・盛土）',
    titleJa: 'DB-02・法令上の制限（都計・建築・農地・盛土）',
    descZh: '都市计划法、建筑基准法、国土法、农地法、盛土规制法专项夜班。',
    descJa: '都市計画法・建築基準法・国土法・農地法・盛土規制法の許可・数値監査。',
  },
  {
    id: 'bank-gyouhou',
    accent: 'rookie',
    badgeZh: '宅建业法（20 题核心）',
    badgeJa: '宅建業法（20問の中核）',
    titleZh: 'DB-03 · 宅建业法全考点夜班',
    titleJa: 'DB-03・宅建業法 全論点シフト',
    descZh: '覆盖免许、宅建士、35/37 条书面、8 种限制、报酬上限与保证金。',
    descJa: '免許・宅建士・35/37条書面・8種制限・報酬額・保証金まで網羅。',
  },
  {
    id: 'bank-zei',
    accent: 'rookie',
    badgeZh: '税法・价格评定',
    badgeJa: '税・価格評定',
    titleZh: 'DB-04 · 税法与地价公示・鉴定评价专项班',
    titleJa: 'DB-04・税法・地価公示・鑑定評価シフト',
    descZh: '国税、地方税、不动产取得税、固定资产税及地价公示/鉴定评价专项。',
    descJa: '国税・地方税・不動産取得税・固定資産税・地価公示・鑑定評価の集中審査。',
  },
]

export interface GeneratedDeskSlot {
  id: string
  icon: string
  tagZh: string
  tagJa: string
  /** Headline: `big` is the Japanese one. */
  big: string
  bigZh: string
  subZh: string
  subJa: string
  rawJa?: string
}

export interface GeneratedDeskArtifact {
  id: string
  kind: 'badge' | 'contract' | 'map' | 'tax' | 'blueprint' | 'receipt'
  titleZh: string
  titleJa: string
  serial: string
  x: number
  y: number
  rot: number
  slots: GeneratedDeskSlot[]
}

export interface GeneratedIntercomExchange {
  askZh: string
  askJa: string
  replyZh: string
  replyJa: string
  triggersStress: boolean
  isKeyClue: boolean
}

export interface GeneratedConvictionOption {
  id: string
  zh: string
  ja: string
}

export interface GeneratedDeskCase {
  id: string
  shiftId: string
  coreTopicId: string
  clock: string
  breachRisk: boolean
  radarHintZh: string
  radarHintJa: string
  sourceQuestionId?: string
  sourceTitle?: string
  caseMemoJa?: string
  wantedId?: string
  codenameZh?: string
  codenameJa?: string
  visitor: {
    nameZh: string
    nameJa: string
    roleZh: string
    roleJa: string
    avatarStyle: string
    speechZh: string
    speechJa: string
  }
  intercomByDim: Record<'identity' | 'numbers' | 'property' | 'procedure' | 'special', GeneratedIntercomExchange>
  phoneChecks: Record<'110' | '220' | '330', { zh: string; ja: string }>
  uvSecret: {
    artifactId: string
    slotId: string
    textZh: string
    textJa: string
  }
  artifacts: GeneratedDeskArtifact[]
  isFake: boolean
  faultFieldId: string | null
  correctConvictionId: string | null
  convictionOptions: GeneratedConvictionOption[]
  verdictTitleZh: string
  verdictTitleJa: string
  explainZh: string
  explainJa: string
  lawRefZh: string
  lawRefJa: string
}

type CatCode = 'kenri' | 'hourei' | 'zei' | 'gyouhou'

function toCatCode(category: TakkenCategory): CatCode {
  if (category === '权利关系') return 'kenri'
  if (category === '法令上的限制') return 'hourei'
  if (category === '税に関する法令') return 'zei'
  return 'gyouhou'
}

interface VisitorPersona {
  avatarStyle: string
  nameZh: string
  nameJa: string
  roleZh: string
  roleJa: string
  categories: CatCode[]
}

const PERSONA_POOL: VisitorPersona[] = [
  { avatarStyle: 'suit-dark', categories: ['gyouhou', 'kenri'], nameZh: '黑田 健一', nameJa: '黒田 健一', roleZh: '不动产商事 社长', roleJa: '不動産商事 社長' },
  { avatarStyle: 'blazer-blue', categories: ['gyouhou'], nameZh: '佐佐木 麻衣', nameJa: '佐々木 麻衣', roleZh: '专任宅建士', roleJa: '専任宅建士' },
  { avatarStyle: 'suit-brown', categories: ['gyouhou', 'zei'], nameZh: '高桥 豪', nameJa: '高橋 豪', roleZh: '中介门店 店长', roleJa: '仲介店舗 店長' },
  { avatarStyle: 'helmet', categories: ['hourei'], nameZh: '黑木 铁男', nameJa: '黒木 鉄男', roleZh: '开发施工 监理', roleJa: '開発施工 監理' },
  { avatarStyle: 'attorney', categories: ['kenri'], nameZh: '神崎 律子', nameJa: '神崎 律子', roleZh: '不动产法务 顾问', roleJa: '不動産法務 顧問' },
  { avatarStyle: 'landlord-mid', categories: ['kenri', 'zei'], nameZh: '松本 健', nameJa: '松本 健', roleZh: '公寓大楼 业主', roleJa: '賃貸ビル オーナー' },
  { avatarStyle: 'glasses', categories: ['zei', 'hourei'], nameZh: '大泽 诚司', nameJa: '大澤 誠司', roleZh: '税务・评估 担当', roleJa: '税務・鑑定 担当' },
  { avatarStyle: 'elder', categories: ['hourei', 'kenri'], nameZh: '伊藤 茂', nameJa: '伊藤 茂', roleZh: '地主・委托人', roleJa: '地主・依頼人' },
  { avatarStyle: 'buyer-sharp', categories: ['gyouhou', 'kenri'], nameZh: '西村 雄大', nameJa: '西村 雄大', roleZh: '投资买主 代理', roleJa: '投資買主 代理' },
  { avatarStyle: 'exec-woman', categories: ['hourei', 'gyouhou'], nameZh: '藤原 玲奈', nameJa: '藤原 玲奈', roleZh: '开发商 课长', roleJa: 'デベロッパー 課長' },
  { avatarStyle: 'homemaker', categories: ['zei', 'kenri'], nameZh: '白石 美咲', nameJa: '白石 美咲', roleZh: '住宅买主 申办人', roleJa: '住宅買主 申込者' },
  { avatarStyle: 'casual', categories: ['gyouhou', 'kenri'], nameZh: '山本 翼', nameJa: '山本 翼', roleZh: '租赁契约 担当', roleJa: '賃貸契約 担当' },
]

const SHIFT_CLOCKS = ['21:10', '21:42', '22:18', '22:55', '23:24', '23:52']

const WARD_CODES = ['SHIBUYA', 'SHINJUKU', 'MINATO', 'CHUO', 'OSAKA', 'YOKOHAMA', 'SETAGAYA', 'KOTO']

const NATURAL_SPEECHES: Record<CatCode, { zh: string; ja: string }[]> = {
  gyouhou: [
    {
      zh: '“不好意思这么晚打扰，客户急着明早正式签约，这套宅建申报书麻烦您核验盖章。”',
      ja: '「夜分にすみません。明朝契約の案件でして、一式そろえましたので確認をお願いします。」',
    },
    {
      zh: '“店里刚整理好的契约和重要事项底稿，条件都在纸面上，今晚能直接放行吗？”',
      ja: '「店舗でまとめた契約書類と確認書です。条件は書面どおりですので、今夜中に承認いただけますか？」',
    },
    {
      zh: '“雨下太大差点赶不上末班，这份宅建业务手续我已经反复对过，应该毫无瑕疵。”',
      ja: '「大雨でぎりぎりになりました。業法上の手続きは確認済みですので、問題ないはずです。」',
    },
  ],
  kenri: [
    {
      zh: '“买卖与权利转移的协议刚在律所拟好，双方都签字了，请检问官核准放行。”',
      ja: '「当事者間で合意した権利関係の契約書一式です。条項をご確認の上、承認をお願いします。」',
    },
    {
      zh: '“这份物件权属与特约底稿比较紧急，麻烦帮我看看这几条约定有没有问题。”',
      ja: '「少し急ぎの権利移転・特約書面になります。不備がなければこのまま通していただけますか？」',
    },
    {
      zh: '“租赁与担保相关的条件我都列在两张单据上了，请按常规流程受理吧。”',
      ja: '「契約条件と特約は机上の2通に整理してあります。通常どおり受理をお願いできますか？」',
    },
  ],
  hourei: [
    {
      zh: '“工地明早七点就要进场施工，区域许可与建筑申报单都齐了，麻烦今晚批一下！”',
      ja: '「明朝一番で着工予定なんです。区域・建築の申告書は揃えましたので、今夜中に通してください！」',
    },
    {
      zh: '“这次土地开发与用途变更的备案资料我都带齐了，按规定填报的，您过目。”',
      ja: '「開発・土地利用の申請書一式をお持ちしました。法令基準どおり記載しております。」',
    },
    {
      zh: '“农地与区划相关的申报书我刚从事务所拿过来，核对无误的话请给我盖章。”',
      ja: '「区域制限と許可要件の書類です。確認が済みましたら承認印をお願いいたします。」',
    },
  ],
  zei: [
    {
      zh: '“这是不动产税额与特例控除的申报单，优惠口径我都按规定算好了，麻烦核章。”',
      ja: '「不動産の税額申告と特例適用の確認書です。軽減要件どおり計上しましたのでご確認ください。」',
    },
    {
      zh: '“不动产评定与税费核定表已经整理好了，赶在截止日前提交，请您审核。”',
      ja: '「価格評定と税務申告の書類一式です。期限前に間に合わせたく、今夜の確認をお願いします。」',
    },
  ],
}

const DOC_TITLES: Record<CatCode, { a: { zh: string; ja: string }; b: { zh: string; ja: string } }> = {
  gyouhou: {
    a: { zh: '宅建业务申报书', ja: '宅建業 業務申告書' },
    b: { zh: '重要事项・手续确认卡', ja: '重要事項・手続確認票' },
  },
  kenri: {
    a: { zh: '不动产权利契约书', ja: '不動産 権利契約書' },
    b: { zh: '特约・登记确认单', ja: '特約・登記確認票' },
  },
  hourei: {
    a: { zh: '都市・区域许可申报书', ja: '都市・区域 許可申告書' },
    b: { zh: '建筑・土地利用确认表', ja: '建築・土地利用 確認票' },
  },
  zei: {
    a: { zh: '不动产税务申报单', ja: '不動産 税務申告書' },
    b: { zh: '特例控除・评定确认卡', ja: '特例控除・評定確認票' },
  },
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]!
    arr[i] = arr[j]!
    arr[j] = tmp
  }
  return arr
}

/** Yen amounts in Chinese copy: 「800万円」 → 「800万日元」. */
function yenZh(text: string): string {
  return text.replace(/億円/g, '亿日元').replace(/([\d万亿])円/g, '$1日元')
}

/** A Japanese number badge in Chinese: 「5年間」 → 「5年」, 「6か月以内」 → 「6个月以内」, 「2分の1」 → 「2分之1」. */
function numTokenZh(token: string): string {
  return yenZh(token)
    .replace('分の', '分之')
    .replace('か月', '个月')
    .replace('週間', '周')
    .replace(/([年日])間/, '$1')
    .replace('未満', '未满')
    .replace('割', '成')
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1)}…`
}

function stripVerdictPrefixZh(text: string): string {
  return text
    .replace(/^[①②③④]\s*(?:(?:对|错|不违反|不违法|违反|违法)(?:（[^）]*）)?[。，：]?)?/, '')
    .trim()
}

function stripVerdictPrefixJa(text: string): string {
  return text
    .replace(/^[①②③④]?\s*(?:(?:正しい|誤り|違反しない|違反)(?:（[^）]*）)?[。、：])?/, '')
    .trim()
}

/**
 * Strips the exam-question prompt ("次の記述のうち、〇〇法の規定によれば、誤っているものはどれか")
 * leaving ONLY the real-world transaction premise (if any) for an in-universe intake memo!
 */
function extractInUniverseMemo(stem: string): string | undefined {
  let clean = stem.replace(/\s+/g, ' ').trim()
  clean = clean
    .replace(/(?:この|その|右の)?場合(?:に|の)?(?:おける|関する)?次の記述のうち.*$/, '')
    .replace(/次の(?:記述|アからエまで|1から4まで).*$/, '')
    .replace(/[。、]\s*$/, '')
    .trim()
  if (clean.length < 14) return undefined
  return truncateText(clean, 86)
}

/**
 * Filters out exam-meta questions (multi-case ①② comparisons, combination tables ア/イ/ウ/エ,
 * inheritance fraction tables) that read like math quizzes instead of checkpoint contract documents.
 */
function isDeskSuitableQuestion(q: TakkenQuestion): boolean {
  const ask = readStemAsk(q.stem)
  if (!ask || q.options.length !== 4) return false
  if (q.explain.includes('复数解')) return false
  if (/[①②③④]では/.test(q.stem) || /法定相続分として|正しいものはいくつあるか|正しい組合せ|ア、イ/.test(q.stem)) {
    return false
  }
  if (q.options.some((o) => o.text.length < 14 || /^[アイウエ①②③④、・\s]+$/.test(o.text) || /[①②]では/.test(o.text))) {
    return false
  }
  return true
}

function keyDimensionForTopic(topic: TakkenCoreTopic): 'identity' | 'numbers' | 'property' | 'procedure' | 'special' {
  if (topic.id.includes('menkyo') || topic.id.includes('ishi') || topic.id.includes('dairi') || topic.id.includes('souzoku')) return 'identity'
  if (topic.id.includes('houshuu') || topic.id.includes('8shu') || topic.id.includes('hoshoukin') || topic.category === '税に関する法令') return 'numbers'
  if (topic.category === '法令上的限制' || topic.id.includes('kubun') || topic.id.includes('bukken')) return 'property'
  if (topic.id.includes('35') || topic.id.includes('37') || topic.id.includes('baikai') || topic.id.includes('touki')) return 'procedure'
  return 'special'
}

function artifactKindsForCategory(category: TakkenCategory): [GeneratedDeskArtifact['kind'], GeneratedDeskArtifact['kind']] {
  if (category === '法令上的限制') return ['map', 'blueprint']
  if (category === '税に関する法令') return ['tax', 'receipt']
  if (category === '权利关系') return ['contract', 'badge']
  return ['badge', 'contract']
}

function pickDistinctPersona(category: TakkenCategory, usedAvatars: Set<string>): VisitorPersona {
  const code = toCatCode(category)
  const preferred = shuffle(PERSONA_POOL.filter((p) => !usedAvatars.has(p.avatarStyle) && p.categories.includes(code)))
  if (preferred[0]) {
    usedAvatars.add(preferred[0].avatarStyle)
    return preferred[0]
  }
  const fallback = shuffle(PERSONA_POOL.filter((p) => !usedAvatars.has(p.avatarStyle)))
  const chosen = fallback[0] ?? PERSONA_POOL[0]!
  usedAvatars.add(chosen.avatarStyle)
  return chosen
}

/* -------------------------------------------------------------------------- */
/* Smart Papers-Please Document Field Distiller (Zero Legalese Wall-of-Text!) */
/* -------------------------------------------------------------------------- */

const ENTITY_PAIRS: [RegExp, string, string][] = [
  [/重要事項説明書|35条書面|重要事項の説明/, '35条重要事项说明', '35条説明'],
  [/37条書面|契約内容を記載した書面/, '37条契约书面', '37条書面'],
  [/媒介契約|専任媒介|専属専任媒介/, '媒介契约', '媒介契約'],
  [/クーリング・オフ/, '冷静期解约', 'クーリングオフ'],
  [/手付金|解約手付/, '手付金条款', '手付金'],
  [/営業保証金|弁済業務保証金|保証協会/, '保证金供托', '保証金'],
  [/宅地建物取引士|専任の宅建士|取引士証/, '宅建士资格', '宅建士'],
  [/免許|欠格要件|廃業/, '宅建业免许', '宅建免許'],
  [/報酬|仲介手数料/, '报酬上限', '報酬額'],
  [/農地法|農地/, '农地转用', '農地転用'],
  [/市街化調整区域/, '市街化调整区域', '調整区域'],
  [/市街化区域/, '市街化区域', '市街化区域'],
  [/開発許可|開発行為/, '开发许可', '開発許可'],
  [/建築確認|建築基準法/, '建筑确认', '建築確認'],
  [/建蔽率|容積率/, '建蔽・容积率', '建蔽・容積'],
  [/盛土|宅地造成/, '盛土・造成许可', '盛土許可'],
  [/国土利用計画法|事後届出/, '国土法届出', '国土法届出'],
  [/土地区画整理|換地/, '区画整理・换地', '換地処分'],
  [/抵当権|根抵当権/, '抵当权', '抵当権'],
  [/定期建物賃貸借|定期借家/, '定期借家契约', '定期借家'],
  [/定期借地権|借地権|借地契約/, '借地权契约', '借地権'],
  [/賃貸借|賃借人|賃貸人/, '租赁契约', '賃貸借'],
  [/区分所有|管理組合|規約|建替え/, '区分所有・管理', '区分所有'],
  [/相続|遺言|遺留分/, '继承・遗嘱', '相続・遺言'],
  [/連帯保証|保証人/, '连带保证', '連帯保証'],
  [/代理|無権代理|表見代理/, '代理权限', '代理行為'],
  [/未成年|成年被後見人|被保佐人|被補助人/, '行为能力限制', '行為能力'],
  [/請負|担保責任|契約不適合/, '担保・不适合责任', '担保責任'],
  [/登記|仮登記|表示に関する登記/, '不动产登记', '不動産登記'],
  [/不動産取得税/, '不动产取得税', '不動産取得税'],
  [/固定資産税/, '固定资产税', '固定資産税'],
  [/所得税|譲渡所得|3,000万円/, '所得税特例', '所得税特例'],
  [/印紙税/, '印花税', '印紙税'],
  [/登録免許税/, '登录免许税', '登録免許税'],
  [/地価公示|鑑定評価/, '地价・鉴定评定', '地価・鑑定'],
]

const STANCE_PATTERNS: [RegExp, string, string][] = [
  [/違反する。?$/, '违反业法', '違反該当'],
  [/違反しない。?$/, '未违反业法', '違反なし'],
  [/無効(?:となる|である|とする)。?$/, '条款无效', '無効'],
  [/有効(?:となる|である|に定めることができる)。?$/, '条款有效', '有効'],
  [/対抗することができない。?$/, '不可对抗第三人', '対抗不可'],
  [/対抗することができる。?$/, '可对抗第三人', '対抗可'],
  [/取り消すことができない。?$/, '不可撤销', '取消不可'],
  [/取り消すことができる。?$/, '可撤销', '取消可'],
  [/解除することができない。?$/, '不可解除', '解除不可'],
  [/解除することができる。?$/, '可解除契约', '解除可'],
  [/請求することができない。?$/, '不可请求', '請求不可'],
  [/請求することができる。?$/, '可提出请求', '請求可'],
  [/必要はない|要しない|不要である|省略(?:することができる|できる)/, '申报免除/无需办理', '手続不要'],
  [/許可を受けなければ|許可が必要|許可を要する/, '必须取得许可', '許可必須'],
  [/届出(?:をしなければ|が必要|を要する)/, '必须提交届出', '届出必須'],
  [/しなければならない|必要がある|義務を負う|交付しなければ/, '法定义务/必须履行', '履行義務'],
  [/してはならない|できない。?$/, '禁止/不可办理', '禁止・不可'],
  [/責任を負わない|免れる/, '免除责任', '免責'],
  [/責任を負う/, '须承担责任', '責任あり'],
  [/することができる|できる。?$/, '允许办理/可设定', '実施可'],
  [/適用(?:されない|を受けない)/, '不适用特例', '適用外'],
  [/適用(?:される|を受ける)/, '适用特例/优惠', '適用可'],
]

function classifySlotField(clauseJa: string): { icon: string; tagZh: string; tagJa: string } {
  if (/免許|欠格|宅建士|専任|登録|未成年|後見|保佐|代理/.test(clauseJa)) {
    return { icon: '🪪', tagZh: '资格・主体栏', tagJa: '資格・主体欄' }
  }
  if (/手付|報酬|万円|保証金|税|控除|免税|地価|鑑定/.test(clauseJa)) {
    return { icon: '💴', tagZh: '金额・税费栏', tagJa: '金額・税額欄' }
  }
  if (/許可|届出|確認|区域|建蔽|容積|農地|盛土|換地/.test(clauseJa)) {
    return { icon: '🗺️', tagZh: '许可・区域栏', tagJa: '許可・区域欄' }
  }
  if (/書面|35条|37条|登記|交付|説明|通知|押印|記名/.test(clauseJa)) {
    return { icon: '📋', tagZh: '书面・手续栏', tagJa: '書面・手続欄' }
  }
  return { icon: '⚖️', tagZh: '特约・效力栏', tagJa: '特約・効力欄' }
}

function distillSlotFromClause(clauseJa: string, slotId: string, coreTopic: TakkenCoreTopic): GeneratedDeskSlot {
  const cleanJa = clauseJa.replace(/\s+/g, ' ').trim()
  const field = classifySlotField(cleanJa)

  // Extract numeric/legal threshold badge (e.g. "20年", "30日以内", "20%", "2,000㎡", "1,000万円")
  const numMatch = cleanJa.match(
    /(\d[\d,.\uFF10-\uFF19]*\s*(?:年以内|年以上|年未満|年間|年|か月以内|か月以上|か月|日以内|日間|週間以内|週間|％|%|割|分の\d+|万円|億円|㎡|m[2²]?|人|名))/,
  )
  const numToken = numMatch ? numMatch[1]!.replace(/\s+/g, '').replace(/m[2²]$/, '㎡') : ''

  // Detect primary domain entity
  let entityZh = coreTopic.name
  let entityJa = coreTopic.nameJa
  for (const [rx, zh, ja] of ENTITY_PAIRS) {
    if (rx.test(cleanJa)) {
      entityZh = zh
      entityJa = ja
      break
    }
  }

  // Detect legal stance/conclusion from clause
  let stanceZh = '合规申报'
  let stanceJa = '申告条件'
  for (const [rx, zh, ja] of STANCE_PATTERNS) {
    if (rx.test(cleanJa)) {
      stanceZh = zh
      stanceJa = ja
      break
    }
  }

  // Punchy scannable headline (Papers, Please style!)
  const big = numToken
    ? `${numToken} · ${stanceJa}`
    : `${entityJa} · ${stanceJa}`
  const bigZh = numToken
    ? `${numTokenZh(numToken)} · ${stanceZh}`
    : `${entityZh} · ${stanceZh}`

  // Crisp compact Japanese clause (strip boilerplate prefixes so it reads like a real contract line!)
  let compactJa = cleanJa
    .replace(/^本件(?:契約|売買|賃貸借|建物|土地)(?:が|の|において|につき)、?/, '')
    .replace(/^(?:この|その)場合において、?/, '')
    .replace(/^宅地建物取引業者([Ａ-ＺA-Z]?)は、?/, '業者$1：')
    .replace(/^宅地建物取引業者([Ａ-ＺA-Z]?)が、?/, '業者$1が')
  compactJa = truncateText(compactJa, 54)

  // Clean, readable Chinese shorthand (ZERO untranslated Japanese kana!)
  const subZh = numToken
    ? `【${entityZh}】涉及「${numTokenZh(numToken)}」→ 纸面申报：${stanceZh}`
    : `【${entityZh}】纸面申报：${stanceZh}（点「详文」看原条款）`

  return {
    id: slotId,
    icon: field.icon,
    tagZh: field.tagZh,
    tagJa: field.tagJa,
    big,
    bigZh,
    subZh,
    subJa: compactJa,
    rawJa: cleanJa,
  }
}

function extractOptionReason(question: TakkenQuestion, optIndex: number, coreTopic: TakkenCoreTopic): { zh: string; ja: string } {
  const parts = splitTakkenExplain(question.explain)
  const grouped = groupExplainByOption(parts)
  const slice = grouped?.[optIndex]
  if (slice && slice.length > 0) {
    const rawZh = stripVerdictPrefixZh(slice.map((p) => p.zh).join(' '))
    const rawJa = stripVerdictPrefixJa(slice.map((p) => p.ja).join(' '))
    if (rawZh.length >= 10 && rawJa.length >= 10) {
      return {
        zh: truncateText(yenZh(rawZh), 66),
        ja: truncateText(rawJa, 68),
      }
    }
  }
  const firstPart = parts[0]
  const zhText = question.takeaway?.trim() || firstPart?.zh || coreTopic.summary
  const jaText = firstPart?.ja || coreTopic.summaryJa
  return {
    zh: truncateText(yenZh(stripVerdictPrefixZh(zhText)), 66),
    ja: truncateText(stripVerdictPrefixJa(jaText), 68),
  }
}

function extractFullBilingualExplain(question: TakkenQuestion, coreTopic: TakkenCoreTopic): { zh: string; ja: string } {
  const parts = splitTakkenExplain(question.explain)
  const zhJoined = parts.map((p) => p.zh).filter(Boolean).join(' ')
  const jaJoined = parts.map((p) => p.ja).filter(Boolean).join(' ')
  const zhTakeaway = question.takeaway ? `【口诀】${question.takeaway}` : ''
  return {
    zh: truncateText(yenZh(`${zhJoined || coreTopic.summary}${zhTakeaway ? ` ${zhTakeaway}` : ''}`), 240),
    ja: truncateText(jaJoined || coreTopic.summaryJa, 240),
  }
}

function buildDistractorConvictions(
  correct: { zh: string; ja: string },
  coreTopic: TakkenCoreTopic,
  allQuestions: TakkenQuestion[],
): GeneratedConvictionOption[] {
  const candidates: { zh: string; ja: string }[] = []
  const seenZh = new Set<string>([correct.zh])

  const otherTopics = shuffle(TAKKEN_CORE_TOPICS.filter((t) => t.id !== coreTopic.id))
  for (const ot of otherTopics) {
    if (candidates.length >= 3) break
    const zh = truncateText(ot.summary, 64)
    const ja = truncateText(ot.summaryJa, 66)
    if (!seenZh.has(zh)) {
      seenZh.add(zh)
      candidates.push({ zh, ja })
    }
  }

  if (candidates.length < 3) {
    for (const q of shuffle(allQuestions)) {
      if (candidates.length >= 3) break
      const parts = splitTakkenExplain(q.explain)
      const zh = truncateText(yenZh(stripVerdictPrefixZh(q.takeaway || parts[0]?.zh || '')), 64)
      const ja = truncateText(stripVerdictPrefixJa(parts[0]?.ja || ''), 66)
      if (zh.length >= 10 && ja.length >= 10 && !seenZh.has(zh)) {
        seenZh.add(zh)
        candidates.push({ zh, ja })
      }
    }
  }

  return [
    { id: 'c1', zh: correct.zh, ja: correct.ja },
    ...candidates.slice(0, 3).map((c, idx) => ({
      id: `c${idx + 2}`,
      zh: c.zh,
      ja: c.ja,
    })),
  ]
}

function buildIntercomExchanges(
  coreTopic: TakkenCoreTopic,
  isFake: boolean,
  faultSlotHeadline: string,
): Record<'identity' | 'numbers' | 'property' | 'procedure' | 'special', GeneratedIntercomExchange> {
  const keyDim = keyDimensionForTopic(coreTopic)
  const dims: ('identity' | 'numbers' | 'property' | 'procedure' | 'special')[] = [
    'identity',
    'numbers',
    'property',
    'procedure',
    'special',
  ]
  const asks: Record<'identity' | 'numbers' | 'property' | 'procedure' | 'special', { zh: string; ja: string }> = {
    identity: {
      zh: '“请核实本次当事人的主体资格、代理权限与欠格记录，有没有隐瞒？”',
      ja: '「当事者の資格・代理権限や欠格事由に虚偽がないか確認します。」',
    },
    numbers: {
      zh: '“单据上的金额、期限、面积或比例数字都符合法定标准吗？请再复核。”',
      ja: '「書類上の金額・期間・面積・割合の数値は法定基準どおりですか？」',
    },
    property: {
      zh: '“标的物件的区域限制、用途条件与权利负担都如实申报了吗？”',
      ja: '「対象物件の区域制限・用途条件・権利負担は正しく申告されていますか？」',
    },
    procedure: {
      zh: '“书面交付、登记、许可或通知的法定手续和顺序都走完了吗？”',
      ja: '「書面交付・登記・許可・通知の法定手続と順序に抜かりはありませんか？」',
    },
    special: {
      zh: '“单据上的特约条款有没有触犯强行法、或者被法律认定无效的部分？”',
      ja: '「記載された特約に強行規定違反や無効となる条項は含まれていませんか？」',
    },
  }

  const calmReplies: Record<'identity' | 'numbers' | 'property' | 'procedure' | 'special', { zh: string; ja: string }> = {
    identity: {
      zh: '“当事人和经办人的身份登记都在册，这部分没有任何隐瞒。”',
      ja: '「当事者と担当者の身元は登録済みです。この点に問題はありません。」',
    },
    numbers: {
      zh: '“这一栏的数字都是按合同底稿照实填的，没有多写也没有少写。”',
      ja: '「その欄の数値は契約原案どおりに記載しています。」',
    },
    property: {
      zh: '“物件所在地与现状记录都和登记簿一致，您随时可以查档。”',
      ja: '「物件の所在と現況は登記簿と一致しています。台帳で照会可能です。」',
    },
    procedure: {
      zh: '“常规流程手续都是按事务所模板走的，应该没漏项。”',
      ja: '「通常の手続きは事務所の書式どおり進めております。」',
    },
    special: {
      zh: '“除了单据上写明的条件之外，没有额外私下口头约定。”',
      ja: '「書類に明記された条件以外に、裏の口約束はありません。」',
    },
  }

  const out = {} as Record<'identity' | 'numbers' | 'property' | 'procedure' | 'special', GeneratedIntercomExchange>
  for (const dim of dims) {
    const isKey = dim === keyDim
    if (isKey && isFake) {
      out[dim] = {
        askZh: asks[dim].zh,
        askJa: asks[dim].ja,
        replyZh: `“呃…关于【${coreTopic.name}】那一项我也是急着赶工照抄的，按理说……应该不会出事吧……”`,
        replyJa: `「えっ…「${faultSlotHeadline}」の箇所ですか？急いで作ったもので、たぶん通ると思うのですが…」`,
        triggersStress: true,
        isKeyClue: true,
      }
    } else if (isKey && !isFake) {
      out[dim] = {
        askZh: asks[dim].zh,
        askJa: asks[dim].ja,
        replyZh: `“【${coreTopic.name}】相关的每一项要件我都逐条核对过现行法规，绝对合规。”`,
        replyJa: `「【${coreTopic.nameJa}】の要件は現行法と照合済みです。すべて適法ですのでご安心ください。」`,
        triggersStress: false,
        isKeyClue: true,
      }
    } else {
      out[dim] = {
        askZh: asks[dim].zh,
        askJa: asks[dim].ja,
        replyZh: calmReplies[dim].zh,
        replyJa: calmReplies[dim].ja,
        triggersStress: false,
        isKeyClue: false,
      }
    }
  }
  return out
}

function buildCaseFromQuestion(params: {
  question: TakkenQuestion
  shiftId: string
  slotIndex: number
  isFake: boolean
  breachRisk: boolean
  persona: VisitorPersona
  trueCardsByTopic: Map<string, TakkenCard[]>
  allTrueCards: TakkenCard[]
  allQuestions: TakkenQuestion[]
}): GeneratedDeskCase {
  const { question, shiftId, slotIndex, isFake, breachRisk, persona, trueCardsByTopic, allTrueCards, allQuestions } = params
  const coreTopic = resolveCoreTopic(question.tag)
  const category = classifyTakkenTag(question.tag)
  const catCode = toCatCode(category)
  const [kindA, kindB] = artifactKindsForCategory(category)
  const ask = readStemAsk(question.stem)
  const sameTopicTrue = shuffle(trueCardsByTopic.get(coreTopic.id) ?? []).filter((c) => c.questionId !== question.id)
  const fallbackTrue = shuffle(allTrueCards).filter((c) => c.questionId !== question.id)

  const takeTrueStatements = (count: number, excludeTexts: Set<string>): string[] => {
    const picked: string[] = []
    for (const pool of [sameTopicTrue, fallbackTrue]) {
      for (const card of pool) {
        if (picked.length >= count) break
        if (!excludeTexts.has(card.statement) && card.statement.length >= 14 && !/[①②]では/.test(card.statement)) {
          excludeTexts.add(card.statement)
          picked.push(card.statement)
        }
      }
    }
    return picked
  }

  interface ClauseItem {
    text: string
    isFault: boolean
    origOptionIdx: number
  }

  let clauses: ClauseItem[] = []
  let faultOrigIdx = 0

  if (isFake) {
    if (ask && !ask.keyedIsAffirmative && question.options.length === 4) {
      const correctIdx = question.options.findIndex((o) => o.id === question.correctOptionId)
      faultOrigIdx = correctIdx >= 0 ? correctIdx : 0
      clauses = question.options.map((o, idx) => ({
        text: o.text,
        isFault: idx === faultOrigIdx,
        origOptionIdx: idx,
      }))
    } else {
      const trueIdx = question.options.findIndex((o) => o.id === question.correctOptionId)
      const falseOptions = question.options
        .map((o, idx) => ({ o, idx }))
        .filter((x) => x.idx !== trueIdx)
      const pickedFalse = falseOptions[Math.floor(Math.random() * Math.max(1, falseOptions.length))] ?? {
        o: question.options[0]!,
        idx: 0,
      }
      faultOrigIdx = pickedFalse.idx
      const used = new Set<string>([pickedFalse.o.text])
      const trueList: ClauseItem[] = []
      if (trueIdx >= 0 && question.options[trueIdx]) {
        used.add(question.options[trueIdx]!.text)
        trueList.push({ text: question.options[trueIdx]!.text, isFault: false, origOptionIdx: trueIdx })
      }
      const extras = takeTrueStatements(3 - trueList.length, used)
      extras.forEach((txt) => trueList.push({ text: txt, isFault: false, origOptionIdx: -1 }))
      clauses = shuffle([
        { text: pickedFalse.o.text, isFault: true, origOptionIdx: faultOrigIdx },
        ...trueList,
      ])
    }
  } else {
    const used = new Set<string>()
    const trueStatements: string[] = []
    if (ask && question.options.length === 4) {
      question.options.forEach((opt) => {
        const isCorrectKey = opt.id === question.correctOptionId
        const isTrueOpt = ask.keyedIsAffirmative ? isCorrectKey : !isCorrectKey
        if (isTrueOpt && trueStatements.length < 3 && !used.has(opt.text)) {
          used.add(opt.text)
          trueStatements.push(opt.text)
        }
      })
    }
    const extras = takeTrueStatements(4 - trueStatements.length, used)
    clauses = shuffle([...trueStatements, ...extras].slice(0, 4)).map((text) => ({
      text,
      isFault: false,
      origOptionIdx: -1,
    }))
  }

  const slotIds = ['f1', 'f2', 'f3', 'f4'] as const
  const slots = slotIds.map((id, idx) => distillSlotFromClause(clauses[idx]?.text ?? '', id, coreTopic))
  const faultSlotIdx = clauses.findIndex((c) => c.isFault)
  const faultFieldId = isFake && faultSlotIdx >= 0 ? slotIds[faultSlotIdx]! : null
  const faultSlotHeadline = (faultSlotIdx >= 0 ? slots[faultSlotIdx]?.big : slots[0]?.big) ?? coreTopic.nameJa

  const docTitles = DOC_TITLES[catCode]
  const ward = WARD_CODES[(slotIndex + question.id.length) % WARD_CODES.length] ?? 'SHIBUYA'
  const serialNum = String(1040 + ((question.id.charCodeAt(0) * 37 + slotIndex * 113) % 8800))

  const art1: GeneratedDeskArtifact = {
    id: 'a1',
    kind: kindA,
    titleZh: docTitles.a.zh,
    titleJa: docTitles.a.ja,
    serial: `${ward}-${serialNum}A`,
    x: 14,
    y: 14,
    rot: -0.9,
    slots: [slots[0]!, slots[1]!],
  }

  const art2: GeneratedDeskArtifact = {
    id: 'a2',
    kind: kindB,
    titleZh: docTitles.b.zh,
    titleJa: docTitles.b.ja,
    serial: `REG-${serialNum}B`,
    x: 284,
    y: 20,
    rot: 0.9,
    slots: [slots[2]!, slots[3]!],
  }

  const uvSlotId = faultFieldId ?? slotIds[slotIndex % 4]!
  const uvArtifactId = uvSlotId === 'f1' || uvSlotId === 'f2' ? 'a1' : 'a2'

  const reason = extractOptionReason(question, faultOrigIdx, coreTopic)
  const convictionOptions = isFake ? buildDistractorConvictions(reason, coreTopic, allQuestions) : []
  const fullExplain = extractFullBilingualExplain(question, coreTopic)
  const speechPool = NATURAL_SPEECHES[catCode]
  const speech = speechPool[(slotIndex + question.id.length) % speechPool.length]!
  const caseMemoJa = extractInUniverseMemo(question.stem)

  return {
    id: `db-${shiftId}-${question.id}-${slotIndex}`,
    shiftId,
    coreTopicId: coreTopic.id,
    clock: SHIFT_CLOCKS[slotIndex] ?? '23:55',
    breachRisk: isFake && breachRisk,
    sourceQuestionId: question.id,
    sourceTitle: question.title,
    caseMemoJa,
    radarHintZh: question.takeaway
      ? `【${coreTopic.name}】${yenZh(question.takeaway)}`
      : `【${coreTopic.name}】${coreTopic.summary}`,
    radarHintJa: `【${coreTopic.nameJa}】${coreTopic.summaryJa}`,
    visitor: {
      nameZh: persona.nameZh,
      nameJa: persona.nameJa,
      roleZh: persona.roleZh,
      roleJa: persona.roleJa,
      avatarStyle: persona.avatarStyle,
      speechZh: speech.zh,
      speechJa: speech.ja,
    },
    intercomByDim: buildIntercomExchanges(coreTopic, isFake, faultSlotHeadline),
    phoneChecks: {
      '110': {
        zh: `【免许・主体台账 110】法规红线（${coreTopic.name}）：${coreTopic.summary}`,
        ja: `【免許・主体台帳110】現行基準（${coreTopic.nameJa}）：${coreTopic.summaryJa}`,
      },
      '220': {
        zh: caseMemoJa
          ? `【法务・都计底档 220】登记前提已回传，请重点对照「${coreTopic.name}」的法定生效要件。`
          : `【法务・都计底档 220】本案涉「${coreTopic.name}」核心要件，请逐栏核对许可・期限与有效条件。`,
        ja: caseMemoJa
          ? `【法務・都計台帳220】受付前提：${caseMemoJa}`
          : `【法務・都計台帳220】照合結果：${coreTopic.summaryJa}`,
      },
      '330': {
        zh: `【税务・协会照会 330】实务核查要点：${yenZh(question.takeaway || coreTopic.summary)}`,
        ja: `【税務・協会照会330】実務チェック要点：${coreTopic.summaryJa}`,
      },
    },
    uvSecret: {
      artifactId: uvArtifactId,
      slotId: uvSlotId,
      textZh: `UV显影：涂改痕迹下红笔批注「${truncateText(yenZh(question.takeaway || coreTopic.summary), 40)}」`,
      textJa: `UV顕影：修正跡の下に赤字メモ「${truncateText(coreTopic.summaryJa, 42)}」`,
    },
    artifacts: [art1, art2],
    isFake,
    faultFieldId,
    correctConvictionId: isFake ? 'c1' : null,
    convictionOptions,
    verdictTitleZh: isFake
      ? `伪装识破 · 法理定罪成功！`
      : `核验合规 · 正常访客放行！`,
    verdictTitleJa: isFake
      ? `偽装を看破・違反摘発成功！`
      : `全項目適法・正常受理完了！`,
    explainZh: fullExplain.zh,
    explainJa: fullExplain.ja,
    lawRefZh: `${coreTopic.name}（出典：${question.title}）`,
    lawRefJa: `${coreTopic.nameJa}（出典：${question.title}）`,
  }
}

/**
 * Generates a full 6-visitor Night-Shift queue directly from the live 528-question Takken database!
 * Filters out meta/fraction quizzes so every visitor feels like a real checkpoint document case.
 */
export function buildDatabaseShiftCases(params: {
  mode: DeskBankMode
  questions: TakkenQuestion[]
  attempts: TakkenAttemptMap
  count?: number
}): GeneratedDeskCase[] {
  const { mode, questions, attempts, count = 6 } = params
  if (questions.length === 0) return []

  const eligible = questions.filter(isDeskSuitableQuestion)
  const poolBase = eligible.length >= count ? eligible : questions.filter((q) => q.options.length === 4)
  if (poolBase.length === 0) return []

  const allCards = buildTakkenCards(questions)
  const allTrueCards = allCards.filter((c) => c.answer)
  const trueCardsByTopic = new Map<string, TakkenCard[]>()
  for (const card of allTrueCards) {
    const topic = resolveCoreTopic(card.topic)
    const list = trueCardsByTopic.get(topic.id) ?? []
    list.push(card)
    trueCardsByTopic.set(topic.id, list)
  }

  const mockProfile = buildTakkenMockProfile(questions)
  const mockMissedSet = new Set(mockProfile.matchedMissedQuestionIds)
  const topicErrorRate = mockProfile.externalProfile.topicErrorRate

  let filtered = poolBase
  if (mode === 'bank-kenri') {
    filtered = poolBase.filter((q) => classifyTakkenTag(q.tag) === '权利关系')
  } else if (mode === 'bank-hourei') {
    filtered = poolBase.filter((q) => classifyTakkenTag(q.tag) === '法令上的限制')
  } else if (mode === 'bank-gyouhou') {
    filtered = poolBase.filter((q) => classifyTakkenTag(q.tag) === '宅地建物取引业法等')
  } else if (mode === 'bank-zei') {
    filtered = poolBase.filter((q) => classifyTakkenTag(q.tag) === '税に関する法令')
  } else if (mode === 'bank-mock-wrong') {
    const missedOnly = poolBase.filter((q) => mockMissedSet.has(q.id))
    filtered = missedOnly.length >= count ? missedOnly : poolBase
  }
  if (filtered.length === 0) filtered = poolBase

  const scored = filtered.map((q) => {
    const rec = attempts[q.id]
    const topic = resolveCoreTopic(q.tag)
    const ask = readStemAsk(q.stem)
    let score = Math.random() * 2.4
    if (mockMissedSet.has(q.id)) score += mode === 'bank-mock-wrong' ? 6.0 : 2.6
    if (isDueToday(rec)) score += 3.2
    else if (needsReview(rec)) score += 2.2
    else if (!isMastered(rec)) score += 1.0
    score += (topicErrorRate.get(topic.id) ?? 0) * 2.5
    if (ask && !ask.keyedIsAffirmative) score += 1.4
    return { q, score, category: classifyTakkenTag(q.tag) }
  })
  scored.sort((a, b) => b.score - a.score)

  const selected: TakkenQuestion[] = []
  const usedIds = new Set<string>()
  const usedTopics = new Set<string>()

  if (mode === 'bank-smart') {
    const targets: TakkenCategory[] = [
      '宅地建物取引业法等',
      '宅地建物取引业法等',
      '权利关系',
      '权利关系',
      '法令上的限制',
      '税に関する法令',
    ]
    for (const cat of targets) {
      if (selected.length >= count) break
      const pick = scored.find(
        (s) => s.category === cat && !usedIds.has(s.q.id) && !usedTopics.has(resolveCoreTopic(s.q.tag).id),
      ) ?? scored.find((s) => s.category === cat && !usedIds.has(s.q.id))
      if (pick) {
        selected.push(pick.q)
        usedIds.add(pick.q.id)
        usedTopics.add(resolveCoreTopic(pick.q.tag).id)
      }
    }
  }

  for (const s of scored) {
    if (selected.length >= count) break
    if (usedIds.has(s.q.id)) continue
    const topicId = resolveCoreTopic(s.q.tag).id
    if (selected.length < count - 1 && usedTopics.has(topicId) && scored.length > count * 2) continue
    selected.push(s.q)
    usedIds.add(s.q.id)
    usedTopics.add(topicId)
  }

  for (const s of scored) {
    if (selected.length >= count) break
    if (!usedIds.has(s.q.id)) {
      selected.push(s.q)
      usedIds.add(s.q.id)
    }
  }

  const cleanIdx = selected.length >= 4 ? 1 + Math.floor(Math.random() * (selected.length - 2)) : -1
  const usedAvatars = new Set<string>()

  return selected.map((question, idx) => {
    const isFake = idx !== cleanIdx
    const isMockMiss = mockMissedSet.has(question.id)
    const breachRisk = isFake && (idx === selected.length - 1 || idx === 0 || (isMockMiss && idx % 2 === 1))
    const persona = pickDistinctPersona(classifyTakkenTag(question.tag), usedAvatars)
    const built = buildCaseFromQuestion({
      question,
      shiftId: mode,
      slotIndex: idx,
      isFake,
      breachRisk,
      persona,
      trueCardsByTopic,
      allTrueCards,
      allQuestions: poolBase,
    })
    const codename = pickProceduralCodename(idx + question.id.length)
    built.codenameZh = codename.zh
    built.codenameJa = codename.ja
    return built
  })
}

/* -------------------------------------------------------------------------- */
/* Procedural Random Impostor Generator & Hidden Wanted Dossier Shift Builder */
/* -------------------------------------------------------------------------- */

const RANDOM_SURNAMES: { zh: string; ja: string }[] = [
  { zh: '雾岛', ja: '霧島' },
  { zh: '九条', ja: '九条' },
  { zh: '御影', ja: '御影' },
  { zh: '赤羽', ja: '赤羽' },
  { zh: '浅仓', ja: '浅倉' },
  { zh: '冰室', ja: '氷室' },
  { zh: '鹰司', ja: '鷹司' },
  { zh: '黑泽', ja: '黒澤' },
  { zh: '月城', ja: '月城' },
  { zh: '真田', ja: '真田' },
  { zh: '桐生', ja: '桐生' },
  { zh: '久我', ja: '久我' },
  { zh: '橘', ja: '橘' },
  { zh: '折原', ja: '折原' },
  { zh: '东乡', ja: '東郷' },
  { zh: '早乙女', ja: '早乙女' },
]

const RANDOM_GIVEN_NAMES: { zh: string; ja: string }[] = [
  { zh: '修司', ja: '修司' },
  { zh: '京介', ja: '京介' },
  { zh: '美冬', ja: '美冬' },
  { zh: '雅臣', ja: '雅臣' },
  { zh: '怜子', ja: '怜子' },
  { zh: '慎吾', ja: '慎吾' },
  { zh: '透', ja: '透' },
  { zh: '沙耶', ja: '沙耶' },
  { zh: '宗一郎', ja: '宗一郎' },
  { zh: '直人', ja: '直人' },
  { zh: '千鹤', ja: '千鶴' },
  { zh: '克己', ja: '克己' },
]

const IMPOSTOR_CODENAMES: { zh: string; ja: string }[] = [
  { zh: '「涂改印鉴的惯犯」', ja: '「改ざん印鑑の常習犯」' },
  { zh: '「双重让渡的欺诈师」', ja: '「二重譲渡の詐欺師」' },
  { zh: '「无权代理的冒名者」', ja: '「無権代理のなりすまし」' },
  { zh: '「私吞手付金的黑心掮客」', ja: '「手付金横領の悪徳ブローカー」' },
  { zh: '「违章增建的黑心监理」', ja: '「違法増築の現場黒幕」' },
  { zh: '「幽灵免许的空壳社长」', ja: '「幽霊免許の空殻社長」' },
  { zh: '「篡改建蔽率的黑心绘师」', ja: '「建蔽率改変の図面師」' },
  { zh: '「隐匿瑕疵的无良卖主」', ja: '「瑕疵隠蔽の悪徳売主」' },
  { zh: '「虚报报酬上限的黑中介」', ja: '「報酬上限偽装の悪徳仲介」' },
  { zh: '「伪造登记簿的深夜掮客」', ja: '「登記簿偽造のブローカー」' },
  { zh: '「规避盛土许可的黑手」', ja: '「盛土許可逃れの黒幕」' },
  { zh: '「偷换特约条款的骗子」', ja: '「特約すり替えの詐欺師」' },
  { zh: '「跨县黑营业的无证社长」', ja: '「越境無免許の悪徳社長」' },
  { zh: '「吞并遗留分的贪婪亲属」', ja: '「遺留分侵害の悪徳親族」' },
  { zh: '「虚构税率控除的逃税顾问」', ja: '「税率控除偽装の脱税顧問」' },
  { zh: '「逃避冷静期的深夜推销」', ja: '「クーリング・オフ逃れの深夜勧誘」' },
]

const RANDOM_ROLES_BY_CAT: Record<CatCode, { zh: string; ja: string }[]> = {
  gyouhou: [
    { zh: '幽灵中介 营业部长', ja: '実体不明仲介 営業部長' },
    { zh: '可疑加盟店 专任担当', ja: '不審加盟店 専任担当' },
    { zh: '深夜签约 代理掮客', ja: '深夜契約 代理ブローカー' },
  ],
  kenri: [
    { zh: '委托书持有人（身份存疑）', ja: '委任状持参人（身元不審）' },
    { zh: '高价物件 匿名卖主', ja: '高額物件 匿名売主' },
    { zh: '连带保证 异常代理人', ja: '連帯保証 異常代理人' },
  ],
  hourei: [
    { zh: '改建工程 现场负责人', ja: '増改築工事 現場責任者' },
    { zh: '农地转用 申报代办人', ja: '農地転用 申請代行者' },
    { zh: '宅地造成 项目策划', ja: '宅地造成 企画担当' },
  ],
  zei: [
    { zh: '节税方案 顾问（未登记）', ja: '節税スキーム 顧問（未登録）' },
    { zh: '土地估价 神秘委托人', ja: '土地評価 謎の依頼人' },
    { zh: '住宅取得 申报代理人', ja: '住宅取得 申告代理人' },
  ],
}

function pickProceduralCodename(seedNum: number): { zh: string; ja: string } {
  return IMPOSTOR_CODENAMES[Math.abs(seedNum) % IMPOSTOR_CODENAMES.length]!
}

export function generateRandomWantedImpostors(questions: TakkenQuestion[], count = 12): WantedImpostorSeed[] {
  const eligible = questions.filter(isDeskSuitableQuestion)
  if (eligible.length === 0) return []

  const prioritized = [
    ...shuffle(eligible.filter((q) => {
      const a = readStemAsk(q.stem)
      return Boolean(a && !a.keyedIsAffirmative)
    })),
    ...shuffle(eligible.filter((q) => {
      const a = readStemAsk(q.stem)
      return Boolean(a && a.keyedIsAffirmative)
    })),
  ]

  const picked: TakkenQuestion[] = []
  const usedTopics = new Set<string>()
  const usedIds = new Set<string>()
  for (const q of prioritized) {
    if (picked.length >= count) break
    const topicId = resolveCoreTopic(q.tag).id
    if (usedIds.has(q.id)) continue
    if (usedTopics.has(topicId) && prioritized.length > count * 2) continue
    picked.push(q)
    usedIds.add(q.id)
    usedTopics.add(topicId)
  }
  for (const q of prioritized) {
    if (picked.length >= count) break
    if (!usedIds.has(q.id)) {
      picked.push(q)
      usedIds.add(q.id)
    }
  }

  const surnames = shuffle(RANDOM_SURNAMES)
  const givens = shuffle(RANDOM_GIVEN_NAMES)
  const codenames = shuffle(IMPOSTOR_CODENAMES)
  const allAvatars = shuffle(PERSONA_POOL.map((p) => p.avatarStyle))

  return picked.map((q, idx) => {
    const coreTopic = resolveCoreTopic(q.tag)
    const catCode = toCatCode(classifyTakkenTag(q.tag))
    const sn = surnames[idx % surnames.length]!
    const gn = givens[idx % givens.length]!
    const cn = codenames[idx % codenames.length]!
    const roleList = RANDOM_ROLES_BY_CAT[catCode]
    const role = roleList[idx % roleList.length]!
    const threat: WantedImpostorSeed['threat'] = idx % 3 === 0 ? 'SS' : idx % 2 === 0 ? 'S' : 'A'
    return {
      id: `wanted-${q.id}-${idx + 1}`,
      codeNo: `W-${String(idx + 1).padStart(2, '0')}`,
      threat,
      codenameZh: cn.zh,
      codenameJa: cn.ja,
      nameZh: `${sn.zh} ${gn.zh}`,
      nameJa: `${sn.ja} ${gn.ja}`,
      roleZh: role.zh,
      roleJa: role.ja,
      avatarStyle: allAvatars[idx % allAvatars.length]!,
      questionId: q.id,
      coreTopicId: coreTopic.id,
      breachRisk: threat === 'SS' || idx === picked.length - 1,
    }
  })
}

export function buildWantedShiftCases(params: {
  wantedPool: WantedImpostorSeed[]
  capturedIds: string[]
  questions: TakkenQuestion[]
  count?: number
}): GeneratedDeskCase[] {
  const { wantedPool, capturedIds, questions, count = 6 } = params
  if (wantedPool.length === 0 || questions.length === 0) return []

  const qMap = new Map(questions.map((q) => [q.id, q]))
  const capturedSet = new Set(capturedIds)
  const uncaptured = shuffle(wantedPool.filter((w) => !capturedSet.has(w.id)))
  const captured = shuffle(wantedPool.filter((w) => capturedSet.has(w.id)))
  const ordered = [...uncaptured, ...captured]

  const allCards = buildTakkenCards(questions)
  const allTrueCards = allCards.filter((c) => c.answer)
  const trueCardsByTopic = new Map<string, TakkenCard[]>()
  for (const card of allTrueCards) {
    const topic = resolveCoreTopic(card.topic)
    const list = trueCardsByTopic.get(topic.id) ?? []
    list.push(card)
    trueCardsByTopic.set(topic.id, list)
  }

  const chosenSeeds: WantedImpostorSeed[] = []
  const usedAvatars = new Set<string>()
  const fakeTargetCount = Math.max(1, count - 1)

  for (const seed of ordered) {
    if (chosenSeeds.length >= fakeTargetCount) break
    if (!qMap.has(seed.questionId)) continue
    if (usedAvatars.has(seed.avatarStyle)) continue
    chosenSeeds.push(seed)
    usedAvatars.add(seed.avatarStyle)
  }
  if (chosenSeeds.length === 0) return []

  const fakeCases: GeneratedDeskCase[] = chosenSeeds.map((seed, idx) => {
    const q = qMap.get(seed.questionId)!
    const built = buildCaseFromQuestion({
      question: q,
      shiftId: 'wanted-hunt',
      slotIndex: idx,
      isFake: true,
      breachRisk: seed.breachRisk || idx === chosenSeeds.length - 1,
      persona: {
        avatarStyle: seed.avatarStyle,
        nameZh: seed.nameZh,
        nameJa: seed.nameJa,
        roleZh: seed.roleZh,
        roleJa: seed.roleJa,
        categories: [toCatCode(classifyTakkenTag(q.tag))],
      },
      trueCardsByTopic,
      allTrueCards,
      allQuestions: questions,
    })
    built.id = seed.id
    built.wantedId = seed.id
    built.codenameZh = seed.codenameZh
    built.codenameJa = seed.codenameJa
    return built
  })

  const usedQIds = new Set(chosenSeeds.map((s) => s.questionId))
  const cleanQ = shuffle(questions.filter(isDeskSuitableQuestion)).find((q) => !usedQIds.has(q.id)) ?? questions[0]!
  const cleanPersona = pickDistinctPersona(classifyTakkenTag(cleanQ.tag), usedAvatars)
  const cleanCase = buildCaseFromQuestion({
    question: cleanQ,
    shiftId: 'wanted-hunt',
    slotIndex: fakeCases.length,
    isFake: false,
    breachRisk: false,
    persona: cleanPersona,
    trueCardsByTopic,
    allTrueCards,
    allQuestions: questions,
  })

  const insertAt = Math.min(fakeCases.length, 1 + Math.floor(Math.random() * Math.max(1, fakeCases.length - 1)))
  const combined = [...fakeCases]
  combined.splice(insertAt, 0, cleanCase)
  return combined.slice(0, count).map((item, idx) => ({
    ...item,
    clock: SHIFT_CLOCKS[idx] ?? '23:55',
  }))
}
