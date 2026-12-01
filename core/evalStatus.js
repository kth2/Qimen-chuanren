/**
 * 奇门穿壬 · 规则的评估判定（照冻结规格记录，不随案例增减而变）。纯函数，无副作用。appliesTo: chuanren-exp
 *
 * 规格：各规则的评估点只看两次——是非题 ≥40 且如愿、不如愿各 ≥10；≥100 且各 ≥25。
 * 判定照 core/casebook.js stats()：比同批 AI 结论高 5 个百分点且本身 ≥55% 为通过；低于 AI 为停止；其余继续。
 *
 * 第一次评估：2026-12-01，kt 的案例本导出（163 例，去重归档 148 例，是非题 73 题：如愿 35、不如愿 38）。
 * 判定由 casebook.stats(…, { rulesVersion: '2.3.0' }) 算出，原样记在下面。到第二次评估前不再重算、不再改。
 *
 * 处置（kt 2026-12-01 决定）：判「停止」的规则照算、照记账，面板照列并标明停止，但不再送进 AI 解读。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenEvalStatus = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EVAL1 = {
    at: '2026-12-01',
    basis: { export: 'qimen-chuanren-cases-2026-12-01.json', records: 163, archived: 148, yesno: 73, pos: 35, neg: 38 },
    ai: { n: 57, balanced: 0.599 },
    rules: {
      1: { n: 47, balanced: 0.552, verdict: '停止' },
      2: { n: 36, balanced: 0.472, verdict: '停止' },
      3: { n: 73, balanced: 0.486, verdict: '停止' },
      4: { n: 17, balanced: 0.514, verdict: '停止' },
      6: { n: 22, balanced: 0.695, verdict: '通过' },
      8: { n: 16, balanced: 0.603, verdict: '继续' },
      9: { n: 14, balanced: 0.35, verdict: '停止' },
      10: { n: 27, balanced: 0.475, verdict: '停止' },
    },
    // 规则 5（方位，2 题）、规则 7（应期，89 题命中 14，瞎猜 13.67）规格未设成败判定，照旧
  };

  /** 某条规则当前的判定：'停止' | '通过' | '继续' | ''（未判） */
  function statusOf(rule) {
    const r = EVAL1.rules[rule];
    return r ? r.verdict : '';
  }
  const stopped = (rule) => statusOf(rule) === '停止';
  const STOPPED = Object.keys(EVAL1.rules).map(Number).filter(stopped);

  return { EVAL1, statusOf, stopped, STOPPED };
});
