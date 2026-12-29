import type {
  TakkenAttemptMap,
  TakkenMistakeNotes,
  TakkenQuestion,
  TakkenReviewCard,
  TakkenTopic,
} from '@/types/takken'
import { TAKKEN_CATEGORY_NAMES } from '@/data/takkenLabels'
import type { TakkenCard } from '@/utils/takkenCards'
import {
  TAKKEN_CATEGORY_ORDER,
  TAKKEN_CATEGORY_WEIGHTS,
  classifyTakkenTag,
  type TakkenCategory,
} from '@/utils/takkenCategories'
import { acceptedOptionIds } from '@/utils/takkenQuestionModel'
import { isDueToday, isMastered, needsReview } from '@/utils/takkenStorage'

export interface TakkenCoreTopic {
  id: string
  name: string
  nameJa: string
  category: Exclude<TakkenCategory, '其他'>
  /** Typical question count in a 45-question official exam (登録講習修了者). */
  examWeight: number
  summary: string
  summaryJa: string
  keywords: string[]
}

/**
 * Canonical 25 core knowledge nodes covering the 45-question Takken exam (登録講習修了者・5問免除).
 * All legacy question tags, review-card topics, and reference topics normalize onto these nodes so
 * mistakes immediately link to structured explanations AND same-topic past exams (举一反三).
 */
