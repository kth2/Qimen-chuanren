/**
 * 奇门穿壬 · 同类事底率，与影子追踪 v4（只显示、只记账；不投票，不进规则票，不改 AI 解读）。纯函数，无副作用。appliesTo: chuanren-exp
 *
 * 规格：docs/SHADOW-v4.md（2027-01-02）。
 * 底率不是断法，与盘无关：只看问句字面属哪类事，报同类旧案里有几成如愿。用处是提醒——AI 断得与同类多数相反时，理由要够硬。
 *
 *   D1 底率：失物、担心小事 → 记如愿；重病问吉凶、求复合 → 记不如愿。比的是同一批题上它与 AI 谁对得多。
 *   D2 时干宫八神：时干宫乘吉神（值符、太阴、六合、九地、九天）→ 记不如愿；乘凶神（螣蛇、白虎、玄武）→ 记如愿。
 *      方向与书上相反，是从两本旧案里筛出来的，没有书证，极可能是碰巧，故只记账。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenDiLv = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SPEC = { id: 'chuanren-shadow-v4', frozenAt: '2027-01-02', cutoff: '2027-01-03T00:00:00.000Z' };

  /** old：奇门 app 案例本（2026-10-14 前，先看的一批）；cr：穿壬案例本（至 2027-01-02，后看的一批）。[如愿, 题数] */
  const KINDS = {
    shiwu: { label: '失物、走失的猫狗', good: true, say: '找到', old: [29, 35], cr: [25, 26] },
    danyou: { label: '担心的小事（会不会被查、被拍、被罚……）', good: true, say: '没有发生', old: [10, 10], cr: [3, 3] },
    zhongbing: { label: '重病、急救问吉凶', good: false, say: '转好', old: [2, 9], cr: [1, 7] },
    fuhe: { label: '分手后求复合', good: false, say: '复合', old: [0, 5], cr: [0, 0] },
  };
  const RE = {
    fuhe: /复合|和好|挽回|挽留/,
    zhongan: /纪委|纪监|判刑|坐牢|牢狱|拘留|拘刑|被抓捕|刑拘/,       // 已成案的官非：两本都不到 10 题，不报底率；先拦下，免得落进「小事」
    lost: /丢|不见|找不|走失|掉了|放哪|飞走|没回来|找到|找回|寻回|在哪里|猫.{0,6}回来|狗.{0,6}回来/,
    seek: /找|丢|不见|回来|哪|寻/,
    notThing: /孩子走失|岁.{0,12}走失|孩子找不到|找不到人|离家出走|出走|失联|工作室|客户|负责|女朋友|男朋友|对象|何因失联|连人带船|联系不上|出事|车辆的人|的工作|来问什么/,
    sick: /昏迷|昏倒|晕倒|抢救|脑出血|脑溢血|脑梗|脑堵|病重|病危|ICU|1CU|癌|肿瘤|吐血|咳血|喘不上气|不良反应|卧床|心衰|生命危险|胎心|保住|停育|住院.{0,30}凶/i,
    jx: /吉凶|能好|好转|改善|能活|凶|严重|能不能|能否|会不会|有没有|危险|保住|顺利/,
    worry: /会不会.{0,14}(被|罚|扣分|查|拍|举报|投诉|处分)|会被.{0,10}(查|抓|罚|投诉|举报)|有没有.{0,6}(查|伤到|拍)|被抓拍|查酒驾|遭到投诉|罚款/,
  };
  /** 去掉选项：选项里的「抢救」「复婚」不是所问之事 */
  const bare = (q) => String(q || '').replace(/\s+/g, '').replace(/[①-⑩][^①-⑩?？]*/g, '').replace(/(?<![A-Za-z])[A-F][.．、:：)）]?[\u4e00-\u9fa5][^A-F?？]*/g, '');
  /** 问句 → 事类键；不属这几类回 '' */
  function kindOf(q) {
    const s = bare(q);
    if (RE.fuhe.test(s)) return 'fuhe';
    if (RE.zhongan.test(s)) return '';
    if (RE.sick.test(s)) return RE.jx.test(s) ? 'zhongbing' : '';
    if (RE.lost.test(s) && RE.seek.test(s) && !RE.notThing.test(s)) return 'shiwu';
    if (RE.worry.test(s)) return 'danyou';
    return '';
  }
  /** 给界面：{ kind, label, say, good, hit, n }，hit／n＝两本合计；不属这几类回 null */
  function lookup(q) {
    const kind = kindOf(q); if (!kind) return null;
    const K = KINDS[kind];
    return { kind, label: K.label, say: K.say, good: K.good, hit: K.old[0] + K.cr[0], n: K.old[1] + K.cr[1], old: K.old, cr: K.cr };
  }

  const G8 = ['1', '2', '3', '4', '6', '7', '8', '9'];
  const JIA = { 甲子: '戊', 甲戌: '己', 甲申: '庚', 甲午: '辛', 甲辰: '壬', 甲寅: '癸' };
  const JI = ['值符', '太阴', '六合', '九地', '九天'], XIONG = ['螣蛇', '白虎', '玄武'];
  /** 起盘时算好存进记录（D2）。只用转盘 */
  function evaluate(a) {
    const out = { v: SPEC.id, D2: null };
    if (a.school !== 'zhuanpan') return out;
    const ch = a.chart || {}, t = String((ch.siZhu || {}).time || ''), gan = t[0] === '甲' ? JIA[t] : t[0];
    const g = gan && G8.find((x) => String(((ch.jiuGongAnalysis || {})[x] || {}).tianGan || '').includes(gan));
    const shen = g ? String(ch.jiuGongAnalysis[g].shen || '') : '';
    out.D2 = { gong: g || '', shen, vote: JI.includes(shen) ? -1 : XIONG.includes(shen) ? 1 : 0 };
    return out;
  }

  const EVAL_D1 = [{ n: 20, label: '第一次评估' }, { n: 50, label: '第二次（最后一次）评估' }];
  const MARGIN = 0.15;
  /** D1 比同批 AI；D2 照规则 1–10 的口径（CB.EVAL：≥40 且各 ≥10；≥100 且各 ≥25） */
  function stats(records, CB) {
    const test = CB.dedupe((records || []).filter((r) => r && r.feedback && r.feedback.archived))
      .filter((r) => String(r.createdAt || '') >= SPEC.cutoff && CB.outcome(r) !== null);
    const last = (pts, ok) => pts.filter(ok).pop() || null;
    // D1
    const xs = test.map((r) => ({ r, k: kindOf(r.question) })).filter((x) => x.k && CB.aiPred(x.r) !== null);
    const right = xs.filter((x) => CB.outcome(x.r) === KINDS[x.k].good).length, ai = xs.filter((x) => CB.aiPred(x.r) === CB.outcome(x.r)).length;
    const n = xs.length, diff = n ? (right - ai) / n : null, r1 = last(EVAL_D1, (e) => n >= e.n);
    const v1 = !r1 ? null : diff >= MARGIN ? '通过' : diff <= 0 || r1 === EVAL_D1[1] ? '停止' : '继续';
    // D2
    const ys = test.filter((r) => r.shadow4 && r.shadow4.v === SPEC.id && r.shadow4.D2 && r.shadow4.D2.vote);
    const s = CB.score(ys.map((r) => ({ pred: r.shadow4.D2.vote > 0, truth: CB.outcome(r) })));
    const a = CB.score(ys.filter((r) => CB.aiPred(r) !== null).map((r) => ({ pred: CB.aiPred(r), truth: CB.outcome(r) })));
    const r2 = last(CB.EVAL, (e) => s.n >= e.n && s.pos >= e.each && s.neg >= e.each);
    const pass = r2 && a.balanced != null && s.balanced >= 0.55 && s.balanced >= a.balanced + 0.05;
    const v2 = !r2 || a.balanced == null ? null : pass ? '通过' : s.balanced < a.balanced || r2 === CB.EVAL[1] ? '停止' : '继续';
    return { spec: SPEC,
      D1: { n, right, ai, diff, verdict: v1, next: EVAL_D1.find((e) => n < e.n) || null },
      D2: Object.assign({}, s, { ai: a, verdict: v2, next: CB.EVAL.find((e) => !(s.n >= e.n && s.pos >= e.each && s.neg >= e.each)) || null }) };
  }
  return { SPEC, KINDS, EVAL_D1, MARGIN, kindOf, lookup, evaluate, stats };
});
