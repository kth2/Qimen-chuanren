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
 *
 * 规则 7（应期）另有口径（kt 2026-12-10 定，docs/SPEC-v2.md「规则 7 评估」）：检验集为 2026-11-05 起录入，≥40 题第一次评估；
 * 命中 ≥ 瞎猜 1.5 倍且 p<0.05 通过，命中不多于瞎猜期望停止。2026-12-10 第一次评估判停止，记在 EVAL_R7。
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
    // 规则 5（方位，2 题）规格未设成败判定，照旧。规则 7 另见 EVAL_R7
  };

  /** 规则 7 第一次评估：kt 12-10 补判导出（182 例），套上 12-10 更正文件后算出 */
  const EVAL_R7 = {
    at: '2026-12-10',
    basis: { export: 'qimen-chuanren-cases-2026-12-10_1.json', patch: 'qimen-chuanren-patch-2026-12-10.json（应期 51 条、Claude 补判代填 170 条）', cutoff: '2026-11-05' },
    test: { n: 44, hit: 5, expect: 7.08, ratio: 0.71, p: 0.8715 },
    sameDayExcluded: { n: 26, hit: 3, expect: 4.75 },
    verdict: '停止',
  };

  /** 某条规则当前的判定：'停止' | '通过' | '继续' | ''（未判） */
  function statusOf(rule) {
    if (rule === 7) return EVAL_R7.verdict;
    const r = EVAL1.rules[rule];
    return r ? r.verdict : '';
  }
  /** 判定出自哪一次评估（面板、准确率页注明用） */
  const evalAt = (rule) => (rule === 7 ? EVAL_R7.at : EVAL1.rules[rule] ? EVAL1.at : '');
  const stopped = (rule) => statusOf(rule) === '停止';
  const STOPPED = Object.keys(EVAL1.rules).map(Number).filter(stopped);   // 第一次评估（是非题）停止者
  const STOPPED_ALL = STOPPED.concat(stopped(7) ? [7] : []).sort((a, b) => a - b);

  return { EVAL1, EVAL_R7, statusOf, evalAt, stopped, STOPPED, STOPPED_ALL };
});