export const TAKKEN_CORE_TOPICS: TakkenCoreTopic[] = [
  // ── 权利关系（14题）──
  {
    id: 'kenri-ishi',
    name: '意思表示・制限行为能力',
    nameJa: '意思表示・制限行為能力',
    category: '权利关系',
    examWeight: 2,
    summary: '心里保留・虚伪表示・错误・诈欺・胁迫，以及未成年・成年后见等取消与第三者保护。',
    summaryJa: '心裡留保・虚偽表示・錯誤・詐欺・強迫と、未成年者・成年被後見人等の取消し・第三者保護。',
    keywords: ['意思表示', '心裡留保', '虚偽表示', '错误', '錯誤', '诈欺', '詐欺', '胁迫', '強迫', '制限行为能力', '制限行為能力', '未成年', '成年後見', '法律行为', '条文辨析', '公序良俗'],
  },
  {
    id: 'kenri-dairi-jikou',
    name: '代理・时效・条件期间',
    nameJa: '代理・時効・条件期間',
    category: '权利关系',
    examWeight: 2,
    summary: '无权代理与相续、表见代理、双方代理、取得时效与消灭时效的完成犹豫/更新。',
    summaryJa: '無権代理と相続、表見代理、自己契約・双方代理、取得時効・消滅時効の完成猶予と更新。',
    keywords: ['代理', '无权代理', '無権代理', '表见代理', '时效', '時効', '条件', '期间', '期間'],
  },
  {
    id: 'kenri-bukken',
    name: '物权变动・共有・所有权',
    nameJa: '物権変動・共有・所有権',
    category: '权利关系',
    examWeight: 2,
    summary: '二重让渡与对抗要件（背信的恶意者、解除前/后第三者）、共有持分处分与管理、相邻关系与所有者不明土地。',
    summaryJa: '二重譲渡と対抗要件（背信的悪意者・解除前後の第三者）、共有物の管理・変更、相隣関係と所有者不明土地。',
    keywords: ['物权变动', '物権変動', '二重讓渡', '二重譲渡', '对抗要件', '対抗要件', '共有', '占有', '所有权', '所有権', '用益物权', '地上权', '地上権', '混同', '相隣', '相邻', '所有者不明', '管理不全'],
  },
  {
    id: 'kenri-tanpo',
    name: '抵当权・根抵当权・担保物权',
    nameJa: '抵当権・根抵当権・担保物権',
    category: '权利关系',
    examWeight: 1,
    summary: '抵当权效力范围、物上代位、法定地上权、一括竞卖、抵当权消灭请求与根抵当权元本确定。',
    summaryJa: '抵当権の効力範囲、物上代位、法定地上権、一括競売、抵当権消滅請求と根抵当権の元本確定。',
    keywords: ['抵当权', '抵当権', '根抵当', '担保物权', '担保物権', '留置权', '留置権', '质权', '質権', '先取特权', '法定地上权'],
  },
  {
    id: 'kenri-saiken-kaijo',
    name: '债务不履行・解除・买卖契约',
    nameJa: '債務不履行・解除・売買契約',
    category: '权利关系',
    examWeight: 2,
    summary: '履行迟滞・履行不能、催告/无催告解除、契约不适合责任（追完/减额/赔偿/解除与1年通知）、手付解除与危险负担。',
    summaryJa: '履行遅滞・履行不能、催告・無催告解除、契約不適合責任（追完・代金減額・損害賠償・解除と1年通知）、手付と危険負担。',
    keywords: ['债务不履行', '債務不履行', '履行迟滞', '履行遅滞', '契约解除', '契約解除', '买卖', '売買', '売买', '契约不适合', '契約不適合', '担保责任', '危险负担', '危険負担', '同时履行', '同時履行', '手付', '赠与', '贈与'],
  },
  {
    id: 'kenri-hoshou-jouto',
    name: '保证・连带债务・债权让渡・不法行为',
    nameJa: '保証・連帯債務・債権譲渡・不法行為',
    category: '权利关系',
    examWeight: 2,
    summary: '保证书面要件与连带保证、连带债务绝对效与相对效、债权让渡对抗要件、相杀与弁济代位、不法行为与使用者责任。',
    summaryJa: '保証の書面要件・連帯保証、連帯債務の絶対効と相対効、債権譲渡の対抗要件、相殺・弁済代位、不法行為と使用者責任。',
    keywords: ['保证', '保証', '连带债务', '連帯債務', '债权让渡', '債権譲渡', '债权总则', '債権', '相殺', '相杀', '弁済', '弁济', '代位', '不法行为', '不法行為', '使用者责任', '使用者責任', '工作物责任', '事务管理', '不当得利', '不當得利'],
  },
  {
    id: 'kenri-chintai',
    name: '赁贷借・使用贷借・请负',
    nameJa: '賃貸借・使用貸借・請負',
    category: '权利关系',
    examWeight: 1,
    summary: '民法赁贷借（敷金・必要费・有益费・转贷・修缮）与使用贷借的对比，以及请负・委任契约。',
    summaryJa: '民法上の賃貸借（敷金・必要費・有益費・転貸・修繕）と使用貸借の比較、および請負・委任契約。',
    keywords: ['赁贷借', '賃貸借', '使用贷借', '使用貸借', '转贷', '転貸', '敷金', '请负', '請負', '委任'],
  },
  {
    id: 'kenri-shakuchi',
    name: '借地借家法（借地・借家）',
    nameJa: '借地借家法（借地・借家）',
    category: '权利关系',
    examWeight: 2,
    summary: '普通借地权与定期借地权（存续期间・更新・建物买取请求）、普通借家与定期借家（书面说明・中途解约・造作买取）。',
    summaryJa: '普通借地権・定期借地権（存続期間・更新・建物買取請求）、普通借家・定期建物賃貸借（書面説明・中途解約・造作買取）。',
    keywords: ['借地借家', '借地', '借家', '定期建物', '定期借地', '正当事由', '代诺许可'],
  },
  {
    id: 'kenri-souzoku-kubun-touki',
    name: '相续・区分所有法・不动产登记法',
    nameJa: '相続・区分所有法・不動産登記法',
    category: '权利关系',
    examWeight: 3,
    summary: '法定相续与代袭・遗言・遗留分・配偶者居住权；区分所有法集会决议门槛；不动产登记法表示登记与权利登记。',
    summaryJa: '法定相続・代襲・遺言・遺留分・配偶者居住権、区分所有法の集会決議要件、不動産登記法の表題登記と権利登記。',
    keywords: ['相续', '相続', '继承', '家族法', '配偶者居住权', '遗言', '遺言', '遗留分', '遺留分', '区分所有', '不动产登记', '不動産登記', '表示登记', '权利登记'],
  },

  // ── 法令上的限制（8题）──
  {
    id: 'hourei-toshi',
    name: '都市计画法（区域・开发许可）',
    nameJa: '都市計画法（区域区分・開発許可）',
    category: '法令上的限制',
    examWeight: 2,
    summary: '区域区分、用途地域与辅助地域、都市计画决定主体与程序、开发许可的规模门槛与例外。',
    summaryJa: '区域区分・用途地域・補助的地域地区、都市計画決定手続、開発許可の面積基準と例外。',
    keywords: ['都市计画', '都市計画', '开发许可', '開発許可', '用途地域', '区域区分', '市街化'],
  },
  {
    id: 'hourei-kenchiku',
    name: '建筑基准法（确认・用途・容积建蔽）',
    nameJa: '建築基準法（建築確認・用途・容積建蔽）',
    category: '法令上的限制',
    examWeight: 2,
    summary: '建筑确认对象（含2025年4月改正）、用途制限、建蔽率/容积率缓和、接道义务、斜线与防火地域。',
    summaryJa: '建築確認の対象（2025年4月改正対応）、用途制限、建蔽率・容積率の緩和、接道義務、斜線・防火地域規制。',
    keywords: ['建筑基准', '建筑基準', '建築基準', '建筑确认', '建蔽率', '容积率', '容積率', '防火', '道路', '接道', '斜线', '日影'],
  },
  {
    id: 'hourei-nouchi',
    name: '农地法（3条・4条・5条许可）',
    nameJa: '農地法（3条・4条・5条許可）',
    category: '法令上的限制',
    examWeight: 1,
    summary: '3条权利移动、4条自己转用、5条转用目的权利移动的许可主体、市街化区域届出特例与面积特例。',
    summaryJa: '3条権利移動・4条自己転用・5条転用目的権利移動の許可権者、市街化区域の届出特例と例外。',
    keywords: ['农地法', '農地法', '农地', '農地'],
  },
  {
    id: 'hourei-kokudo',
    name: '国土利用计画法',
    nameJa: '国土利用計画法',
    category: '法令上的限制',
    examWeight: 1,
    summary: '事后届出制面积门槛（2000/5000/10000㎡）、一团土地判断、2周内届出、不劝告与例外。',
    summaryJa: '事後届出制の面積要件（2,000/5,000/10,000㎡）、一団の土地の判定、2週間以内の届出と勧告・例外。',
    keywords: ['国土利用', '国土法', '事后届出', '事後届出'],
  },
  {
    id: 'hourei-kukaku-morido',
    name: '土地区画整理法・盛土规制法・其他法令',
    nameJa: '土地区画整理法・盛土規制法・その他法令',
    category: '法令上的限制',
    examWeight: 2,
    summary: '假换地指定与换地处分公告翌日的效力变动；盛土规制法（宅地造成等工事规制区域・特定盛土）的许可与届出。',
    summaryJa: '仮換地指定と換地処分公告翌日の効力変動、盛土規制法（宅地造成等工事規制区域・特定盛土等）の許可・届出。',
    keywords: ['土地区画整理', '区画整理', '假换地', '仮換地', '盛土规制', '盛土規制', '宅地造成', '其他法令', '法令上的限制', '法令上的制限'],
  },

  // ── 税に関する法令（3题）──
  {
    id: 'zei-chihou',
    name: '地方税（不动产取得税・固定资产税）',
    nameJa: '地方税（不動産取得税・固定資産税）',
    category: '税に関する法令',
    examWeight: 1,
    summary: '不动产取得税课税对象/免税点/1200万控除与税率特例；固定资产税1月1日基准日、住宅用地特例与免税点。',
    summaryJa: '不動産取得税の課税対象・免税点・1,200万円控除・税率特例、固定資産税の1月1日賦課期日と住宅用地特例。',
    keywords: ['不动产取得税', '不動産取得税', '固定资产税', '固定資産税'],
  },
  {
    id: 'zei-kokuzei',
    name: '国税（印纸税・登录免许税・所得税・赠与税）',
    nameJa: '国税（印紙税・登録免許税・所得税・贈与税）',
    category: '税に関する法令',
    examWeight: 1,
    summary: '印纸税课税文书与金额变更规则；登录免许税减轻要件；居住用财产3000万特别控除、轻减税率与住宅贷款控除。',
    summaryJa: '印紙税の課税文書と金額変更、登録免許税の軽減要件、居住用財産3,000万円特別控除・軽減税率・住宅ローン控除。',
    keywords: ['印纸税', '印紙税', '登录免许税', '登録免许税', '登録免許税', '所得税', '讓渡所得', '譲渡所得', '赠与税', '贈与税', '税相关'],
  },
  {
    id: 'zei-hyoutei',
    name: '不动产价格评定（地价公示・鉴定评价）',
    nameJa: '不動産価格の評定（地価公示・鑑定評価）',
    category: '税に関する法令',
    examWeight: 1,
    summary: '地价公示法（1月1日・2名以上鉴定士・正常价格）与不动产鉴定评价基准（原价法・取引事例比较法・收益还元法）。',
    summaryJa: '地価公示法（1月1日・鑑定士2人以上・正常価格）と不動産鑑定評価基準（原価法・取引事例比較法・収益還元法）。',
    keywords: ['价格评定', '価格評定', '鑑定评价', '鉴定评价', '鑑定評価', '地价公示', '地価公示'],
  },

  // ── 宅地建物取引业法等（20题）──
  {
    id: 'gyouhou-menkyo-shi',
    name: '免许・宅建士・事务所与名簿',
    nameJa: '免許・宅建士・事務所と名簿',
    category: '宅地建物取引业法等',
    examWeight: 5,
    summary: '宅建业定义与免许区分、欠格事由（5年）、变更届出（30日）、宅建士登录/证/专属专任义务、案内所届出与标识。',
    summaryJa: '宅建業の定義・免許区分・欠格事由（5年）・変更届出（30日）、宅建士登録・証・専任義務、案内所届出と標識。',
    keywords: ['免许', '免許', '宅建士', '从业者', '従業者', '名簿', '标识', '標識', '案内所', '事务所', '事務所', '欠格', '变更届出', '宅建业的定义'],
  },
  {
    id: 'gyouhou-hoshoukin',
    name: '营业保证金・保证协会',
    nameJa: '営業保証金・保証協会',
    category: '宅地建物取引业法等',
    examWeight: 2,
    summary: '营业保证金（主1000万/从500万）与弁济业务保证金分担金（60万/30万）的供托・还付・不足额补足与取回公告。',
    summaryJa: '営業保証金（主1,000万・従500万）と弁済業務保証金分担金（60万・30万）の供託・還付・不足額補充・取戻し公告。',
    keywords: ['营业保证金', '営業保証金', '保证协会', '保証協会', '弁済业务', '分担金'],
  },
  {
    id: 'gyouhou-baikai-houshu',
    name: '媒介契约・报酬额制限',
    nameJa: '媒介契約・報酬額の制限',
    category: '宅地建物取引业法等',
    examWeight: 3,
    summary: '一般/专任/专属专任媒介（有效期3个月・レインズ登录・业务报告频率）；买卖速算公式、低廉空家等特例（30万+税）、赁贷报酬上限。',
    summaryJa: '一般・専任・専属専任媒介（有効期間3か月・レインズ登録・業務報告）、売買速算式・低廉な空家等特例（33万円）・賃貸報酬上限。',
    keywords: ['媒介', '报酬', '報酬', 'レインズ', '指定流通'],
  },
  {
    id: 'gyouhou-35',
    name: '35条重要事项说明',
    nameJa: '35条書面（重要事項説明）',
    category: '宅地建物取引业法等',
    examWeight: 3,
    summary: '契约成立前由宅建士出示证说明；买卖/赁贷・土地/建物・区分所有建物的说明事项差异与IT重说/电磁交付。',
    summaryJa: '契約成立前に宅建士が証を提示して説明。売買・貸借・区分所有建物の記載事項の違いとIT重説・電磁的提供。',
    keywords: ['35条', '重要事项', '重要事項', '重说'],
  },
  {
    id: 'gyouhou-37',
    name: '37条书面（契约书）',
    nameJa: '37条書面（契約書面）',
    category: '宅地建物取引业法等',
    examWeight: 2,
    summary: '契约成立后不迟延地交付双方；记名押印（宅建士记名即可，无需押印）、必要的记载事项与任意的记载事项及35条对照。',
    summaryJa: '契約成立後遅滞なく当事者双方へ交付。宅建士の記名（押印不要）、必要的記載事項・任意的記載事項と35条との比較。',
    keywords: ['37条'],
  },
  {
    id: 'gyouhou-8shu',
    name: '8种限制（自卖制限）・手付金保全',
    nameJa: '8種制限（自ら売主）・手付金保全',
    category: '宅地建物取引业法等',
    examWeight: 3,
    summary: '宅建业者自己作为卖主、买主为非业者时的8项强行规定：他人物买卖、クーリング・オフ（8日）、损害赔偿予定20%、手付上限20%、手付金保全（未完成5%/完成10%/超1000万）、契约不适合2年。',
    summaryJa: '宅建業者が自ら売主・買主が非業者の場合の8種制限（他人物売買・クーリングオフ8日・違約金20%・手付20%・保全措置5%/10%/1,000万・契約不適合2年）。',
    keywords: ['8种', '8種', '自ら売主', 'クーリング', '手付金', '保全措置', '割赋', '所有权留保'],
  },
  {
    id: 'gyouhou-kisei-kantoku',
    name: '广告・业务规制・监督处分与罚则',
    nameJa: '広告・業務規制・監督処分と罰則',
    category: '宅地建物取引业法等',
    examWeight: 3,
    summary: '夸大广告禁止、广告开始时期制限、取引态样明示、禁止行为（断定的判断・不实告知・手付贷与）、人死亡告知指南、指示/业务停止/免许取消处分与罚则。',
    summaryJa: '誇大広告・広告開始時期制限・取引態様明示・禁止行為（断定的判断・不実告知等）・人の死の告知ガイドライン・監督処分と罰則。',
    keywords: ['广告', '広告', '誇大', '业务', '業務', '禁止行为', '禁止行為', '监督处分', '監督処分', '罚则', '罰則', '人の死', 'ガイドライン', '守秘', '取引态様', '宅建业法'],
  },
  {
    id: 'gyouhou-kashi',
    name: '住宅瑕疵担保履行法',
    nameJa: '住宅瑕疵担保履行法',
    category: '宅地建物取引业法等',
    examWeight: 1,
    summary: '新建住宅卖主（宅建业者）向非业者买主交付时的资力确保措置（供托或保险）、基准日（3月31日）届出与10年结构/防雨担保。',
    summaryJa: '新築住宅を非業者へ引き渡す宅建業者の資力確保措置（供託・保険）、基準日（3月31日）届出と10年瑕疵担保。',
    keywords: ['瑕疵担保履行', '瑕疵担保责任履行', '资力确保'],
  },
]

