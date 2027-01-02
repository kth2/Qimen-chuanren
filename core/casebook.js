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
 *     你手填的一律优先。代填 v2 起另读实况里写明的应期日期（对得上日历与原文才收，resolveDate），手填应期空着时用它。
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
  /** 规则 7 的评估口径（kt 2026-12-10 定，见 docs/SPEC-v2.md「规则 7 评估」）：
   *  检验集＝v2.3 定案之后录入的案例；同影子 S7：≥40 题第一次、≥100 题第二次；
   *  命中 ≥ 瞎猜 1.5 倍且 p < 0.05 通过；命中不多于瞎猜期望停止；其余第一次继续、第二次停止 */
  const R7_EVAL = { cutoff: '2026-11-05T00:00:00.000Z', points: [{ n: 40, label: '第一次评估' }, { n: 100, label: '第二次（最后一次）评估' }], ratio: 1.5, p: 0.05 };
  /** 命中数至少为 k 的机会（各题瞎猜概率不同，逐题递推；同 shadow2.pAtLeast） */
  function pAtLeast(ps, k) {
    let dp = [1];
    for (const q of ps) {
      const nx = new Array(dp.length + 1).fill(0);
      dp.forEach((v, i) => { nx[i] += v * (1 - q); nx[i + 1] += v * q; });
      dp = nx;
    }
    return dp.slice(k).reduce((t, v) => t + v, 0);
  }
  /** 规则 7 检验集的成绩与判定。rows：[{ p: 该题瞎猜概率, hit: bool }] */
  function judgeR7(rows) {
    const n = rows.length, hit = rows.filter((r) => r.hit).length, ps = rows.map((r) => r.p);
    const expect = ps.reduce((t, v) => t + v, 0);
    const ratio = expect ? hit / expect : null, p = n ? pAtLeast(ps, hit) : null;
    let reached = null;
    for (const e of R7_EVAL.points) if (n >= e.n) reached = e;
    let verdict = null;
    if (reached) {
      if (ratio >= R7_EVAL.ratio && p < R7_EVAL.p) verdict = '通过';
      else if (hit <= expect) verdict = '停止';
      else verdict = reached === R7_EVAL.points[1] ? '停止' : '继续';
    }
    return { n, hit, expect: +expect.toFixed(2), ratio: ratio == null ? null : +ratio.toFixed(2), p: p == null ? null : +p.toFixed(4),
      reached, verdict, next: R7_EVAL.points.find((e) => n < e.n) || null };
  }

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
      shadow4: ctx.shadow4 || null,   // 影子追踪 v4：时干宫八神（只记账）
      shadow3: ctx.shadow3 || null,   // 影子追踪 v3：失物空亡伏吟、健康芮虎（只记账）   // 影子追踪 v2：起盘时算好的 N1、N3（只记账）
      votes: res.rules.map((r) => ({ rule: r.rule, applicable: !!r.applicable, vote: r.vote || 0, relation: r.relation || '',
        secondGongs: r.secondGongs, qimenGong: r.qimenGong, yingQi: r.yingQi || null, mo: r.mo,
        picks: r.picks, method: r.method || '', verdict: r.verdict || '', lr: r.lr, qm: r.qm, gui: r.gui || null })),
      wuxing: res.wuxing && res.wuxing.applicable ? { score: res.wuxing.score, verdict: res.wuxing.verdict } : null,
      // pv：提示词版本。2＝2026-12-23 起「直接回答在前、逐问作答」的成文格式；没有 pv 的是之前的
      ai: ai ? Object.assign({ answer: String(ai.answer || '').slice(0, 12000), model: ai.model || '' }, ai.pv ? { pv: ai.pv } : {}) : null,
      // 六壬断：同一盘另调一次 AI、只给六壬材料的解读（kt 2026-12-20）
      aiLr: ai && ai.lr && ai.lr.answer ? { answer: String(ai.lr.answer).slice(0, 4000), model: ai.lr.model || '' } : null,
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

  /* ---------- 两份断语的结论行（kt 2026-12-20）：奇门断、六壬断各在末行写
   *  【X断】所问之事：会发生／不会发生／不定；在何处：…；应期：…
   *  「所问之事」是问句里问会不会、能不能的那件事本身；对照盲标的盼怕，换成如愿与否，两边同一把尺记对错 ---------- */
  const DUAN_TAG = { qm: '奇门断', lr: '六壬断' };
  /** 取文中最后一条结论行：{ event: 'yes'|'no'|'?', where, when }；没有返回 null */
  function parseDuan(text, tag) {
    const re = new RegExp('【' + tag + '】\\s*所问之事[:：]\\s*(会发生|不会发生|不定)([^\\n]*)', 'g');
    let m, last = null;
    while ((m = re.exec(String(text || '')))) last = m;
    if (!last) return null;
    const rest = last[2] || '';
    const pick = (k) => { const x = rest.match(new RegExp(k + '[:：]\\s*([^；;\\n]*)')); const v = x ? x[1].trim().replace(/[。.]$/, '') : ''; return v && v !== '—' && v !== '-' ? v : ''; };
    const out = { event: last[1] === '会发生' ? 'yes' : last[1] === '不会发生' ? 'no' : '?', where: pick('在何处'), when: pick('应期') };
    // 各问：一＝②能找到｜二＝…（2026-12-23 起才有）
    const each = pick('各问');
    if (each) {
      const list = each.split(/[｜|]/).map((x) => x.match(/^\s*([一二三四五六七八九十\d]+)\s*[＝=：:]\s*(.+?)\s*$/)).filter(Boolean).map((x) => ({ no: x[1], ans: x[2] }));
      if (list.length) out.each = list;
    }
    return out;
  }
  /** 模型漏写末行时，照它自己写的「直接回答」补一条结论行。parts：问句分解。只抄答案，不另断；
   *  会不会发生只看第一道是非问，读不出就「不定」。补不出返回 '' */
  function deriveDuan(text, tag, parts) {
    if (!text || parseDuan(text, tag) || !(parts || []).length) return '';
    const t = String(text).replace(/\*/g, ''), i = t.search(/直接回答/);
    if (i < 0) return '';
    const body = t.slice(i + 4).split(/\n\s*(?:#+\s*)?为什么这样断/)[0];
    const each = [];
    for (const p of parts) {
      const m = body.match(new RegExp('(?:^|\\n)[\\s\\-]*' + p.no + '\\s*[、.．：:]\\s*([^\\n]+)'));
      if (m) each.push({ p, ans: m[1].split(/[（(]\s*把握|——|。/)[0].replace(/[；;｜|]/g, '，').trim().slice(0, 40) });
    }
    if (!each.length) return '';
    const of = (k) => (each.find((x) => x.p.kind === k) || {}).ans || '—';
    const y = (each.find((x) => x.p.kind === 'yes') || {}).ans || '';
    const ev = !y || /不定|不好说|答不了|难说/.test(y) ? '不定' : /不|没|未|无法|难以|否/.test(y) ? '不会发生' : /能|会|可以|成|有|是/.test(y) ? '会发生' : '不定';
    return `【${tag}】所问之事：${ev}；在何处：${of('where')}；应期：${of('when')}；各问：${each.map((x) => x.p.no + '＝' + x.ans).join('｜')}`;
  }
  /** 某份断语断的是如愿还是不如愿（是非题、盼怕已标才算；「不定」不计） */
  function duanPred(rec, side) {
    const a = side === 'lr' ? rec.aiLr : rec.ai;
    const p = a && a.answer ? parseDuan(a.answer, DUAN_TAG[side]) : null;
    if (!p || p.event === '?') return null;
    const l = labels(rec);
    if (!l || l.type !== 'yesno' || !l.want || l.want === '?') return null;
    const ev = p.event === 'yes';
    return l.want === 'hope' ? ev : !ev;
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
  /** AI 代填的版本：2 起另读实况里写明的应期日期；3 改「与时间有无关系」的定义（v2 把失物、选择题多判成无关）。
   *  旧版代填的案例「补判」时会再判一次 */
  const FILL_V = 3;

  /** 标注员提示：只给问句与实况，不给盘与任何断语（同奇门 app 的盲标口径）。
   *  opts.domain：失物（lost_item）、行人（traveler）另标几项；opts.askDate：起盘日期（只用来推实况里「当天」「次日」与年份） */
  function labelPrompt(question, actual, opts) {
    const dom = (opts || {}).domain, ask = String((opts || {}).askDate || '').slice(0, 16);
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
        ...(ask ? ['【起盘】' + ask] : []),
        '',
        '逐项标注：',
        '1. isYesNo：主问是不是「某件事会不会发生／能不能成」的是非题。问何时、在哪里、多少、是什么、选哪个的为 false；一问兼有几问，只看主问。' +
          '「赚还是亏」「吉还是凶」「良性还是恶性」「丢没丢」这类两头问也算是非题：所问之事取「赚钱」「转好」「是恶性」「真丢了」，want、happened 都对着它填（如股价涨过买入价＝赚钱发生了；找到了＝真丢了没发生）。',
        '2. want：求测人盼这件事发生填 hope，怕它发生填 fear，看不出填 ?。注意问句是否问「会不会被……」「会不会出事」这类怕发生之事。',
        '3. happened：照实况，这件事发生了填 yes，没发生填 no，只发生一部分填 partial，实况没说清填 ?。不要推测。',
        '4. timed：问句里只要有一问，答案要等起盘之后才见分晓（会不会、能不能、何时、找不找得到、成不成、结果如何、病会怎样），就填 true。' +
          '失物问能否找到、何时找到都是 true，哪怕同时问在哪里；附了选项的也照所问之事判。' +
          '各问的答案在起盘时都已定了才填 false：射覆、猜物，问已发生之事（今天做了什么、哪天收到的、是什么病、谁做的），问现状、身份、性格、命理，问择日（哪天去办最好）。看不出填 ?。',
        '5. dir：实况明说了方向（东西所在、人所去、事发之处在哪个方向）才填，只能填北、东北、东、东南、南、西南、西、西北之一；' +
          '没说方向（只说「在沙发缝」「在公司」）填 ?，不要从地名或常识推方向。',
        ...(extra ? [extra[0], '实况没说清的一律填 ?，不要推测。'] : []),
        '7. 应期：所问之事实际发生（见分晓）的那一天，实况写明了才填。yqDate 填公历 YYYY-MM-DD（年份照起盘推；实况说「当天」「次日」「第二天」照起盘日推）；' +
          '实况写了干支日的，另把干支照抄进 yqGz（如 庚辰），写了干支月或月支的照抄进 yqGzMonth（如 戊戌、戌）。' +
          '实况只说「亥月」「酉日」而定不到哪一天、事情没发生、问择日、问已发生之事（何日收到的）的，三项都填空串。不要推算，不要猜。',
        '只输出 JSON：{"isYesNo":true,"event":"所问之事（十字内）","want":"hope|fear|?","happened":"yes|no|partial|?","timed":"true|false|?","dir":"北…西北|?"' + (extra ? extra[1] : '') +
          ',"yqDate":"","yqGz":"","yqGzMonth":""}',
      ].join('\n'),
    };
  }
  const looseJson = (t) => (typeof module === 'object' && module.exports ? require('./loosejson.js') : self.ChuanRenLooseJson).parse(t);
  /** 解析标注。前三项不合法整条作废；timed、dir 与失物行人几项不合法只丢那一项（记成看不出），不连累前三项。
   *  返回 labels（是非题三项）与 fill（AI 代填：题目与时间有无关系、方位、物在／找回／人归／平安、在哪里） */
  function parseLabel(text, opts) {
    const j = looseJson(text);
    if (!j.ok) return { ok: false, error: j.error };
    const o = j.value;
    if (typeof o.isYesNo !== 'boolean') return { ok: false, error: 'isYesNo 不合法' };
    if (!['hope', 'fear', '?'].includes(o.want)) return { ok: false, error: 'want 不合法：' + o.want };
    if (!['yes', 'no', 'partial', '?'].includes(o.happened)) return { ok: false, error: 'happened 不合法：' + o.happened };
    const fill = { timed: o.timed === true || o.timed === 'true' ? true : o.timed === false || o.timed === 'false' ? false : null };
    const dir = typeof o.dir === 'string' ? o.dir.trim() : '';
    if (DIR_GONG[dir]) { fill.dir = dir; fill.gong = DIR_GONG[dir]; }
    for (const k of S8_KEYS[(opts || {}).domain] || []) if (YNQ.includes(o[k])) fill[k] = o[k];
    if ((opts || {}).domain === 'lost_item' && typeof o.weiZhi === 'string' && o.weiZhi.trim()) fill.weiZhi = o.weiZhi.trim().slice(0, 20);
    // 应期只收原样，日期要等 resolveDate 对过日历与实况原文才算数
    const yq = {};
    if (typeof o.yqDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.yqDate.trim())) yq.date = o.yqDate.trim();
    if (typeof o.yqGz === 'string' && /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(o.yqGz.trim())) yq.gz = o.yqGz.trim();
    if (typeof o.yqGzMonth === 'string' && /^([甲乙丙丁戊己庚辛壬癸]?[子丑寅卯辰巳午未申酉戌亥])$/.test(o.yqGzMonth.trim())) yq.gzMonth = o.yqGzMonth.trim();
    if (Object.keys(yq).length) fill.yqRaw = yq;
    return { ok: true, labels: { type: o.isYesNo ? 'yesno' : 'other', want: o.want, happened: o.happened,
      event: typeof o.event === 'string' ? o.event.slice(0, 20) : '' }, fill };
  }

  /* ---------- 应期日期：AI 从实况里读出的，要对得上日历与原文才收 ---------- */
  const DAY_MS = 864e5;
  const utc = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
  // 只认相对于所述之事的说法；「今天」「明天」在回填里多指写回填那天，不认
  const REL = [[0, /当天|当日|当时|当晚|当场|即日/], [1, /次日|第二天|翌日|隔天/], [2, /第三天/]];
  const GZ_DAY = /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥](?=日)/g;
  /** 实况原文里有没有这一天的写法：月日（11月2号、11-24、8.28）、只写日（13号，限起盘当月或下月）、或与相隔天数相符的「当天」「次日」 */
  function dateInText(note, iso, askIso) {
    const t = String(note || ''), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
    if (new RegExp('(^|\\D)0?' + m + '\\s*[月\\-./／]\\s*0?' + d + '(?!\\d)').test(t)) return true;
    const a = utc(askIso), b = utc(iso);
    if (a != null) {
      const am = +askIso.slice(5, 7), nextM = am % 12 + 1;
      if ((m === am || m === nextM) && new RegExp('(^|[^\\d月.\\-/])0?' + d + '\\s*[号日]').test(t)) return true;
      const lag = Math.round((b - a) / DAY_MS);
      for (const [k, re] of REL) if (lag === k && re.test(t)) return true;
    }
    return false;
  }
  /**
   * 把 AI 读到的应期定成一天。pillarsOf(iso) → { day: 日柱, month: 月柱 }（由调用方用排盘引擎给，本模块不带历法）。
   * 收的条件（任一）：① 公历日期在实况原文里写得出来；② 实况写了干支日，且该日的日柱正是它。
   * 只有干支没有公历的：干支月＋干支日，在起盘后 400 天内找第一天；只有干支日不收（六十天一轮，定不到哪一天）。
   * 早于起盘日的不收（问已发生之事）。实况里写了干支日的，公历日期的日柱须是其中之一。
   * 「当天」「次日」照起盘日推；「今天」「明天」不认（回填里多指写回填那天）。返回 { date, dayZhi, how } 或 { reject }。
   */
  function resolveDate(raw, note, askDate, pillarsOf) {
    if (!raw || typeof pillarsOf !== 'function') return null;
    const askIso = String(askDate || '').slice(0, 10), a = utc(askIso), t = String(note || '');
    const gzIn = raw.gz && t.includes(raw.gz), monIn = raw.gzMonth && t.includes(raw.gzMonth);
    const okRange = (iso) => a == null || (utc(iso) >= a && utc(iso) - a <= 6 * 366 * DAY_MS);
    const noteDays = t.match(GZ_DAY) || [];
    if (raw.date) {
      if (!okRange(raw.date)) return { reject: '早于起盘或相隔太远' };
      let p; try { p = pillarsOf(raw.date) || {}; } catch (e) { p = {}; }
      if (raw.gz && p.day && p.day !== raw.gz) return { reject: '公历与干支对不上（' + raw.date + ' 是' + p.day + '日）' };
      // 实况里写了干支日的，这一天的日柱得是其中之一（防年份推错：写了「己巳日」却推到别的年）
      if (noteDays.length && p.day && !noteDays.includes(p.day)) return { reject: '实况所写干支日（' + noteDays.join('、') + '）没有一个是 ' + raw.date + '（' + p.day + '日）' };
      if (dateInText(t, raw.date, askIso)) return { date: raw.date, dayZhi: (p.day || '').charAt(1), how: '公历' };
      if (gzIn && p.day === raw.gz) return { date: raw.date, dayZhi: p.day.charAt(1), how: '干支' };
      return { reject: '实况原文里找不到这个日期' };
    }
    if (raw.gz && raw.gzMonth && gzIn && monIn && a != null) {
      for (let x = a; x - a <= 400 * DAY_MS; x += DAY_MS) {
        const iso = isoOf(x);
        let p; try { p = pillarsOf(iso) || {}; } catch (e) { p = {}; }
        if (p.day === raw.gz && (p.month === raw.gzMonth || (raw.gzMonth.length === 1 && String(p.month || '').charAt(1) === raw.gzMonth))) return { date: iso, dayZhi: raw.gz.charAt(1), how: '干支' };
      }
      return { reject: '起盘后 400 天内找不到' + raw.gzMonth + '月' + raw.gz + '日' };
    }
    return null;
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
  /** 实际应期：手填优先，否则 AI 从实况读出、对过日历的日期 */
  function dateOf(rec) {
    const f = (rec && rec.feedback) || {};
    return f.actualDate || (f.aiFill && f.aiFill.date) || '';
  }
  /** 实际应期的日支：手填了日期（或旧记录只有日支）用手填的，否则用 AI 代填的 */
  function dayZhi(rec) {
    const f = (rec && rec.feedback) || {};
    if (f.actualDate || f.actualDayZhi) return f.actualDayZhi || '';
    return (f.aiFill && f.aiFill.dayZhi) || '';
  }
  /** 手填的应期与实况里写的不同：返回实况所写那天（提醒用，不改计分） */
  function dateConflict(rec) {
    const f = (rec && rec.feedback) || {};
    return f.actualDate && f.aiFill && f.aiFill.date && f.aiFill.date !== f.actualDate ? f.aiFill.date : '';
  }
  /** 应期账本收不收这题：有实际应期，且没被判为与时间无关（看不出、还没判的照旧收） */
  function yingQiOk(rec) {
    return !!(dayZhi(rec) || dateOf(rec)) && timedOf(rec) !== false;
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
    if (!f.aiFill || (f.aiFill.v || 1) < FILL_V) return 'extra';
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
      if (!v || !v.yingQi || !yingQiOk(r)) continue;
      d4.n++; if (dayZhi(r) === v.mo) d4.hit++;
    }
    // 规则 7 应期：实际应期日支落在所取日支里算命中；瞎猜期望＝各题所取支数／12 之和
    let d7 = { n: 0, hit: 0, expect: 0, untimed: 0, byAi: 0, gui: { n: 0, hit: 0, expect: 0 } };
    const r7rows = [];
    for (const r of done.filter(sameVer)) {
      const v = (r.votes || []).find((x) => x.rule === 7);
      // v2.1 起规则 7 改为「奇门为主、六壬决胜」；旧法（四法等权）的记录不混进来
      const z = dayZhi(r);
      if (!v || v.method !== 'qimen-first' || !v.picks || !v.picks.length || !z) continue;
      if (!yingQiOk(r)) { d7.untimed++; continue; }   // 判为与时间无关（射覆、问现状），应期不计
      d7.n++; d7.expect += v.picks.length / 12; if (v.picks.includes(z)) d7.hit++;
      if (String(r.createdAt || '') >= R7_EVAL.cutoff) r7rows.push({ p: v.picks.length / 12, hit: v.picks.includes(z) });
      if (!r.feedback.actualDate && !r.feedback.actualDayZhi) d7.byAi++;
      // v2.3 贵人冲空单独记一栏：只看贵人之支一支，瞎猜期望每题 1/12
      if (v.gui && v.gui.zhi) { d7.gui.n++; d7.gui.expect += 1 / 12; if (v.gui.zhi === z) d7.gui.hit++; }
    }
    d7.expect = +d7.expect.toFixed(2); d7.gui.expect = +d7.gui.expect.toFixed(2);
    d7.test = judgeR7(r7rows);
    const pending = done.filter((r) => needsLabel(r)).length;
    // 两份断语（只报数，不判；各自按结论行记对错，同题对比只算两边都有结论的）
    const duanRows = (side) => yn.map((r) => ({ pred: duanPred(r, side), truth: outcome(r) })).filter((x) => x.pred !== null && x.truth !== null);
    const both = yn.map((r) => ({ q: duanPred(r, 'qm'), l: duanPred(r, 'lr'), t: outcome(r) })).filter((x) => x.q !== null && x.l !== null && x.t !== null);
    const duan = { qm: score(duanRows('qm')), lr: score(duanRows('lr')),
      undecided: yn.filter((r) => { const p = r.aiLr && parseDuan(r.aiLr.answer, '六壬断'); return p && p.event === '?'; }).length,
      withLr: yn.filter((r) => r.aiLr).length,
      both: { n: both.length, qm: both.filter((x) => x.q === x.t).length, lr: both.filter((x) => x.l === x.t).length,
        agree: both.filter((x) => x.q === x.l).length, agreeRight: both.filter((x) => x.q === x.l && x.q === x.t).length } };
    const conflicts = done.filter((r) => dateConflict(r)).length;
    return { total: records.length, archived: done.length, yesno: yn.length, pos: truthPos, neg: truthNeg,
      stage: st, ai, aiHit, unlabeled, pending, conflicts, duan, wuxing: wx, rules, rule5: d5, rule4YingQi: d4, rule7: d7 };
  }

  return { FORMAT, VERSION, EVAL, VERDICT_LABEL, VERDICT_SCORE, makeRecord, labels, outcome, aiPred, happened,
    R7_EVAL, judgeR7, DUAN_TAG, parseDuan, deriveDuan, duanPred, labelPrompt, parseLabel, DIR_GONG, S8_KEYS, FILL_V, dateInText, resolveDate, timedOf, dateOf, dayZhi, dateConflict, yingQiOk, gongOf, s8Of, needsLabel,
    dedupe, score, stats };
});
