---
name: exam-game-design
description: >-
  Domain design playbook for turning Japanese certification exams (宅建士 Takken,
  日商簿記 Boki, 基本情報技術者 FE, and future knowledge tests) into authentic,
  high-immersion playable web games (Papers-Please inspection, multi-fault
  auditing, roguelike card decks, accounting desk sims) without devolving into
  dry quiz forms. Use whenever designing, building, or reviewing an exam-based
  game view, case data generator, or study-to-game adapter.
---

# Exam-Game Design Playbook（知识考试游戏化设计规范）

Use this skill alongside `.agents/skills/game-feel`, `game-ui-ux`, `dialogue-systems`, and `web-game-playtest` whenever working on gamified exam modes.

---

## 1. Core Immersion Laws（防出戏铁律）

1. **NEVER paste raw third-person exam stems into in-world documents.**
   - Bad (exam sheet): `"Aは、その媒介により建築工事完了前の建物の売買契約を成立させ…"` / `"令和5年 問32"` / `"誤っているものはどれか"`
   - Good (applicant declaration card):
     - Field label: `物件特定方法`
     - Scannable headline (`big` / `bigZh`, ≤ 14 chars): `35条図書を転用` / `沿用35条图纸`
     - Short 1-line note (`subJa` / `subZh`, ≤ 18 chars): `37条の別途記載なし` / `未另在37条书面载明`
   - **Exam citations (`出典：令和X年 問Y`) belong ONLY on the post-verdict receipt / debrief**, never in visitor speech, serial numbers, or active documents.
2. **Character, dialogue, and documents MUST belong to one coherent world.**
   - The visitor's role, opening line, and interrogation replies must directly match the document they hand across the counter.
   - Avoid supernatural tropes (monsters/aliens) unless the core mechanic truly depends on visual anomaly spotting. For legal/accounting/IT compliance games, **grounded white-collar suspects / real-world operators** keep tone coherent and prevent visual spoilers.
3. **NEVER spoil the answer visually before the player reads the rules.**
   - Do not distort faces, flash monster eyes, or highlight the wrong clause before the player investigates.
   - Investigative tools (UV lamp, hotline registry, cross-examination) must reveal **diegetic counter-evidence** (erased ink, official registry records, nervous verbal slips about a real clause detail) — NOT raw "RNG 80% nervous dice" or instant "Answer: True" cheat buttons unless priced as an explicit high-cost hint that records the item as unmastered.

---

## 2. High-ROI Exam Gameplay Loop（兼顾好玩与过关）

1. **Prefer Multi-Fault Audit Checklists (0–3+ violations) over 4-choice elimination.**
   - In 4-choice "find the 1 wrong item" modes, players stop reading as soon as they spot 1 mistake (wasting 75% of the study material).
   - Giving each visitor **0 to 3 violations across 4 short declaration cards** forces independent `适法 ✓ / 违规 ✕` judgment on every item, directly training high-difficulty 「個数問題」 intuition and 3×-ing knowledge throughput.
2. **Resource Tension without Punishing Learning:**
   - Do NOT charge earned money for every single lookup (players hoard money and stop using tools).
   - Instead, use a **per-case Probe Budget (e.g., 3 查证点数)** shared across Intercom / Registry / UV, paired with risk/reward bonuses:
     - **Iron Eye (`铁眼 +50%`)**: Perfect audit with 0 probes spent.
     - **Combo Streak**: Consecutive perfect cases boost payout.
     - **High-Stakes Wager (`赌警徽 ×2`)**: Double reward on perfect, zero reward + credit loss on any error.
3. **Avoid Multi-Popup Quiz Fatigue:**
   - When auditing 4 clauses with `✓ / ✕`, do NOT pop up a separate 4-choice quiz for every single violation. Reveal clause-by-clause results with punchy sound + visual stamps, then show clean bilingual legal explanations directly on the card.
4. **Spaced-Repetition Sync (Always Close the Study Loop):**
   - Every judged clause/case must write back to the exam's spaced-repetition queue (`applyTakkenAnswer` / `saveTakkenCardRecords` / `saveTakkenAttempts`).
   - Items solved via an instant-reveal hint (e.g., UV answer reveal) must be logged as **unmastered / review-needed**, never falsely promoted to mastered.

---

## 3. UI Layout & Game-Feel Checklist（实机验收红线）

Run through this checklist in a real browser (`1280×800` desktop + `390px` mobile) before declaring any game view done:

- [ ] **Zero 1-screen scroll wall**: On `1280×800`, the player should see the character booth AND at least 3–4 scannable declaration cards without tedious scrolling.
- [ ] **Zero overlay collisions**:
  - Speech bubbles MUST hide when the security shutter closes (`LOCKED`) and never cover police/arrest faces or floating reward popups (`CUFFED!`).
  - Sticky bottom action bars MUST never obscure card buttons or result summaries (always reserve matching bottom padding).
  - Top status bars (`信用 / 赏金 / 语言切换 / 退出`) stay visible when scrolling.
- [ ] **Active/Focus Button Contrast**: Selected stamp buttons (`适法` / `违规`) must keep crisp readable label text in `:hover`, `:focus`, and `:active` states.
- [ ] **Balanced Two-Column Weight**: Avoid leaving a large empty dark void under the left character booth; place live case telemetry, probe status, or diegetic desk tools there.
- [ ] **Strict Bilingual Purity (`language.test.mjs`)**:
  - `*Zh` fields contain pure Simplified Chinese (zero Japanese kana).
  - `*Ja` fields contain pure natural Japanese (zero Simplified Chinese characters).
  - Card headlines provide BOTH `big` (Japanese) and `bigZh` (Chinese) with matching figures.
  - Current-law accuracy checked against official 2026 standards (e-Gov for Takken, IPA for FE, JCCI for Boki).

---

## 4. Blueprint for Future Certification Games

- **日商簿记（Boki 3/2）**: *Midnight Audit Desk / 深夜会计事务所* — clients bring short invoices/vouchers (4 entries per sheet, 0–3 rigged accounts or unbalanced debits/credits); player stamps `记账合规 / 假账驳回` and balances journal entries to keep the client solvent.
- **基本情报技术者（FE）**: *Cyber Gate / 算法防御节点* — incoming network packets / code-trace cards (Subject A concepts + Subject B trace snippets) where player routes valid traffic and quarantines bugged/vulnerable packets under a 3-point diagnostic budget + roguelike wave escalation.