const CORE_TOPIC_BY_ID = new Map(TAKKEN_CORE_TOPICS.map((topic) => [topic.id, topic]))

const CATEGORY_FALLBACK_TOPIC: Record<Exclude<TakkenCategory, '其他'>, string> = {
  '权利关系': 'kenri-ishi',
  '法令上的限制': 'hourei-kukaku-morido',
  '税に関する法令': 'zei-kokuzei',
  '宅地建物取引业法等': 'gyouhou-kisei-kantoku',
}

export function getCoreTopicById(id: string): TakkenCoreTopic | undefined {
  return CORE_TOPIC_BY_ID.get(id)
}

/** Resolves any question or topic tag (and optional title/stem) to its canonical Core Topic. */
export function resolveCoreTopic(tag: string, title = '', stem = ''): TakkenCoreTopic {
  const category = classifyTakkenTag(tag)
  const hayPrimary = `${tag} ${title}`
  const candidates = category === '其他'
    ? TAKKEN_CORE_TOPICS
    : TAKKEN_CORE_TOPICS.filter((topic) => topic.category === category)

  // Special case: 35条 & 37条 combined -> prefer 35条 if 35 appears first, else 37条
  for (const topic of candidates) {
    if (topic.keywords.some((kw) => tag.includes(kw))) return topic
  }
  for (const topic of candidates) {
    if (topic.keywords.some((kw) => hayPrimary.includes(kw))) return topic
  }
  if (stem) {
    for (const topic of candidates) {
      if (topic.keywords.some((kw) => stem.includes(kw))) return topic
    }
  }
  // Cross-category keyword search before falling back
  for (const topic of TAKKEN_CORE_TOPICS) {
    if (topic.keywords.some((kw) => tag.includes(kw))) return topic
  }
  const fallbackId = category === '其他' ? 'kenri-ishi' : CATEGORY_FALLBACK_TOPIC[category]
  return CORE_TOPIC_BY_ID.get(fallbackId) ?? TAKKEN_CORE_TOPICS[0]!
}

