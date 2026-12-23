/* 本盘拆解：把一张盘照问题拆成「先看哪几处、各是什么、对哪一问」（kt 2026-12-23）。纯函数，UMD。只显示，不投票，不下总吉凶。
 *
 * 文字来源：宫位关系、力量用法、方位场所、星门意思均据《转盘奇门·解断方法纲要》（Qimen-pwa assets/zhuanpan-method.md）；
 * 力量数值取 Qimen-pwa WangShuai；应期取 Qimen-pwa YingQi.fusionV1；六壬三传白话取六壬推理面板同一份象义（伍剑虹书页 84–85 转述）。
 * 力量只论分量（省力、费力、快慢），不论有无——不拿它断「会不会」。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenChaiJie = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const GN = { 1: '坎一', 2: '坤二', 3: '震三', 4: '巽四', 5: '中五', 6: '乾六', 7: '兑七', 8: '艮八', 9: '离九' };
  const DIR = { 1: '正北', 2: '西南', 3: '正东', 4: '东南', 5: '中央', 6: '西北', 7: '正西', 8: '东北', 9: '正南' };
  const WX = { 1: '水', 2: '土', 3: '木', 4: '木', 5: '土', 6: '金', 7: '金', 8: '土', 9: '火' };
  const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' }, KE = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
  const PLACE = { 1: '沟渠池塘、水边、隐伏低洼、卫浴', 2: '平原田野、村庄、腹/库房', 3: '大途道路、丛林、闹市、车马', 4: '花草林木、文教、风口、绳索', 5: '中堂、内室、贴身、核心之处', 6: '高亢、楼台、神庙、官府、首脑', 7: '池泽、沟渠、口形器物、娱乐喧哗', 8: '山坡丘陵、堤坝、门径、桌柜之下/旁、坟', 9: '闹市、明亮处、炉灶电器、文书' };
  const XING = { 天蓬: '盗贼、机变、口才', 天芮: '病符、迟钝、医药', 天冲: '冲动、快速', 天辅: '文教、扶助', 天禽: '枢纽、中正', 天心: '医药、决断、领导', 天柱: '口舌、破耗', 天任: '稳实、田产、责任', 天英: '才华、虚荣、血光' };
  const MEN = { 休门: '休养、贵人、中介', 生门: '财喜、生发', 伤门: '伤损、讨债、车', 杜门: '阻塞、隐藏、技术', 景门: '文书、光明', 死门: '停滞、死丧', 惊门: '惊恐、口舌、官讼', 开门: '通达、开创、官贵' };
  const ZHI = '子丑寅卯辰巳午未申酉戌亥';
  const starOf = (x) => (/芮/.test(x || '') ? '天芮' : x || '');

  /** 力量分四档：1 为旺相无害；≤0.1 为纲要所说「几近无力」 */
  function level(p) {
    if (p == null || isNaN(p)) return '';
    return p >= 0.8 ? '有力' : p >= 0.4 ? '中等' : p > 0.1 ? '偏弱' : '极弱';
  }
  /** 这一宫为什么强、为什么弱：当令旺衰＋四害，说成白话 */
  function whyPower(w) {
    if (!w) return '';
    const st = { 旺: '当令，最旺', 相: '得生，次旺', 休: '退气', 囚: '受困', 死: '失令，最弱' }[w.tianGanState];
    const bits = w.tianGan ? [`天盘${w.tianGan}在本月${w.tianGanState}（${st || ''}）`] : [];
    if (w.kongWang) bits.push('空亡（虚，暂时落不到实处）');
    if (w.ruMu) bits.push(`${w.ruMuDetail}入墓（被压住、藏着）`);
    if (w.jiXing) bits.push('击刑（别扭、不顺）');
    if (w.menPo) bits.push('门迫（门克宫，行动受制）');
    return bits.join('；');
  }
  /** 我宫（日干宫）对事体宫（时干宫）：纲要「日干为人、时干为事」五条 */
  function relation(me, shi) {
    const a = WX[me], b = WX[shi];
    if (!a || !b) return null;
    if (+me === +shi) return { name: '同宫', text: '人与事落在同一宫（纲要未单列，按比和看），顺遂可成', wx: a };
    if (a === b) return { name: '比和', text: '人与事同气，顺遂可成', wx: `${a}对${b}` };
    if (SHENG[b] === a) return { name: '事生我', text: '事来就我，易成', wx: `${b}生${a}` };
    if (KE[a] === b) return { name: '我克事', text: '我能制事，谋为可成，但要费些气力', wx: `${a}克${b}` };
    if (KE[b] === a) return { name: '事克我', text: '事制我，受阻多败', wx: `${b}克${a}` };
    return { name: '我生事', text: '我劳而耗，费力难成', wx: `${a}生${b}` };
  }
  /** 应期之支 → 起盘当日起十二天内的日期 */
  function dates(picks, askIso, dayZhi) {
    const t0 = Date.parse(String(askIso || '').slice(0, 10) + 'T00:00:00Z'), i0 = ZHI.indexOf(dayZhi);
    if (isNaN(t0) || i0 < 0) return [];
    return (picks || []).map((z) => { const k = ((ZHI.indexOf(z) - i0) % 12 + 12) % 12; return { zhi: z, lag: k, date: new Date(t0 + k * 864e5).toISOString().slice(5, 10) }; }).sort((a, b) => a.lag - b.lag);
  }

  /**
   * @param a.pan 盘；a.ws WangShuai.analyze 的 gongs；a.school；a.R 我宫；a.shi 时干宫；a.Y 用神宫；a.yName 用神名；
   *        a.parts 问句分解；a.fusion YingQi.fusionV1；a.ask 起盘日期；a.dayZhi 起盘当日日支；a.heTu 干→河图数；
   *        a.chuan [{zhi, jiang, liuQin, text, kong}]
   */
  function build(a) {
    const pan = a.pan, ja = pan.jiuGongAnalysis || {}, ws = a.ws || {}, fei = a.school === 'feipan';
    const role = {};
    const add = (g, name, what) => { if (g && GN[g]) (role[g] = role[g] || []).push({ name, what }); };
    add(a.R, '我', fei ? '年命宫，代表求测人' : '日干宫，代表求测人');
    add(a.shi, '事体', '时干宫，代表所占的这件事');
    if (a.Y) add(a.Y, `用神·${a.yName || ''}`, '这类题专看的符号');
    add(pan.zhiFuGong, '大势', `值符宫，看整件事由谁主导`);
    add(pan.zhiShiGong, '行动', `值使宫，看办事的落点与进展`);
    const order = [a.R, a.shi, a.Y, pan.zhiFuGong, pan.zhiShiGong].map((x) => String(x || '')).filter((x, i, l) => GN[x] && l.indexOf(x) === i);
    const gongs = order.map((g) => gongCard(g, ja[g] || {}, ws[g], role[g]));
    const rel = !fei && a.R && a.shi ? relation(a.R, a.shi) : null;
    const dt = a.fusion ? dates(a.fusion.picks, a.ask, a.dayZhi) : [];
    const san = (a.chuan || []).map((c, i) => ({ step: ['起因', '经过', '结局'][i], zhi: c.zhi, jiang: c.jiang, liuQin: c.liuQin, text: c.text, kong: !!c.kong }));
    const asks = (a.parts || []).map((p) => Object.assign({ no: p.no, ask: p.ask, kind: p.kind, options: p.options.length, optText: p.options.map((o) => o.no + o.text).join(' ') }, look(p, a, { ja, ws, rel, dt })));
    return { gongs, relation: rel, dates: dt, sanChuan: san, asks, roleOf: role };
  }
  function gongCard(g, d, w, roles) {
    const x = starOf(d.xing);
    return { gong: g, name: GN[g], dir: DIR[g], roles: roles || [], jiXiong: d.jiXiongText || '', power: w ? w.power : null, level: w ? level(w.power) : '', why: whyPower(w),
      signs: [d.men && { k: d.men, t: MEN[d.men] || '' }, d.xing && { k: d.xing, t: XING[x] || '' }, d.shen && { k: d.shen, t: String(d.shenFeature || '').replace(/^[^，]*，主/, '') }].filter(Boolean),
      geju: d.keYing ? { name: d.keYing.name, text: d.keYing.explain || '', jx: jx(d.keYing.jiXiong) } : null };
  }
  const jx = (s) => (/ji/.test(s || '') && !/xiong/.test(s) ? '吉' : /xiong/.test(s || '') ? '凶' : s ? '平' : '');

  /** 这一问该看盘上哪一处、本盘那里是什么（只摆事实，答案留给两份断语） */
  function look(p, a, c) {
    const Y = a.Y || a.shi, g = Y && GN[Y] ? Y : '', dY = c.ja[g] || {}, wY = c.ws[g];
    const at = g ? `${GN[g]}宫（${DIR[g]}）` : '';
    const sign = g ? [dY.men, dY.xing, dY.shen].filter(Boolean).join('、') : '';
    if (p.kind === 'yes' || p.kind === 'jixiong') {
      const s = a.shi, w = c.ws[s];
      return { where: a.school === 'feipan' ? '用神宫与年命宫（飞盘专法以 AI 奇门断为准）' : '人（日干宫）对事（时干宫）的生克，再看用神宫', gong: s || g,
        see: [c.rel ? `${c.rel.name}：${c.rel.text}` : '', s && w ? `事体在${GN[s]}宫，力量${level(w.power)}` : '', g && g !== s ? `用神在${at}，力量${wY ? level(wY.power) : ''}` : ''].filter(Boolean).join('。') };
    }
    if (p.kind === 'when') return { where: '应期：空亡填实、值符宫支合、克用神宫之支三票', gong: '',
      see: c.dt.length ? '候选 ' + c.dt.map((x) => `${x.zhi}日（${x.date}${x.lag === 0 ? '，当日' : ''}）`).join('、') + (c.dt.length > 3 ? '。候选多，说明本盘应期不集中，只宜参考' : '') : '见 AI 解读的应期一段' };
    if (p.kind === 'where') return { where: '用神所落的宫：定方位与场所', gong: g, see: g ? `用神${a.yName || ''}在${at}：${PLACE[g]}` : '' };
    if (p.kind === 'amount') {
      const d = g ? c.ja[g] || {} : {}, n = a.heTu ? [d.tianGan, d.diGan].filter(Boolean).map((x) => `${x}＝${[].concat(a.heTu(x) || []).join('或')}`).join('、') : '';
      return { where: '用神宫天盘干、地盘干的河图数', gong: g, see: g ? `${at}${n ? '：' + n : ''}` : '' };
    }
    const label = { who: '用神宫的卦与门星神：定是什么人', what: '用神宫的门星神与格局：定是什么事', pick: '用神宫的象，拿去对各选项' }[p.kind] || '用神宫与事体宫合看';
    return { where: label, gong: g, see: g ? `${at}：${sign}${dY.keYing ? '，' + dY.keYing.name : ''}` : '' };
  }

  /** 引擎的宫断文字去残句：禽芮照天芮补象义；克应空括号补吉凶；末句「综断」由力量档位接着说 */
  function tidy(d) {
    let t = String(d.explain || '');
    if (/禽芮入宫，。/.test(t)) t = t.replace('禽芮入宫，。', `禽芮（天芮带天禽）入宫，主${XING.天芮}。`);
    const k = d.keYing;
    if (k) t = t.replace('」()', `」(${jx(k.jiXiong) || '平'})`);
    return t.replace(/，。/g, '。').trim();
  }
  return { build, relation, level, whyPower, dates, tidy, PLACE, GN, DIR };
});
