/**
 * 奇门穿壬 · 复盘心得提示（只显示、不投票、不进规则账本）。纯函数，无副作用。appliesTo: chuanren-exp
 *
 * 起新盘时，从已做过 AI 复盘的旧案例里，找六壬盘象相近的几例，把当时的复盘心得列出来，供对照学习。
 * 六壬层与占类：旧案例存了日柱、月将、占时，三传可原样重算。
 * 奇门层（2026-12-01 起）：旧案例不存整张奇门盘，由调用方照存档的起盘时间重排（转盘确定，可复现），
 *   这里只比盘象：同盘（同局同时辰）、同局、值符值使、用神宫的门星神与干加干、用神宫四害、伏吟反吟。
 *
 * 纪律（照方法登记总表「单例对错只记录，不改状态」）：
 *   · 这里列的是单个案例的事后总结，不是规则，也没有检验过；界面上要这样标明。
 *   · 相近只按下面列出的几项盘象逐项比，命中哪几项就原样列出，不另加权重以外的判断。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sanchuan.js'), require('./tiandipan.js'), require('./xiangyi.js'));
  else root.LiurenXinDe = factory(root.LiurenSanChuan, root.LiurenTianDiPan, root.LiurenXiangYi);
})(typeof self !== 'undefined' ? self : this, function (SC, TDP, XY) {
  'use strict';

  const GAN_WX = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水' };
  const ZHI_WX = { 子: '水', 亥: '水', 寅: '木', 卯: '木', 巳: '火', 午: '火', 申: '金', 酉: '金', 辰: '土', 戌: '土', 丑: '土', 未: '土' };
  const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
  const KE = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
  // 课体：常见的贼克诸课不单列（太普通，比了等于没比）
  const RARE_KETI = /伏吟|返吟|八专|别责|昴星|遥克|涉害/;

  /** 每项盘象的权重：越少见、复盘里越常被点名的越重 */
  const WEIGHT = { ui: 1, keti: 1.5, c1kong: 2, c3kong: 1.5, c1jiang: 1, c1lq: 1, gan: 1, guiCK: 2,
    // 奇门层：同盘一项就够列出；用神宫空亡、伏吟反吟是复盘里最常被点名的
    qmPan: 4, qmJu: 1, qmZhi: 1, yMen: 1, yXing: 0.5, yShen: 1, yGan: 1.5, yKong: 2, yMu: 1, yPo: 1, yXingx: 1, fuyin: 2, fanyin: 2 };
  const HOME_XING = { 1: '蓬', 2: '芮', 3: '冲', 4: '辅', 6: '心', 7: '柱', 8: '任', 9: '英' };
  const OPP = { 1: '9', 9: '1', 2: '8', 8: '2', 3: '7', 7: '3', 4: '6', 6: '4' };
  const G8 = ['1', '2', '3', '4', '6', '7', '8', '9'];
  const THRESHOLD = 3;   // 每一层合计不到 3 的不列（六壬层含同占类的分，奇门层不含）
  const MAX = 4;         // 最多列 4 例

  /**
   * 一张盘的六壬盘象。
   * @param p { riZhu, yueJiang, shiZhi, xunKong, ui, gui }  gui＝规则 7 的贵人冲空（有则为真）
   * @returns [{ k, w, label }]
   */
  function features(p) {
    const riGan = p.riZhu[0], riZhi = p.riZhu[1];
    const sc = SC.compute({ riGan, riZhi, yueJiang: p.yueJiang, shiZhi: p.shiZhi });
    const ln = sc.liuren;
    const kong = new Set(p.xunKong || []);
    const [c1, , c3] = sc.chuan;
    const out = [];
    const add = (k, label) => out.push({ k, w: WEIGHT[k.split(':')[0]], label });
    if (p.ui) add('ui:' + p.ui, `同占类「${p.ui}」`);
    if (RARE_KETI.test(sc.name)) add('keti:' + sc.name.replace(/（.*）/, ''), `课体同为${sc.name.replace(/（.*）/, '')}`);
    if (kong.has(c1)) add('c1kong', '初传落旬空');
    if (kong.has(c3)) add('c3kong', '末传落旬空');
    const j1 = ln.jiangOf(c1);
    add('c1jiang:' + j1, `初传乘${j1}`);
    const lq = XY.read(j1, c1, riGan).liuQin;
    add('c1lq:' + lq, `初传为${lq}`);
    const me = GAN_WX[riGan], g = ZHI_WX[sc.ke[0].shang];
    const rel = KE[g] === me ? '干上神克干' : SHENG[g] === me ? '干上神生干' : SHENG[me] === g ? '干生上神' : KE[me] === g ? '干克上神' : '';
    if (rel) add('gan:' + rel, rel);
    if (p.gui) add('guiCK', '贵人冲奇门空亡宫');
    return out;
  }

  /**
   * 一张盘的奇门盘象（只转盘；飞盘返回空）。
   * @param p { chart, ws, Y, ui, school }  chart＝引擎排出的盘；ws＝Qimen-pwa wangshuai.analyze；Y＝事宫（与 AI 用神同取）
   */
  function qmFeatures(p) {
    const ch = p.chart || {};
    if (p.school && p.school !== 'zhuanpan') return [];
    if (!ch.juShu || !ch.siZhu) return [];
    const out = [];
    const add = (k, label) => out.push({ k, w: WEIGHT[k.split(':')[0]], label, layer: 'qm' });
    const ju = ch.juShu.fullName ? ch.juShu.fullName.replace(/\s*\(.*\)/, '') : (ch.juShu.type + ch.juShu.number);
    add('qmPan:' + ju + ch.siZhu.time, `奇门同盘（${ju}，${ch.siZhu.time}时）`);
    add('qmJu:' + ju, `同为${ju}`);
    if (ch.zhiFuXing && ch.zhiShiMen) add('qmZhi:' + ch.zhiFuXing + ch.zhiShiMen, `值符${ch.zhiFuXing}、值使${ch.zhiShiMen}`);
    const allIn = (f) => G8.every(f);
    if (allIn((g) => String((ch.jiuXing || {})[g] || '').includes(HOME_XING[g]))) add('fuyin', '星伏吟');
    else if (allIn((g) => String((ch.jiuXing || {})[OPP[g]] || '').includes(HOME_XING[g]))) add('fanyin', '星反吟');
    const Y = p.Y ? String(p.Y) : '';
    const a = Y && (ch.jiuGongAnalysis || {})[Y];
    if (a) {
      const w = (p.ws && p.ws.gongs && p.ws.gongs[Y]) || {};
      if (a.men) add('yMen:' + a.men, `用神宫${a.men}`);
      if (a.xing) add('yXing:' + a.xing, `用神宫${a.xing}`);
      if (a.shen) add('yShen:' + a.shen, `用神宫乘${a.shen}`);
      if (a.tianGan && a.diGan) add('yGan:' + a.tianGan + a.diGan, `用神宫${a.tianGan}加${a.diGan}${a.keYing && a.keYing.name ? '「' + a.keYing.name + '」' : ''}`);
      if (w.kongWang) add('yKong', '用神宫空亡');
      if (w.ruMu) add('yMu', '用神宫入墓');
      if (w.menPo) add('yPo', '用神宫门迫');
      if (w.jiXing) add('yXingx', '用神宫击刑');
    }
    return out;
  }

  /** 旧案例的盘象：照存档的日柱、月将、占时重算（与新盘同一算法） */
  function recFeatures(rec) {
    const sz = (rec.chart && rec.chart.siZhu) || {}, lr = rec.liuren || {};
    if (!sz.day || !sz.time || !lr.yueJiang) return null;
    const v7 = (rec.votes || []).find((v) => v.rule === 7);
    try {
      return features({ riZhu: sz.day, yueJiang: lr.yueJiang, shiZhi: sz.time[1], xunKong: lr.xunKong, ui: rec.input && rec.input.ui, gui: !!(v7 && v7.gui) });
    } catch (e) { return null; }
  }

  /** 复盘里点名的六壬条目（规则 7、六壬推理、贵人、旬空、四课三传） */
  const LR_ITEM = /^(tl-|xk$|gui$|sc$|ke$|r7$|r8$|r9$|r10$)/;
  function lrNotes(review) {
    return [...(review.misweighted || []), ...(review.misreads || [])]
      .map((m) => Object.assign({}, m, { itemId: m && (m.itemId || m.basedOn) }))
      .filter((m) => m && LR_ITEM.test(m.itemId || ''))
      .map((m) => ({ itemId: m.itemId, how: m.how || 'misread', why: m.why || m.what || '' }));
  }

  /** 复盘里点名的奇门条目（宫、用神、空亡、马星、值符值使、五行等，非六壬者） */
  function qmNotes(review) {
    return [...(review.misweighted || []), ...(review.misreads || [])]
      .map((m) => Object.assign({}, m, { itemId: m && (m.itemId || m.basedOn) }))
      .filter((m) => m && m.itemId && !LR_ITEM.test(m.itemId))
      .map((m) => ({ itemId: m.itemId, how: m.how || 'misread', why: m.why || m.what || '' }));
  }

  /**
   * 找相近的旧案例。
   * @param cur     features() 的结果（六壬层，含占类）
   * @param records 案例本全部记录
   * @param opts    { excludeId, qm: 本盘 qmFeatures() 的结果, qmOf: (rec) => 旧案例的 qmFeatures() 或 null }
   * @returns [{ rec, score, lrScore, qmScore, layers: ['奇门'|'六壬'], shared: [label], notes: [...] }]
   *   六壬层（含占类）与奇门层各自算分，任一层够门槛就列；按两层合计分、再按新旧排
   */
  function match(cur, records, opts) {
    opts = opts || {};
    const ex = opts.excludeId || null;
    const curK = new Map(cur.map((f) => [f.k, f]));
    const curQ = new Map((opts.qm || []).map((f) => [f.k, f]));
    const out = [];
    for (const rec of records || []) {
      if (!rec || rec.id === ex) continue;
      const rv = rec.review;
      if (!rv || !rv.lesson) continue;
      const f = recFeatures(rec) || [];
      const shared = f.filter((x) => curK.has(x.k));
      const lrScore = shared.reduce((s, x) => s + x.w, 0);
      // 只同占类、别的都不同，不算相近
      const lrOk = lrScore >= THRESHOLD && !shared.every((x) => x.k.startsWith('ui:'));
      let qShared = [];
      if (curQ.size && opts.qmOf) {
        const q = opts.qmOf(rec) || [];
        qShared = q.filter((x) => curQ.has(x.k));
        // 同盘必同局、同值符值使，不重复计
        if (qShared.some((x) => x.k.startsWith('qmPan:'))) qShared = qShared.filter((x) => !/^qm(Ju|Zhi):/.test(x.k));
      }
      const qmScore = qShared.reduce((s, x) => s + x.w, 0);
      const ui = shared.find((x) => x.k.startsWith('ui:'));
      const qmOk = qmScore >= THRESHOLD;   // 奇门层自己够门槛才算（同占类不加分：加了约四分之一的旧案例都会被列出）
      if (!lrOk && !qmOk) continue;
      const layers = [qmOk ? '奇门' : '', lrOk ? '六壬' : ''].filter(Boolean);
      const lab = [...(ui ? [ui.label] : []), ...qShared.map((x) => '奇门·' + x.label), ...shared.filter((x) => x !== ui).map((x) => '六壬·' + x.label)];
      out.push({ rec, score: lrScore + qmScore, lrScore, qmScore, layers, shared: lab, notes: lrNotes(rv), qmNotes: qmNotes(rv) });
    }
    out.sort((a, b) => b.score - a.score || String(b.rec.createdAt).localeCompare(String(a.rec.createdAt)));
    return out.slice(0, MAX);
  }

  return { WEIGHT, THRESHOLD, MAX, features, qmFeatures, recFeatures, match, lrNotes, qmNotes };
});