/** Finds the best-matching reference topics (考点速查) for a given question. */
export function findMatchingTopics(
  question: TakkenQuestion,
  allTopics: TakkenTopic[],
  limit = 3,
): TakkenTopic[] {
  const core = resolveCoreTopic(question.tag, question.title, question.stem)
  const exact: TakkenTopic[] = []
  const sameCore: TakkenTopic[] = []

  for (const topic of allTopics) {
    if (topic.source && question.title && topic.source.includes(question.title)) {
      exact.push(topic)
      continue
    }
    if (topic.examSprint) continue
    const topicCore = resolveCoreTopic(topic.tag, topic.title.zh)
    if (topicCore.id === core.id) sameCore.push(topic)
  }

  // Prefer exact source match first, then same core topic
  const merged: TakkenTopic[] = []
  const seen = new Set<string>()
  for (const item of [...exact, ...sameCore]) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    merged.push(item)
    if (merged.length >= limit) break
  }
  return merged
}

/**
 * 举一反三同类真题推荐: finds OTHER past questions under the exact same Core Topic (or sharing the
 * same comparison table) so the learner immediately tests conceptual transfer rather than rote memory.
 */
export function findTransferQuestions(
  question: TakkenQuestion,
  allQuestions: TakkenQuestion[],
  questionRecords: TakkenAttemptMap,
  getReviewCard: (id: string) => TakkenReviewCard | undefined,
  limit = 3,
): TakkenQuestion[] {
  const core = resolveCoreTopic(question.tag, question.title, question.stem)
  const sourceTable = getReviewCard(question.id)?.table

  const scored = allQuestions
    .filter((other) => other.id !== question.id)
    .map((other) => {
      const otherCore = resolveCoreTopic(other.tag, other.title, other.stem)
      const sameTable = !!sourceTable && getReviewCard(other.id)?.table === sourceTable
      if (otherCore.id !== core.id && !sameTable) return null
      const rec = questionRecords[other.id]
      let score = 0
      if (sameTable) score += 6
      if (other.tag === question.tag) score += 3
      if (!rec || rec.attempts === 0) score += 4 // prefer fresh transfer question
      else if (needsReview(rec)) score += 5 // or one also needing review
      if (other.title.startsWith('令和8') || other.title.startsWith('令和7') || other.title.startsWith('令和6')) {
        score += 2
      }
      return { question: other, score }
    })
    .filter((item): item is { question: TakkenQuestion; score: number } => item !== null)
    .sort((a, b) => b.score - a.score)

  return scored.slice(0, limit).map((item) => item.question)
}

