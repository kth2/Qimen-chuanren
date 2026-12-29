/**
 * 奇门穿壬 · 复盘心得提示（只显示、不投票、不进规则账本）。纯函数，无副作用。appliesTo: chuanren-exp
 *
 * 起新盘时，从已做过 AI 复盘的旧案例里，找与本盘同盘或同课的，把当时的复盘心得列出来，供对照解盘思路。
 *   · 同盘：同一派、同局、同时柱 → 奇门整盘的门、星、神、天地盘干全同。
 *   · 同课：日柱同、天地盘位差同（月将减占时）→ 六壬四课三传全同（与「书中同课案例」同一定义，casematch.js）；
 *     月将、占时也都同的是全同，否则天将可能因昼夜不同。
 *
 * 2026-12-29（kt 定）：只认同盘、同课。旧法逐项比盘象、凑分到 3 就列，拿 182 例核对，
 * 列出的六成与本盘、本题都不沾，已废；「同类事」也不作为列出的理由——太杂，不能照同盘同课的思路来解。
 *
 * 纪律（照方法登记总表「单例对错只记录，不改状态」）：这里列的是单个案例的事后总结，不是规则，也没有检验过；界面上要标明。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./casematch.js'));
  else root.LiurenXinDe = factory(root.LiurenCaseMatch);
})(typeof self !== 'undefined' ? self : this, function (CM) {
  'use strict';

  /** 局名去掉（中元）（自定义）等后缀：排盘只看阴阳遁与局数 */
  const juOf = (s) => String(s || '').replace(/\s*[（(].*$/, '');

  /** 一例的盘课要素。新盘与旧案例同一形状：{ school, juShu, siZhu, yueJiang } */
  function keyOf(p) {
    const sz = p.siZhu || {}, ju = juOf(p.juShu);
    return {
      school: p.school || '', ju, day: sz.day || '', time: sz.time || '', yueJiang: p.yueJiang || '',
      diff: p.yueJiang && sz.time ? CM.diffOf(p.yueJiang, sz.time[1]) : null,
    };
  }
  const recKey = (rec) => keyOf({ school: (rec.input || {}).school, juShu: (rec.chart || {}).juShu, siZhu: (rec.chart || {}).siZhu, yueJiang: (rec.liuren || {}).yueJiang });

  /** 两例的关系；都不是回 null */
  function relate(a, b) {
    const tongPan = !!(a.school && a.ju && a.time && a.school === b.school && a.ju === b.ju && a.time === b.time);
    const tongKe = !!(a.day && a.diff != null && a.day === b.day && a.diff === b.diff);
    if (!tongPan && !tongKe) return null;
    return { tongPan, tongKe, quanTong: tongKe && a.yueJiang === b.yueJiang && a.time[1] === b.time[1], sameDay: a.day === b.day };
  }

  /** 复盘里点名的六壬条目（规则 7–10、六壬推理、贵人、旬空、四课三传） */
  const LR_ITEM = /^(tl-|xk$|gui$|sc$|ke$|r7$|r8$|r9$|r10$)/;
  function notesOf(review, liuren) {
    return [...(review.misweighted || []), ...(review.misreads || [])].filter(Boolean)
      .map((m) => ({ itemId: m.itemId || m.basedOn || '', how: m.how || 'misread', why: m.why || m.what || '' }))
      .filter((m) => m.itemId && LR_ITEM.test(m.itemId) === liuren);
  }
  const lrNotes = (review) => notesOf(review, true);
  const qmNotes = (review) => notesOf(review, false);

  /**
   * 找同盘、同课的已复盘案例。
   * @param cur     本盘 { school, juShu, siZhu, yueJiang }
   * @param records 案例本全部记录
   * @param opts    { excludeId }  从案例本载入的盘，不把它自己列出来
   * @returns [{ rec, tongPan, tongKe, quanTong, sameDay, notes, qmNotes }]  又同盘又同课的在前，其次同盘、同课，再按新旧
   */
  function match(cur, records, opts) {
    const ex = (opts && opts.excludeId) || null, k = keyOf(cur), out = [];
    for (const rec of records || []) {
      if (!rec || rec.id === ex || !rec.review || !rec.review.lesson) continue;
      const r = relate(k, recKey(rec));
      if (r) out.push(Object.assign({ rec, notes: lrNotes(rec.review), qmNotes: qmNotes(rec.review) }, r));
    }
    const rank = (x) => (x.tongPan ? 2 : 0) + (x.tongKe ? 1 : 0);
    return out.sort((a, b) => rank(b) - rank(a) || String(b.rec.createdAt).localeCompare(String(a.rec.createdAt)));
  }

  return { match, relate, keyOf, recKey, lrNotes, qmNotes };
});
