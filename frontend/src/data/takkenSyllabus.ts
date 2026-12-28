import type { TakkenCategory } from '@/utils/takkenCategories'

export interface TakkenSyllabusItem {
  label: string
  labelJa: string
  keywords: string[]
}

// 参考清单：按主流宅建教材目录整理的常见考点，不是官方数字，仅用于估算"知识点覆盖广度"。
export const TAKKEN_SYLLABUS: Record<Exclude<TakkenCategory, '其他'>, TakkenSyllabusItem[]> = {
  '权利关系': [
    { label: '制限行为能力者', labelJa: '制限行為能力者', keywords: ['制限行为能力者'] },
    { label: '意思表示', labelJa: '意思表示', keywords: ['意思表示', '心裡留保', '虚偽表示', '错误', '诈欺', '胁迫'] },
    { label: '代理', labelJa: '代理', keywords: ['代理'] },
    { label: '时效', labelJa: '時効', keywords: ['时效'] },
    { label: '物权变动与对抗要件', labelJa: '物権変動と対抗要件', keywords: ['物权变动', '对抗要件'] },
    { label: '共有', labelJa: '共有', keywords: ['共有'] },
    { label: '抵当权・根抵当权', labelJa: '抵当権・根抵当権', keywords: ['抵当权', '根抵当权'] },
    { label: '保证・连带保证', labelJa: '保証・連帯保証', keywords: ['保证'] },
    { label: '连带债务', labelJa: '連帯債務', keywords: ['连带债务'] },
    { label: '债权让渡', labelJa: '債権譲渡', keywords: ['债权让渡', '债权总则', '将来债权'] },
    { label: '债务不履行・契约解除', labelJa: '債務不履行・契約解除', keywords: ['债务不履行', '契约解除'] },
    { label: '契约总论', labelJa: '契約総論', keywords: ['契约总论', '同时履行'] },
    { label: '买卖（契约不适合责任）', labelJa: '売買（契約不適合責任）', keywords: ['売买', '契约不适合责任'] },
    { label: '赁贷借契约', labelJa: '賃貸借契約', keywords: ['赁贷借契约', '赁贷借/使用贷借', '转租', '适法转贷'] },
    { label: '使用贷借契约', labelJa: '使用貸借契約', keywords: ['使用贷借'] },
    { label: '借地借家法（借地）', labelJa: '借地借家法（借地）', keywords: ['借地借家法', '借地权', '定期借地', '代诺许可'] },
    { label: '借地借家法（借家/建物）', labelJa: '借地借家法（借家・建物）', keywords: ['借地借家法（建物）', '定期建物赁贷借', '借家', '普通建物赁贷借'] },
    { label: '相续', labelJa: '相続', keywords: ['法定相续', '相续', '继承'] },
    { label: '请负契约', labelJa: '請負契約', keywords: ['请负契约'] },
    { label: '不当得利・事务管理・不法行为', labelJa: '不当利得・事務管理・不法行為', keywords: ['不当得利', '事务管理', '不法行为'] },
    { label: '区分所有法', labelJa: '区分所有法', keywords: ['区分所有法'] },
    { label: '不动产登记法', labelJa: '不動産登記法', keywords: ['不动产登记法', '表示登记', '权利登记'] },
  ],
  '法令上的限制': [
    { label: '国土利用计画法', labelJa: '国土利用計画法', keywords: ['国土利用计画法'] },
    { label: '都市计画法（区域区分・用途地域）', labelJa: '都市計画法（区域区分・用途地域）', keywords: ['都市计画法'] },
    { label: '都市计画法（开发许可）', labelJa: '都市計画法（開発許可）', keywords: ['开发许可'] },
    { label: '建筑基准法（用途・建蔽率・容积率）', labelJa: '建築基準法（用途・建蔽率・容積率）', keywords: ['建筑基准法'] },
    { label: '建筑基准法（防火・道路制限）', labelJa: '建築基準法（防火・道路制限）', keywords: ['防火', '道路制限'] },
    { label: '农地法', labelJa: '農地法', keywords: ['农地法'] },
    { label: '土地区画整理法', labelJa: '土地区画整理法', keywords: ['土地区画整理法'] },
    { label: '盛土规制法', labelJa: '盛土規制法', keywords: ['盛土规制法'] },
  ],
  '税に関する法令': [
    { label: '不动产取得税', labelJa: '不動産取得税', keywords: ['不动产取得税'] },
    { label: '固定资产税', labelJa: '固定資産税', keywords: ['固定资产税'] },
    { label: '印纸税', labelJa: '印紙税', keywords: ['印纸税'] },
    { label: '登录免许税', labelJa: '登録免許税', keywords: ['登録免许税'] },
    { label: '所得税（让渡所得）', labelJa: '所得税（譲渡所得）', keywords: ['讓渡所得', '所得税'] },
    { label: '不动产鉴定评价基准・地价公示法', labelJa: '不動産鑑定評価基準・地価公示法', keywords: ['价格评定', '不动产鑑定评价基准', '地价公示法'] },
  ],
  '宅地建物取引业法等': [
    { label: '宅建业的定义与免许', labelJa: '宅建業の定義と免許', keywords: ['免许', '宅建业的定义'] },
    { label: '宅建士登录・证明书', labelJa: '宅建士登録・宅建士証', keywords: ['宅建士登録', '证明书'] },
    { label: '营业保证金', labelJa: '営業保証金', keywords: ['营业保证金'] },
    { label: '保证协会', labelJa: '保証協会', keywords: ['保证协会'] },
    { label: '媒介契约', labelJa: '媒介契約', keywords: ['媒介契约'] },
    { label: '35条书面', labelJa: '35条書面', keywords: ['35条书面', '重要事项说明'] },
    { label: '37条书面', labelJa: '37条書面', keywords: ['37条书面'] },
    { label: '8种限制', labelJa: '8種制限', keywords: ['8种限制', 'クーリングオフ'] },
    { label: '手付金等保全措置', labelJa: '手付金等の保全措置', keywords: ['手付金等保全措置'] },
    { label: '报酬额的限制', labelJa: '報酬額の制限', keywords: ['报酬关连', '报酬额'] },
    { label: '自卖制限', labelJa: '自ら売主制限', keywords: ['自ら売主'] },
    { label: '广告规制', labelJa: '広告規制', keywords: ['广告规制', '誇大广告'] },
    { label: '监督处分与罚则', labelJa: '監督処分と罰則', keywords: ['监督处分', '罚则'] },
    { label: '住宅瑕疵担保履行法', labelJa: '住宅瑕疵担保履行法', keywords: ['住宅瑕疵担保履行法'] },
    { label: '案内所等的届出', labelJa: '案内所等の届出', keywords: ['案内所'] },
    { label: '从业者名簿・标识', labelJa: '従業者名簿・標識', keywords: ['从业者名簿', '标识'] },
  ],
}