/**
 * 举一反三同类判断卡推荐: finds judgement cards from OTHER questions in the same Core Topic,
 * prioritizing unmastered / unseen statements for instant transfer drilling inside Today's Training.
 */
export function findTransferCards(
  sourceQuestionId: string,
  sourceCoreTopicId: string,
  allCards: TakkenCard[],
  cardRecords: TakkenAttemptMap,
  excludeCardIds: Set<string>,
  limit = 3,
): TakkenCard[] {
  const seenQuestions = new Set<string>([sourceQuestionId])
  const candidates = allCards
    .filter((card) => {
      if (card.questionId === sourceQuestionId) return false
      if (excludeCardIds.has(card.id)) return false
      const core = resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem)
      return core.id === sourceCoreTopicId
    })
    .map((card) => {
      const rec = cardRecords[card.id]
      let score = 0
      if (needsReview(rec)) score += 6
      else if (!rec) score += 4
      if (isDueToday(rec)) score += 3
      if (card.timesReported >= 2) score += 2
      if (/^令和[678]/.test(card.title)) score += 1
      return { card, score }
    })
    .sort((a, b) => b.score - a.score)

  const picked: TakkenCard[] = []
  for (const { card } of candidates) {
    if (seenQuestions.has(card.questionId)) continue
    seenQuestions.add(card.questionId)
    picked.push(card)
    if (picked.length >= limit) break
  }
  return picked
}

