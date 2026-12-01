/**
 * 奇门穿壬 · 影子追踪 v3（奇门两条；只记账，不投票，不进规则票，不改 AI 解读）。纯函数，无副作用。appliesTo: chuanren-exp
 *
 * 规格见 docs/SHADOW-v3.md（2026-12-01 冻结，kt 同日定）。两条都出自 2026-12-01 的案例复盘：
 *   Q1 失物：用神宫奇门空亡，或本盘星伏吟、门伏吟 → 记「找得到」（复盘：AI 遇空亡、伏吟多断找不到，实际多找到）
 *   Q2 健康：天芮宫乘白虎，或用神宫门迫、击刑、凶格，或六壬初传乘螣蛇白虎而为官鬼 → 记「不如愿」
 *      （复盘 #21 原话：「凡病符（天芮）带白虎、或用神逢门迫击刑凶格、以及六壬干支初传见螣蛇官鬼者，绝不可……断为良性轻症」）
 *      各条件分开记下，日后可看是哪一项在起作用。
 * 两条都只在触发时出票。计分对的是同一批触发题上 AI 解读的对错：要证明的是「AI 在这里断错了」，
 * 不是这条本身比瞎猜准（失物多半找得到，单比瞎猜没有意义）。
 * 只用转盘：飞盘的星门排法不同，本版不立。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenShadow3 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SPEC = { id: 'chuanren-shadow-v3', frozenAt: '2026-12-01', cutoff: '2026-12-01T00:00:00.000Z' };
  // 转盘九星、八门的本宫（中五不计）
  const HOME_XING = { 1: '蓬', 2: '芮', 3: '冲', 4: '辅', 6: '心', 7: '柱', 8: '任', 9: '英' };
  const HOME_MEN = { 1: '休', 2: '死', 3: '伤', 4: '杜', 6: '开', 7: '惊', 8: '生', 9: '景' };
  const G8 = ['1', '2', '3', '4', '6', '7', '8', '9'];

  /** 星伏吟：八星各在本宫；门伏吟：八门各在本宫（转盘星、门整体转动，八宫同时成立） */
  function fuYin(ch) {
    const xing = G8.every((g) => String((ch.jiuXing || {})[g] || '').includes(HOME_XING[g]));
    const men = G8.every((g) => String((ch.baMen || {})[g] || '').startsWith(HOME_MEN[g]));
    return { xing, men };
  }

  /**
   * 起盘时算好、存进记录。
   * @param a { school, chart, ws, Y, domain, c1 }  Y＝规则所用事宫（与 AI 用神同取）；ws＝Qimen-pwa wangshuai.analyze 的结果；
   *          c1＝六壬初传 { zhi, jiang, liuQin }（Q2 用）
   */
  function evaluate(a) {
    const out = { v: SPEC.id, Q1: null, Q2: null };
    if (a.school !== 'zhuanpan') return Object.assign(out, { reason: '飞盘本版不立' });
    const ch = a.chart || {}, Y = a.Y ? String(a.Y) : '';
    const wy = (Y && a.ws && a.ws.gongs && a.ws.gongs[Y]) || {};
    if (a.domain === 'lost_item') {
      const fy = fuYin(ch);
      const kong = !!wy.kongWang;
      out.Q1 = { Y, kong, fuYinXing: fy.xing, fuYinMen: fy.men, fired: !!Y && (kong || fy.xing || fy.men), reason: Y ? '' : '用神未落宫' };
    }
    if (a.domain === 'health') {
      const rui = G8.find((g) => String((ch.jiuXing || {})[g] || '').includes('芮')) || '';
      const ruiHu = !!rui && (ch.baShen || {})[rui] === '白虎';
      const ky = (Y && ((ch.jiuGongAnalysis || {})[Y] || {}).keYing) || null;
      const xiongGe = !!ky && ky.jiXiong === 'xiong';
      const c1 = a.c1 || {};
      const sheGui = (c1.jiang === '螣蛇' || c1.jiang === '白虎') && (c1.liuQin === '鬼' || c1.liuQin === '官');
      out.Q2 = { Y, rui, ruiHu, menPo: !!wy.menPo, jiXing: !!wy.jiXing, xiongGe, ge: ky ? ky.name || '' : '', c1: c1.zhi || '', sheGui,
        fired: ruiHu || !!wy.menPo || !!wy.jiXing || xiongGe || sheGui };
    }
    return out;
  }

  const EVAL = [{ fired: 10, label: '第一次评估' }, { fired: 25, label: '第二次（最后一次）评估' }];
  const MARGIN = 0.15;

  /**
   * @param records 案例本全部记录；CB＝core/casebook.js
   * 只认起盘时存下的 rec.shadow3。触发题里取有是非标注、且有 AI 结论的，比这条与 AI 谁对得多。
   */
  function stats(records, CB) {
    const done = CB.dedupe((records || []).filter((r) => r && r.feedback && r.feedback.archived));
    const isTest = (r) => String(r.createdAt || '') >= SPEC.cutoff;
    const one = (pool, key, predGood) => {
      const xs = pool.filter((r) => r.shadow3 && r.shadow3.v === SPEC.id && r.shadow3[key]);
      const lab = xs.filter((r) => CB.outcome(r) !== null);
      const fired = lab.filter((r) => r.shadow3[key].fired), rest = lab.filter((r) => !r.shadow3[key].fired);
      const both = fired.filter((r) => CB.aiPred(r) !== null);
      const ruleRight = both.filter((r) => CB.outcome(r) === predGood).length;
      const aiRight = both.filter((r) => CB.aiPred(r) === CB.outcome(r)).length;
      const rate = (a) => (a.length ? a.filter((r) => CB.outcome(r)).length / a.length : null);
      const n = both.length;
      const diff = n ? (ruleRight - aiRight) / n : null;
      let reached = null;
      for (const e of EVAL) if (n >= e.fired) reached = e;
      let verdict = null;
      if (reached) verdict = diff >= MARGIN ? '通过' : diff <= 0 ? '停止' : reached === EVAL[1] ? '停止' : '继续';
      return { total: xs.length, labeled: lab.length, fired: fired.length, n, ruleRight, aiRight, diff, reached, verdict,
        next: EVAL.find((e) => n < e.fired) || null, goodRateFired: rate(fired), goodRateRest: rate(rest) };
    };
    const part = (pool) => ({ Q1: one(pool, 'Q1', true), Q2: one(pool, 'Q2', false) });
    return { spec: SPEC, test: part(done.filter(isTest)), lookback: part(done.filter((r) => !isTest(r))) };
  }

  return { SPEC, HOME_XING, HOME_MEN, EVAL, MARGIN, fuYin, evaluate, stats };
});
