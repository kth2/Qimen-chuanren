/**
 * 奇门穿壬 · 案例本（纯函数：记录怎样组、准确率怎样算）。存取交给 Qimen-pwa 的 CaseStore。
 *
 * 记分口径照《奇门穿壬 v1 · 冻结规格》「验证」一节：
 *   · 用户只填：实况描述＋应验程度（完全应验／部分应验／未应验／结果相反，同奇门 app）＋选填的实际日期、方位。
 *   · 是非题、盼怕、是否发生三项由 AI 标注员只看「问句＋实况」代标（看不到盘与任何断语），可手改（feedback.labels）。
 *     旧版记录的 type/want/happened 字段照旧认。AI 结论的方向由「应验程度」推出：应验＝断对，未应验或相反＝断反。
 *   · 是非题：如愿＝盼的发生了，或怕的没发生。主指标为平衡准确率（如愿题判对率与不如愿题判对率的平均，瞎猜恒为 50%）。
 *   · 各规则分开记，弃权不计；同题重录（问题加实况相同）只算一次。
 *   · 评估点只看两次：≥40 题且两类各 ≥10；≥100 题且两类各 ≥25。未到评估点只报数，不下结论。
 *   · 比较基准：AI 解读的结论（奇门为主），由用户回填时照 AI 原文勾选。
 *   · 规则 5 只在方位题、且第二方位与奇门方位不同时计命中。
 *   · 同一次 AI 判读另标「题目与时间有没有关系」（feedback.aiFill.timed，可手改 feedback.timedSet）：判为无关的（射覆、问现状），填了实际应期也不进应期账本
 *     （规则 4、7 与影子 v2 的 N3、S7），照 v2.3「与时间无关的题留空」。又从实况里代填明说的方位与失物、行人几项（feedback.aiFill），
 *     你手填的一律优先。
 *   · v2（规则 7–10）：规则 8 判「事是否发生」，对「实况发生／没发生」计分，不对如愿；规则 7 只计应期日支命中。
 *   · 规则账本按规则版本主号分开：v1 的账本不沿用到 v2（项目规则），故各规则只计与当前版本主号相同的记录；
 *     AI 基准与五行 v1 不受规则版本影响，照旧全计。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenCasebook = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT = 'qimen-chuanren-casebook';
  const VERSION = '1.0.0';
  const EVAL = [{ n: 40, each: 10, label: '第一次评估' }, { n: 100, each: 25, label: '第二次（最后一次）评估' }];

  /** 排盘与穿壬结果 → 一条案例（只存复算和计分需要的，不存整张盘） */
  function makeRecord(o) {
    const { id, now, ctx, question, ai, framing } = o;
    const pan = ctx.pan, res = ctx.res;
    return {
      id, createdAt: now, updatedAt: now, app: 'qimen-chuanren', rulesVersion: res.version,
      question: String(question || '').trim(),
      framing: framing || '',   // Qimen-pwa Framing：'adverse'＝检出怕发生之事；回填时据此预选「怕」
      input: { date: ctx.dateStr, school: ctx.school, ui: ctx.ui, domainSource: ctx.domainSource || '', nianMing: ctx.nianMing || '',
        xingBie: ctx.xingBie || '', xingNian: ctx.xingNian || '', domain: ctx.domain || '' },
      chart: { siZhu: pan.siZhu, juShu: pan.juShu && pan.juShu.fullName },
      liuren: { yueJiang: res.yueJiang.yueJiang, xunKong: res.liuren.xunKong, sanChuan: res.sanChuan.chuan, keTi: res.sanChuan.name },
      quYong: res.quYong,
      shadow2: ctx.shadow2 || null,
      shadow3: ctx.shadow3 || null,   // 影子追踪 v3：失物空亡伏吟、健康芮虎（只记账）   // 影子追踪 v2：起盘时算好的 N1、N3（只记账）
      votes: res.rules.map((r) => ({ rule: r.rule, applicable: !!r.applicable, vote: r.vote || 0, relation: r.relation || '',
        secondGongs: r.secondGongs, qimenGong: r.qimenGong, yingQi: r.yingQi || null, mo: r.mo,
        picks: r.picks, method: r.method || '', verdict: r.verdict || '', lr: r.lr, qm: r.qm, gui: r.gui || null })),
      wuxing: res.wuxing && res.wuxing.applicable ? { score: res.wuxing.score, verdict: res.wuxing.verdict } : null,
      ai: ai ? { answer: String(ai.answer || '').slice(0, 8000), model: ai.model || '' } : null,
      feedback: null,
    };
  }

  const VERDICT_LABEL = { happened: '完全应验', partial: '部分应验', not_happened: '未应验', opposite: '结果相反' };
  const VERDICT_SCORE = { happened: 1, partial: 0.5, not_happened: 0, opposite: 0 };

  /** 是非题／盼怕／是否发生：新版取 AI 标注员代标（可手改）的 labels，旧版记录取用户当时勾的 type/want/happened */
  function labels(rec) {
    const f = rec.feedback;
    if (!f) return null;
    if (f.labels) return f.labels;
    if (f.type) return { type: f.type, want: f.want, happened: f.happened, by: 'legacy' };
    return null;
  }

  /** 回填后：是否如愿。不是是非题或标「?」返回 null */
  function outcome(rec) {
    const l = labels(rec);
    if (!l || l.type !== 'yesno' || !l.want || l.want === '?' || !l.happened || l.happened === '?') return null;
    if (l.happened === 'partial') return null;
    const happened = l.happened === 'yes';
    return l.want === 'hope' ? happened : !happened;
  }

  /** AI 结论断的是如愿还是不如愿：旧版取用户勾的 aiVerdict；新版由应验程度推出（应验＝与实况同向，未应验或相反＝反向，部分不计） */
  function aiPred(rec) {
    const f = rec.feedback || {};
    if (f.aiVerdict === 'wish') return true;
    if (f.aiVerdict === 'unwish') return false;
    if (!rec.ai || !f.verdict) return null;
    const o = outcome(rec);
    if (o == null) return null;
    if (f.verdict === 'happened') return o;
    if (f.verdict === 'not_happened' || f.verdict === 'opposite') return !o;
    return null;
  }

  /** 方向 → 后天九宫（规则 5 的实际方位用宫数） */
  const DIR_GONG = { 北: 1, 西南: 2, 东: 3, 东南: 4, 西北: 6, 西: 7, 东北: 8, 南: 9 };
  /** 失物、行人另标的几项（影子 v2 的 S8-A）：物在不等于找回，人归不等于平安，分开问 */
  const S8_KEYS = { lost_item: ['wuZai', 'zhaoHui'], traveler: ['renGui', 'pingAn'] };
  const YNQ = ['yes', 'no', '?'];

  /** 标注员提示：只给问句与实况，不给盘与任何断语（同奇门 app 的盲标口径）。
   *  opts.domain：失物（lost_item）、行人（traveler）另标几项 */
  function labelPrompt(question, actual, opts) {
    const dom = (opts || {}).domain;
    const extra = dom === 'lost_item'
      ? ['6. 失物另标三项：wuZai 东西还在吗（没被拿走、没毁掉）；zhaoHui 最后找回了吗；两项都填 yes|no|?。weiZhi 东西最后在哪里（十字内，实况没说填空串）。',
        ',"wuZai":"yes|no|?","zhaoHui":"yes|no|?","weiZhi":""']
      : dom === 'traveler'
        ? ['6. 行人另标两项：renGui 人回来了吗；pingAn 最后平安吗；都填 yes|no|?。', ',"renGui":"yes|no|?","pingAn":"yes|no|?"']
        : null;
    return {
      system: '你是占例标注员。只根据问句与实况文字做标注，看不到盘，也看不到任何断语，不得猜测吉凶。只输出 JSON。',
      user: [
        '【问句】' + String(question || '').trim(),
        '【实况】' + String(actual || '').trim(),
        '',
        '逐项标注：',
        '1. isYesNo：主问是不是「某件事会不会发生／能不能成」的是非题。问何时、在哪里、多少、是什么、选哪个的为 false；一问兼有几问，只看主问。',
        '2. want：求测人盼这件事发生填 hope，怕它发生填 fear，看不出填 ?。注意问句是否问「会不会被……」「会不会出事」这类怕发生之事。',
        '3. happened：照实况，这件事发生了填 yes，没发生填 no，只发生一部分填 partial，实况没说清填 ?。不要推测。',
        '4. timed：所问之事起盘时还没见分晓、要等以后哪一天才见结果的填 true（会不会成、何时来、能否找回、病何时好）。' +
          '答案在起盘时已经定了的填 false：射覆、猜物，问现状或已发生之事（今天做了什么、是什么病、谁做的、东西现在在哪），问选哪个。看不出填 ?。',
        '5. dir：实况明说了方向（东西所在、人所去、事发之处在哪个方向）才填，只能填北、东北、东、东南、南、西南、西、西北之一；' +
          '没说方向（只说「在沙发缝」「在公司」）填 ?，不要从地名或常识推方向。',
        ...(extra ? [extra[0], '实况没说清的一律填 ?，不要推测。'] : []),
        '只输出 JSON：{"isYesNo":true,"event":"所问之事（十字内）","want":"hope|fear|?","happened":"yes|no|partial|?","timed":"true|false|?","dir":"北…西北|?"' + (extra ? extra[1] : '') + '}',
      ].join('\n'),
    };
  }
  /** 解析标注。前三项不合法整条作废；timed、dir 与失物行人几项不合法只丢那一项（记成看不出），不连累前三项。
   *  返回 labels（是非题三项）与 fill（AI 代填：题目与时间有无关系、方位、物在／找回／人归／平安、在哪里） */
  function parseLabel(text, opts) {
    const raw = String(text || ''), s = raw.indexOf('{'), e = raw.lastIndexOf('}');
    if (s < 0 || e <= s) return { ok: false, error: '未找到 JSON' };
    let o; try { o = JSON.parse(raw.slice(s, e + 1)); } catch (err) { return { ok: false, error: 'JSON 解析失败' }; }
    if (typeof o.isYesNo !== 'boolean') return { ok: false, error: 'isYesNo 不合法' };
    if (!['hope', 'fear', '?'].includes(o.want)) return { ok: false, error: 'want 不合法：' + o.want };
    if (!['yes', 'no', 'partial', '?'].includes(o.happened)) return { ok: false, error: 'happened 不合法：' + o.happened };
    const fill = { timed: o.timed === true || o.timed === 'true' ? true : o.timed === false || o.timed === 'false' ? false : null };
    const dir = typeof o.dir === 'string' ? o.dir.trim() : '';
    if (DIR_GONG[dir]) { fill.dir = dir; fill.gong = DIR_GONG[dir]; }
    for (const k of S8_KEYS[(opts || {}).domain] || []) if (YNQ.includes(o[k])) fill[k] = o[k];
    if ((opts || {}).domain === 'lost_item' && typeof o.weiZhi === 'string' && o.weiZhi.trim()) fill.weiZhi = o.weiZhi.trim().slice(0, 20);
    return { ok: true, labels: { type: o.isYesNo ? 'yesno' : 'other', want: o.want, happened: o.happened,
      event: typeof o.event === 'string' ? o.event.slice(0, 20) : '' }, fill };
  }

  /* ---------- 回填栏：你手填的优先，空着的才用 AI 代填（feedback.aiFill；AI 只看问句与实况） ---------- */
  /** 题目与时间有没有关系：true 问以后才见分晓之事，false 起盘时答案已定（射覆、问现状），null 看不出或还没判。
   *  手改（feedback.timedSet：yes／no）优先 */
  function timedOf(rec) {
    const f = (rec && rec.feedback) || {};
    if (f.timedSet === 'yes') return true;
    if (f.timedSet === 'no') return false;
    return f.aiFill && typeof f.aiFill.timed === 'boolean' ? f.aiFill.timed : null;
  }
  /** 应期账本收不收这题：填了实际应期，且没被判为与时间无关（看不出、还没判的照旧收） */
  function yingQiOk(rec) {
    const f = (rec && rec.feedback) || {};
    return !!(f.actualDayZhi || f.actualDate) && timedOf(rec) !== false;
  }
  /** 实际方位（宫数字串）：手填优先，否则 AI 从实况里读到的明说方向 */
  function gongOf(rec) {
    const f = (rec && rec.feedback) || {};
    if (f.actualGong) return String(f.actualGong);
    return f.aiFill && f.aiFill.gong ? String(f.aiFill.gong) : '';
  }
  /** 失物、行人另标几项：逐项手填优先（手填「不知道」也算填了），空着的用 AI 代填 */
  function s8Of(rec) {
    const f = (rec && rec.feedback) || {}, a = f.aiFill || {}, m = f.s8 || {}, out = {};
    for (const k of ['wuZai', 'zhaoHui', 'renGui', 'pingAn', 'weiZhi']) {
      if (m[k]) out[k] = m[k]; else if (a[k]) out[k] = a[k];
    }
    return out;
  }
  /** 还缺 AI 判读的哪一部分：'all' 三项都没判；'extra' 三项有了，题型与回填栏没判过（旧案例）；'' 都齐 */
  function needsLabel(rec) {
    const f = (rec && rec.feedback) || {};
    if (!f.archived || !String(f.note || '').trim()) return '';
    if (!labels(rec)) return 'all';
    if (!f.aiFill) return 'extra';
    return '';
  }

  function dedupe(recs) {
    const seen = new Set(), out = [];
    for (const r of recs) {
      const k = (r.question || '').replace(/\s+/g, '') + '|' + ((r.feedback && r.feedback.note) || '').replace(/\s+/g, '');
      if (seen.has(k)) continue;
      seen.add(k); out.push(r);
    }
    return out;
  }

  function score(rows) {   // rows: [{pred:bool, truth:bool}]
    const pos = rows.filter((r) => r.truth), neg = rows.filter((r) => !r.truth);
    const tp = pos.filter((r) => r.pred).length, tn = neg.filter((r) => !r.pred).length;
    const rp = pos.length ? tp / pos.length : null, rn = neg.length ? tn / neg.length : null;
    return { n: rows.length, pos: pos.length, neg: neg.length,
      acc: rows.length ? (tp + tn) / rows.length : null,
      balanced: rp != null && rn != null ? (rp + rn) / 2 : null };
  }

  function stage(n, pos, neg) {
    let reached = null;
    for (const e of EVAL) if (n >= e.n && pos >= e.each && neg >= e.each) reached = e;
    const next = EVAL.find((e) => !(n >= e.n && pos >= e.each && neg >= e.each)) || null;
    return { reached, next };
  }

  const major = (v) => String(v || '').split('.')[0];
  /** 实况是否发生（规则 8 用）；部分、不清楚返回 null */
  function happened(rec) {
    const l = labels(rec);
    if (!l || l.type !== 'yesno') return null;
    return l.happened === 'yes' ? true : l.happened === 'no' ? false : null;
  }

  /** 统计。返回各路判断的计分与评估点进度；判定（通过/停止/继续）只在到达评估点时给出。
   *  opts.rulesVersion：当前规则版本；给了就只拿同主号的记录给各规则计分 */
  function stats(records, opts) {
    opts = opts || {};
    const done = dedupe(records.filter((r) => r.feedback && r.feedback.archived));
    const yn = done.filter((r) => outcome(r) !== null);
    const sameVer = (r) => !opts.rulesVersion || major(r.rulesVersion) === major(opts.rulesVersion);
    const truthPos = yn.filter((r) => outcome(r)).length, truthNeg = yn.length - truthPos;
    const st = stage(yn.length, truthPos, truthNeg);

    const ai = score(yn.filter((r) => aiPred(r) !== null).map((r) => ({ pred: aiPred(r), truth: outcome(r) })));
    // 应验分（同奇门 app：完全应验 1、部分 0.5、未应验与相反 0），不必标注就能算
    const vs = done.filter((r) => r.ai && VERDICT_SCORE[r.feedback.verdict] != null);
    const aiHit = { n: vs.length, avg: vs.length ? vs.reduce((t, r) => t + VERDICT_SCORE[r.feedback.verdict], 0) / vs.length : null,
      counts: Object.fromEntries(Object.keys(VERDICT_LABEL).map((k) => [k, vs.filter((r) => r.feedback.verdict === k).length])) };
    const unlabeled = done.filter((r) => !labels(r)).length;
    const wx = score(yn.filter((r) => r.wuxing && r.wuxing.score !== 0).map((r) => ({ pred: r.wuxing.score > 0, truth: outcome(r) })));

    const rules = {};
    for (const k of [1, 2, 3, 4, 6, 8, 9, 10]) {
      const truthOf = k === 8 ? happened : outcome;
      const pool = (k === 8 ? done.filter((r) => happened(r) !== null) : yn).filter(sameVer);
      const rows = pool.map((r) => ({ v: (r.votes || []).find((x) => x.rule === k), truth: truthOf(r) }))
        .filter((x) => x.v && x.v.applicable && x.v.vote !== 0).map((x) => ({ pred: x.v.vote > 0, truth: x.truth }));
      const s = score(rows);
      // 同题对比（只作参照，不进判定）：规则出了票、又有 AI 结论的同一批题，各对几题
      //   规则按它自己的口径（规则 8 对「发生」，其余对如愿）；AI 一律按应验程度（即对如愿）算对错
      const both = pool.filter((r) => aiPred(r) !== null && truthOf(r) !== null && outcome(r) !== null)
        .map((r) => ({ v: (r.votes || []).find((x) => x.rule === k), aiOk: aiPred(r) === outcome(r), t: truthOf(r) }))
        .filter((x) => x.v && x.v.applicable && x.v.vote !== 0);
      s.vsAi = { n: both.length, rule: both.filter((x) => (x.v.vote > 0) === x.t).length, ai: both.filter((x) => x.aiOk).length };
      let verdict = null;
      if (st.reached && s.balanced != null && ai.balanced != null) {
        if (s.balanced >= ai.balanced + 0.05 && s.balanced >= 0.55) verdict = '通过';
        else if (s.balanced < ai.balanced) verdict = '停止';
        else verdict = st.reached === EVAL[1] ? '停止' : '继续';
      }
      rules[k] = Object.assign(s, { verdict });
    }

    // 规则 5：方位题，第二方位与奇门方位不同者
    const dir = done.filter((r) => gongOf(r)).filter(sameVer);
    let d5 = { n: 0, second: 0, qimen: 0, byAi: 0 };
    for (const r of dir) {
      const v = (r.votes || []).find((x) => x.rule === 5);
      if (!v || !v.applicable || !v.secondGongs || (v.secondGongs.length === 1 && v.secondGongs[0] === v.qimenGong)) continue;
      const g = Number(gongOf(r));
      d5.n++; if (!r.feedback.actualGong) d5.byAi++; if (v.secondGongs.includes(g)) d5.second++; if (v.qimenGong === g) d5.qimen++;
    }
    // 规则 4 应期候选：实际应期之日支与末传相同
    let d4 = { n: 0, hit: 0 };
    for (const r of done.filter(sameVer)) {
      const v = (r.votes || []).find((x) => x.rule === 4);
      if (!v || !v.yingQi || !r.feedback.actualDayZhi || !yingQiOk(r)) continue;
      d4.n++; if (r.feedback.actualDayZhi === v.mo) d4.hit++;
    }
    // 规则 7 应期：实际应期日支落在所取日支里算命中；瞎猜期望＝各题所取支数／12 之和
    let d7 = { n: 0, hit: 0, expect: 0, untimed: 0, gui: { n: 0, hit: 0, expect: 0 } };
    for (const r of done.filter(sameVer)) {
      const v = (r.votes || []).find((x) => x.rule === 7);
      // v2.1 起规则 7 改为「奇门为主、六壬决胜」；旧法（四法等权）的记录不混进来
      if (!v || v.method !== 'qimen-first' || !v.picks || !v.picks.length || !r.feedback.actualDayZhi) continue;
      if (!yingQiOk(r)) { d7.untimed++; continue; }   // 判为与时间无关（射覆、问现状），应期不计
      d7.n++; d7.expect += v.picks.length / 12; if (v.picks.includes(r.feedback.actualDayZhi)) d7.hit++;
      // v2.3 贵人冲空单独记一栏：只看贵人之支一支，瞎猜期望每题 1/12
      if (v.gui && v.gui.zhi) { d7.gui.n++; d7.gui.expect += 1 / 12; if (v.gui.zhi === r.feedback.actualDayZhi) d7.gui.hit++; }
    }
    d7.expect = +d7.expect.toFixed(2); d7.gui.expect = +d7.gui.expect.toFixed(2);
    const pending = done.filter((r) => needsLabel(r)).length;
    return { total: records.length, archived: done.length, yesno: yn.length, pos: truthPos, neg: truthNeg,
      stage: st, ai, aiHit, unlabeled, pending, wuxing: wx, rules, rule5: d5, rule4YingQi: d4, rule7: d7 };
  }

  return { FORMAT, VERSION, EVAL, VERDICT_LABEL, VERDICT_SCORE, makeRecord, labels, outcome, aiPred, happened,
    labelPrompt, parseLabel, DIR_GONG, S8_KEYS, timedOf, yingQiOk, gongOf, s8Of, needsLabel, dedupe, score, stats };
});