export interface CoreTopicMasteryStat {
  topic: TakkenCoreTopic
  questionCount: number
  cardCount: number
  topicNoteCount: number
  /** Unified counts across whole questions + judgement cards. */
  practicedUnits: number
  masteredUnits: number
  needsReviewUnits: number
  dueTodayUnits: number
  totalUnits: number
  /** 0..1 unified mastery ratio. */
  masteryRatio: number
  /** Recent error rate across both card and question attempts (0..1, or null if untouched). */
  errorRate: number | null
  /** Higher score = more urgent to drill right now. */
  urgencyScore: number
  questionIds: string[]
}

export function computeCoreTopicStats(
  questions: TakkenQuestion[],
  cards: TakkenCard[],
  questionRecords: TakkenAttemptMap,
  cardRecords: TakkenAttemptMap,
  topics: TakkenTopic[],
  now: Date = new Date(),
  externalTopicErrorRate?: Map<string, number>,
): CoreTopicMasteryStat[] {
  const byCore = new Map<string, {
    questions: TakkenQuestion[]
    cards: TakkenCard[]
    noteCount: number
  }>()

  for (const core of TAKKEN_CORE_TOPICS) {
    byCore.set(core.id, { questions: [], cards: [], noteCount: 0 })
  }
  for (const q of questions) {
    const core = resolveCoreTopic(q.tag, q.title, q.stem)
    byCore.get(core.id)?.questions.push(q)
  }
  for (const c of cards) {
    const core = resolveCoreTopic(`${c.category}・${c.topic}`, c.title, c.stem)
    byCore.get(core.id)?.cards.push(c)
  }
  for (const t of topics) {
    if (t.examSprint) continue
    const core = resolveCoreTopic(t.tag, t.title.zh)
    const entry = byCore.get(core.id)
    if (entry) entry.noteCount += 1
  }

  return TAKKEN_CORE_TOPICS.map((topic) => {
    const bucket = byCore.get(topic.id)!
    let practicedUnits = 0
    let masteredUnits = 0
    let needsReviewUnits = 0
    let dueTodayUnits = 0
    let totalAttempts = 0
    let totalWrong = 0
    let repeatMistakeBoost = 0

    for (const q of bucket.questions) {
      if (q.timesReported >= 2) repeatMistakeBoost += 1
      const rec = questionRecords[q.id]
      if (!rec || rec.attempts === 0) continue
      practicedUnits += 1
      totalAttempts += rec.attempts
      totalWrong += rec.wrong
      if (isMastered(rec)) masteredUnits += 1
      else if (needsReview(rec)) needsReviewUnits += 1
      if (isDueToday(rec, now)) dueTodayUnits += 1
    }
    for (const c of bucket.cards) {
      const rec = cardRecords[c.id]
      if (!rec || rec.attempts === 0) continue
      practicedUnits += 1
      totalAttempts += rec.attempts
      totalWrong += rec.wrong
      if (isMastered(rec)) masteredUnits += 1
      else if (needsReview(rec)) needsReviewUnits += 1
      if (isDueToday(rec, now)) dueTodayUnits += 1
    }

    const totalUnits = bucket.questions.length + bucket.cards.length
    const masteryRatio = totalUnits > 0 ? masteredUnits / totalUnits : 0
    const errorRate = totalAttempts > 0 ? totalWrong / totalAttempts : null
    const externalErr = externalTopicErrorRate?.get(topic.id) ?? 0
    const urgencyScore =
      dueTodayUnits * 3 +
      needsReviewUnits * 4 +
      (errorRate !== null ? errorRate * 10 : 0) +
      externalErr * (topic.examWeight * 4 + 6) +
      repeatMistakeBoost * 1.5 +
      topic.examWeight * (1 - masteryRatio)

    return {
      topic,
      questionCount: bucket.questions.length,
      cardCount: bucket.cards.length,
      topicNoteCount: bucket.noteCount,
      practicedUnits,
      masteredUnits,
      needsReviewUnits,
      dueTodayUnits,
      totalUnits,
      masteryRatio,
      errorRate,
      urgencyScore,
      questionIds: bucket.questions.map((q) => q.id),
    }
  })
}

/** Estimates a 50-question exam readiness score based on weighted subject mastery & accuracy. */
export function estimateExamReadiness(
  stats: CoreTopicMasteryStat[],
): { estimatedScore: number; practicedRatio: number; byCategory: { category: Exclude<TakkenCategory, '其他'>; weight: number; ratio: number; expected: number }[] } {
  let totalUnits = 0
  let totalPracticed = 0
  const byCategory = TAKKEN_CATEGORY_ORDER.map((category) => {
    const items = stats.filter((s) => s.topic.category === category)
    const weight = TAKKEN_CATEGORY_WEIGHTS[category]
    const units = items.reduce((sum, s) => sum + s.totalUnits, 0)
    const mastered = items.reduce((sum, s) => sum + s.masteredUnits, 0)
    const practiced = items.reduce((sum, s) => sum + s.practicedUnits, 0)
    totalUnits += units
    totalPracticed += practiced
    const ratio = units > 0 ? mastered / units : 0
    // Blend practiced accuracy + mastery coverage conservatively
    const expected = Math.round(weight * ratio * 10) / 10
    return { category, weight, ratio, expected }
  })
  const estimatedScore = Math.round(byCategory.reduce((sum, c) => sum + c.expected, 0))
  const practicedRatio = totalUnits > 0 ? totalPracticed / totalUnits : 0
  return { estimatedScore, practicedRatio, byCategory }
}

/**
 * Builds a structured Markdown prompt of today's missed items for deep AI Q&A / 举一反三. The Japanese
 * version leaves out the review card's rule, which exists in Chinese only; the learner's own 错因 is
 * quoted as written.
 */
export function buildAiReviewPrompt(
  missedQuestions: TakkenQuestion[],
  mistakeNotes: TakkenMistakeNotes,
  getReviewCard: (id: string) => TakkenReviewCard | undefined,
  inJapanese = false,
): string {
  const unique = [...new Map(missedQuestions.map((q) => [q.id, q])).values()]
  if (!unique.length) return ''

  const lines: string[] = inJapanese
    ? [
        '宅建士（宅地建物取引士）試験の受験勉強をしています。以下は今日間違えた、または自信がなかった過去問です。',
        '宅建の専門講師として、「重要論点」ごとに詳しく復習を手伝ってください：',
        '1. 各問題の**条文の本質と頻出のひっかけ**を指摘する（2026〜2027年の現行法を基準とする）。',
        '2. 混同しやすいルールを**比較まとめ表**に整理する。',
        '3. 間違えた論点ごとに**応用の正誤問題（○／×）を2問**作り、問題を先に並べてから解答と解説を付ける。',
        '',
        '---',
        '',
      ]
    : [
        '我正在备考日本宅建士（宅地建物取引士），以下是我今天做错或拿不准的真题。',
        '请你作为宅建金牌讲师，按「核心考点」帮我做深度复盘：',
        '1. 指出每道题的**法条本质与高频陷阱**（以2026-2027现行法为准）；',
        '2. 把容易混淆的规则整理成**对比速记表**；',
        '3. 为每个错题考点各出 **2 道举一反三变式判断题（○/×）**，先列题目再附答案和解析。',
        '',
        '---',
        '',
      ]

  unique.forEach((q, idx) => {
    const core = resolveCoreTopic(q.tag, q.title, q.stem)
    const note = mistakeNotes[q.id]
    const card = getReviewCard(q.id)
    const accepted = acceptedOptionIds(q).map((id) => q.options.findIndex((o) => o.id === id) + 1)
    lines.push(`### ${idx + 1}. ${q.title}（${inJapanese ? core.nameJa : `${TAKKEN_CATEGORY_NAMES[core.category].zh} / ${core.name}`}）`)
    lines.push(`- ${inJapanese ? '問題文' : '题干'}：${q.stem}`)
    q.options.forEach((opt, i) => {
      lines.push(`  ${i + 1}. ${opt.text}`)
    })
    lines.push(inJapanese ? `- 正解：${accepted.map((n) => `肢${n}`).join(' 又は ')}` : `- 官方正解：${accepted.map((n) => `选项${n}`).join(' 或 ')}`)
    if (note?.wrongChoice) lines.push(inJapanese ? `- 自分の誤答：肢${note.wrongChoice}` : `- 我的误选：选项${note.wrongChoice}`)
    if (note?.reason) lines.push(`- ${inJapanese ? '間違えた原因のメモ' : '我的错因笔记'}：${note.reason}`)
    if (card?.answer && !inJapanese) lines.push(`- 核心规则：${card.answer}`)
    lines.push('')
  })

  return lines.join('\n')
}
