/* 奇门穿壬 PWA 控制器 + 渲染（client-side）
 *
 * 排盘流程与盘面照 Qimen-pwa：同一个引擎（engine.bundle.js）、同一份 style.css、
 * 同样的「盘别 / 日期 / 时间 / 局」输入。奇门宫格的渲染函数从 Qimen-pwa app.js
 * （submodule 所钉的版本）逐字搬来——那边没有把它们导出，只能照抄；只抄展示，不抄任何断法。
 * 本文件自己的部分只有穿壬层：合盘外圈（十二支天盘、天将、遁干）、六壬概要、四课三传、九宫详解的六壬一行、规则 1–6 的票。
 */
(function () {
  const QM = window.QM;
  const WS = window.WangShuai;
  const RULES = window.ChuanRenRules;
  const TDP = window.LiurenTianDiPan;
  const XY = window.LiurenXiangYi;
  const CM = window.LiurenCaseMatch;
  const TL = window.LiurenTuiLi;
  const CD = window.LiurenCiDian;
  const XD = window.LiurenXinDe;
  let lastDomainUi = null;   // 上次排盘实际用的界面占类
  let BOOK = null;      // knowledge/liuren-cases.json：书中六壬案例（盘式照录＋摘要）
  const $ = (id) => document.getElementById(id);
  let school = 'zhuanpan';
  let DOMAINS = null;   // Qimen-pwa knowledge/domains.json：占类 → 五行推理占类键、飞盘引擎占类

  /* ======== 以下至「排盘」为止，照 Qimen-pwa app.js 搬来（展示用） ======== */
  const ganColor = (g) => ({ '戊': 'wuxing-tu', '己': 'wuxing-tu', '庚': 'wuxing-jin', '辛': 'wuxing-jin', '壬': 'wuxing-shui', '癸': 'wuxing-shui', '丁': 'wuxing-huo', '丙': 'wuxing-huo', '乙': 'wuxing-mu', '甲': 'wuxing-mu' }[g] || '');
  function xingColor(x) { x = x || ''; if (x.includes('蓬')) return 'wuxing-shui'; if (x.includes('冲') || x.includes('辅')) return 'wuxing-mu'; if (x.includes('英')) return 'wuxing-huo'; if (x.includes('柱') || x.includes('心')) return 'wuxing-jin'; return 'wuxing-tu'; }
  function menColor(m) { return ({ '休门': 'wuxing-shui', '生门': 'wuxing-tu', '伤门': 'wuxing-mu', '杜门': 'wuxing-mu', '景门': 'wuxing-huo', '死门': 'wuxing-tu', '惊门': 'wuxing-jin', '开门': 'wuxing-jin' })[m] || ''; }
  function shenColor(s) { return ({ '值符': 'wuxing-mu', '腾蛇': 'wuxing-huo', '太阴': 'wuxing-jin', '六合': 'wuxing-mu', '白虎': 'wuxing-jin', '玄武': 'wuxing-shui', '九地': 'wuxing-tu', '九天': 'wuxing-jin' })[s] || ''; }
  function gongColor(n) { return ({ '震': 'wuxing-mu', '巽': 'wuxing-mu', '离': 'wuxing-huo', '坤': 'wuxing-tu', '艮': 'wuxing-tu', '中': 'wuxing-tu', '乾': 'wuxing-jin', '兑': 'wuxing-jin', '坎': 'wuxing-shui' })[n] || ''; }
  const SHEN_SHORT = { '值符': '符', '腾蛇': '蛇', '太阴': '阴', '六合': '合', '勾陈': '勾', '太常': '常', '朱雀': '雀', '九地': '地', '九天': '天', '白虎': '虎', '玄武': '玄' };
  const NUM_CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const GRID_ORDER = ['4', '9', '2', '3', '5', '7', '8', '1', '6'];
  function esc(s) { return (s == null ? '' : String(s)).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  const HARM_TXT = { mu: '墓', xing: '刑', po: '迫' };
  const HARM_TIP = {
    mu: '入墓：仅余两成力，事多滞塞，须待冲墓方发',
    xing: '击刑：六仪落其刑宫，力减半，主别扭拧劲、彼此掣肘',
    po: '门迫：门克宫，吉门受迫吉不成、凶门受迫凶更烈，力减半'
  };
  const HARM_ORDER = ['mu', 'xing', 'po'];
  function harmBadge(kinds) {
    if (!kinds.length) return '';
    const ks = HARM_ORDER.filter(k => kinds.indexOf(k) >= 0);
    return `<sup class="harm-mark harm-${ks[0]}" title="${ks.map(k => HARM_TIP[k]).join('；')}">` +
      ks.map(k => HARM_TXT[k]).join('') + '</sup>';
  }
  function glyph(text, kinds) {
    if (!text || !kinds.length) return esc(text);
    const ks = HARM_ORDER.filter(k => kinds.indexOf(k) >= 0);
    return `<span class="hg ${ks.map(k => 'harm-box-' + k).join(' ')}">${esc(text)}${harmBadge(ks)}</span>`;
  }
  function ganHarms(gan, g) {
    const W = window.WangShuai;
    if (!W || !gan) return [];
    const out = [];
    if (W.isRuMu(gan, String(g))) out.push('mu');
    if (W.isJiXing(gan, String(g))) out.push('xing');
    return out;
  }
  function menPoAt(pan, g) { return !!(((pan.jiuGongAnalysis || {})[g] || {}).menPo); }
  const HARM_LEGEND = '<div class="harm-legend">' +
    '<span class="lg"><span class="lg-ring harm-box-po"></span><sup class="harm-mark harm-po lg-mark">迫</sup>门迫</span>' +
    '<span class="lg"><span class="lg-ring harm-box-xing"></span><sup class="harm-mark harm-xing lg-mark">刑</sup>击刑</span>' +
    '<span class="lg"><span class="lg-ring harm-box-mu"></span><sup class="harm-mark harm-mu lg-mark">墓</sup>入墓</span>' +
    '<span class="lg"><span class="circle-mark yellow-circle">空</span>空亡</span>' +
    '<span class="lg"><span class="circle-mark green-circle">马</span>驿马</span>' +
    '<span class="lg muted">四害减力：门迫/击刑各减半，空亡吉凶皆减半且须待填实冲实，入墓仅余两成</span>' +
    '</div>';

  function cellZhuanpan(pan, g) {
    const JG = QM.JIU_GONG[g] || {};
    const ja = (pan.jiuGongAnalysis || {})[g] || {};
    const kong = (pan.kongWangGong || []).includes(g);
    const ma = pan.maStar && pan.maStar.gong === g;
    const xing = (pan.jiuXing || {})[g] || '', men = (pan.baMen || {})[g] || '', shen = (pan.baShen || {})[g] || '';
    const tg = (pan.tianPan || {})[g] || '', dg = (pan.diPan || {})[g] || '', dz = (pan.anGan || {})[g] || '';
    const po = menPoAt(pan, g) ? ['po'] : [], ht = ganHarms(tg, g), hd = ganHarms(dg, g);
    const cls = ['gong', 'gong' + g, ja.jiXiong || 'ping', pan.zhiFuGong === g ? 'zhifu' : '',
      pan.zhiShiGong === g ? 'zhishi' : '', kong ? 'gong-kong' : ''].join(' ');
    return `<div class="${cls}"><div class="gong-content">
      <div class="gong-dizhi di-zhi">${esc(dz)}</div>
      <div class="gong-bashen ${shenColor(shen)}">${esc(shen)}</div>
      <div class="gong-tianganfang">${ma ? '<span class="circle-mark green-circle">马</span>' : ''}${kong ? '<span class="circle-mark yellow-circle">空</span>' : ''}</div>
      <div class="gong-bamen ${menColor(men)}">${glyph(men, po)}</div>
      <div class="gong-jiuxing ${xingColor(xing)}">${esc(xing)}</div>
      <div class="gong-tiangan ${ganColor(tg)}">${glyph(tg, ht)}</div>
      <div class="gong-gongname ${gongColor(JG.name)}">${esc(JG.name)}</div>
      <div class="gong-number">${NUM_CN[+g]}</div>
      <div class="gong-dipan ${ganColor(dg)}">${glyph(dg, hd)}</div>
    </div></div>`;
  }

  function cellFeipan(pan, g) {
    const JG = QM.JIU_GONG[g] || {};
    const kong = (pan.kongWangGong || []).includes(g);
    const ma = pan.maStar && pan.maStar.gong === g;
    const star = ((pan.tianPanXing || {})[g] || '').replace('天', '');
    const sh = s => SHEN_SHORT[s] || s || '';
    const tShen = sh((pan.tianPanShen || {})[g]), tYi = (pan.tianPanYi || {})[g] || '', tAn = (pan.tianPanAnGan || {})[g] || '';
    const mMen = ((pan.renPanMen || {})[g] || '').replace('门', ''), aMen = ((pan.renPanAnMen || {})[g] || '').replace('门', ''), rAn = (pan.renPanAnGan || {})[g] || '';
    const dShen = sh((pan.diPanShen || {})[g]), dYi = (pan.diPan || {})[g] || '', dAn = (pan.diPanAnGan || {})[g] || '';
    const po = menPoAt(pan, g) ? ['po'] : [], ht = ganHarms(tYi, g), hd = ganHarms(dYi, g);
    const cls = ['gong', 'gong' + g, pan.zhiFuLuoGong === g ? 'zhifu' : '',
      pan.zhiShiGong === g ? 'zhishi' : '', kong ? 'gong-kong' : ''].join(' ');
    return `<div class="${cls}"><div class="feipan-gong-content kuonang">
      ${(kong || ma) ? `<div class="fp-marks">${ma ? '<span class="circle-mark green-circle">马</span>' : ''}${kong ? '<span class="circle-mark yellow-circle">空</span>' : ''}</div>` : ''}
      <div class="fp-xing ${xingColor(pan.tianPanXing && pan.tianPanXing[g])}">${esc(star)}</div>
      <div class="fp-row fp-tian${ht.length ? ' fp-row-harm' : ''}"><span class="fp-shen">${esc(tShen)}</span><span class="fp-gan ${ganColor(tYi)}">${glyph(tYi, ht)}</span><span class="fp-an">${esc(tAn)}</span></div>
      <div class="fp-row fp-ren${po.length ? ' fp-row-harm' : ''}"><span class="fp-men fp-ming">${glyph(mMen, po)}</span><span class="fp-men fp-an-men">${esc(aMen)}</span><span class="fp-an">${esc(rAn)}</span></div>
      <div class="fp-row fp-di${hd.length ? ' fp-row-harm' : ''}"><span class="fp-shen">${esc(dShen)}</span><span class="fp-gan ${ganColor(dYi)}">${glyph(dYi, hd)}</span><span class="fp-an">${esc(dAn)}</span></div>
      <div class="fp-gongname">${esc(JG.name)}${NUM_CN[+g]}</div>
    </div></div>`;
  }

  function getDate() {
    const d = $('inDate').value, t = $('inTime').value;
    if (d && t) { const dt = new Date(d + 'T' + t); if (!isNaN(dt)) return dt; }
    return new Date();
  }
  function getJuShuOverride() {
    const v = $('inJuShu').value;
    if (!v) return null;
    const [type, number] = v.split('-');
    return { type, number, yuan: '',
      fullName: `${type === 'yin' ? '阴遁' : '阳遁'}${number}局（自定义）`, formatCode: v };
  }
  /* ======== 搬来的部分到此为止 ======== */

  /* ---------- 占类映射：一律查 Qimen-pwa 的 domains.json，不另立 ---------- */
  function domainKeyOf(ui) {
    const ds = (DOMAINS && DOMAINS.domains) || {};
    for (const k in ds) if ((ds[k].uiPurposes || []).indexOf(ui) >= 0) return k;
    return '';
  }
  /** 界面占类 → 引擎占类（财运→求财、健康→疾病、学业→功名；飞盘另有失物→寻物），查 Qimen-pwa 的表 */
  function engineCategoryOf(ui, sch) {
    if (!DOMAINS) return ui;
    const by = (DOMAINS.uiPurposeToEngineCategoryBySchool || {})[sch] || {};
    return by[ui] || (DOMAINS.uiPurposeToEngineCategory || {})[ui] || ui;
  }
  const feipanCategoryOf = (ui) => engineCategoryOf(ui, 'feipan');

  /* ---------- 占类：唯一解析口径（同 Qimen-pwa resolveCategory） ----------
   * 下拉选了 → 显式，直接就是结论，不再过分类器；留「跟随问句自动判定」→ 才交给引擎的
   * classifyQuestion 按问句关键词判。分类器用 Qimen-pwa 引擎原有的，不在本仓库另写。 */
  const YS = window.YongShen;
  const schoolKey = () => (school === 'feipan' ? 'feipan' : 'zhuanpan');
  /** 引擎占类 → 界面占类（求财→财运、功名→学业、疾病→健康；飞盘寻物→失物）。同名多项取表中先出现者 */
  function uiOfEngineCategory(cat) {
    if (!DOMAINS) return cat || '综合';
    const by = (DOMAINS.uiPurposeToEngineCategoryBySchool || {})[schoolKey()] || {};
    for (const k in by) if (by[k] === cat) return k;
    const m = DOMAINS.uiPurposeToEngineCategory || {};
    for (const k in m) if (m[k] === cat) return k;
    return '综合';
  }
  function resolveDomain() {
    const pick = $('inDomain').value;
    if (pick) return { ui: pick, source: 'explicit' };
    const q = ($('aiQuestion').value || '').trim();
    if (!q) return { ui: '综合', source: 'empty' };
    const builder = school === 'feipan' ? QM.feipanPredict : QM.zhuanpanPredict;
    let cat = '综合';
    try { cat = (builder.classifyQuestion(q, '综合') || {}).category || '综合'; } catch (e) { cat = '综合'; }
    return { ui: uiOfEngineCategory(cat), engineCat: cat, source: 'auto' };
  }
  function renderDomainTag(dom) {
    const tag = $('domainTag'); if (!tag) return;
    const who = dom.source === 'explicit' ? '你指定的' : dom.source === 'auto' ? '按问句自动判定' : '未填问句，暂按综合';
    let html = `本盘按「<b>${esc(dom.ui)}</b>」取用（${who}）`;
    if (YS && YS.isLoaded && YS.isLoaded()) {
      const m = YS.categoryMap(dom.ui, schoolKey());
      if (m && m.loaded && !m.engineSupported) {
        html += `<br><b style="color:#a94442">⚠ ${school === 'feipan' ? '飞盘' : '转盘'}不支持「${esc(m.unsupportedName || m.engineCategory)}」，`
          + `本次落回「${esc(m.degradedTo)}」。</b>${m.degradeWhy ? '<span class="muted">' + esc(m.degradeWhy) + '</span>' : ''}`;
      }
    }
    tag.innerHTML = html;
  }
  /** 本盘别不支持的占类，在下拉里先标出来（同 Qimen-pwa markUnsupportedDomains） */
  function markUnsupportedDomains() {
    if (!YS || !YS.isLoaded || !YS.isLoaded()) return;
    const name = school === 'feipan' ? '飞盘' : '转盘';
    [...$('inDomain').options].forEach((o) => {
      if (!o.value) return;
      const base = o.dataset.base || (o.dataset.base = o.textContent.replace(/（.*不支持）$/, ''));
      const m = YS.categoryMap(o.value, schoolKey());
      o.textContent = m.engineSupported ? base : base + '（' + name + '不支持）';
    });
  }
  /** 年命：引擎只收天干（甲须连支）；规则 6 要完整干支 */
  function nianMingGanForEngine(gz) { return !gz ? '' : gz[0] === '甲' ? gz : gz[0]; }

  /* ---------- 合盘：奇门九宫居中，外圈十二支按地盘方位排 ----------
   * 外圈每格是一个地盘支的方位（巽四上方为巳、左方为辰，依此类推），
   * 格内写加临其上的天盘支、所乘天将、遁干。版式参照热卜「奇门穿壬」。 */
  const OUTER = [   // [地盘支, 行, 列]，5×5 网格，中间 3×3 为奇门九宫
    ['巳', 1, 2], ['午', 1, 3], ['未', 1, 4],
    ['申', 2, 5], ['酉', 3, 5], ['戌', 4, 5],
    ['亥', 5, 4], ['子', 5, 3], ['丑', 5, 2],
    ['寅', 4, 1], ['卯', 3, 1], ['辰', 2, 1],
  ];
  const JIANG_SHORT = { 贵人: '贵', 螣蛇: '蛇', 朱雀: '朱', 六合: '六', 勾陈: '勾', 青龙: '青', 天空: '空', 白虎: '白', 太常: '常', 玄武: '玄', 太阴: '阴', 天后: '后' };
  let view = 'merged';   // 'merged' 合盘 | 'qimen' 只看奇门盘

  function outerBox(ln, dun, di, row, col, marks) {
    const tian = ln.tianOver(di), jiang = ln.jiangOf(tian), ji = TDP.JI_JIANG.has(jiang);
    const gan = dun[tian];
    const side = col === 1 || col === 5;
    const cls = ['cr-ob', side ? 'cr-ob-v' : 'cr-ob-h', jiang === '贵人' ? 'ob-gui' : '', gan ? '' : 'ob-kong'].join(' ');
    const tags = marks.map(m => `<span class="ob-tag">${m}</span>`).join('');
    const tip = `地盘${di}上天盘${tian} · ${jiang}${ji ? '（吉）' : '（凶）'} · ${gan ? '遁干' + gan : '旬空'}`;
    const ganHtml = gan ? `<span class="ob-gan">${gan}</span>` : '<span class="ob-gan ob-kong-t">○</span>';
    const jHtml = `<span class="ob-jiang ${ji ? 'ji' : 'xiong'}">${JIANG_SHORT[jiang]}</span>`;
    const inner = side
      ? `<span class="ob-zhi">${tian}</span>${jHtml}${ganHtml}<span class="ob-di">${di}</span>${tags}`
      : `<div><span class="ob-zhi">${tian}</span>${jHtml}</div><div>${ganHtml}<span class="ob-di">${di}位</span>${tags}</div>`;
    return `<div class="${cls}" style="grid-row:${row};grid-column:${col}" title="${tip}">${inner}</div>`;
  }

  function renderBoard(pan, res) {
    const cellFn = school === 'feipan' ? cellFeipan : cellZhuanpan;
    const cls = school === 'feipan' ? 'pan-grid feipan-grid' : 'pan-grid';
    const grid = `<div class="${cls}">${GRID_ORDER.map(g => cellFn(pan, g)).join('')}</div>`;
    if (!res || view === 'qimen') {
      $('chart').innerHTML = `<div class="qimen-pan"><div class="pan-outer">${grid}</div></div>` + HARM_LEGEND;
    } else {
      const ln = TDP.build({ riGan: pan.siZhu.day[0], yueJiang: res.yueJiang.yueJiang, shiZhi: pan.siZhu.time[1] });
      const dun = TDP.dunGan(pan.siZhu.day);
      const r6 = res.rules.find(x => x.rule === 6);
      const benMing = r6 && r6.benMingZhi;
      const outer = OUTER.map(([di, r, c]) => outerBox(ln, dun, di, r, c, di === benMing ? ['命'] : [])).join('');
      $('chart').innerHTML = `<div class="qimen-pan cr-pan"><div class="cr-board">${outer}
        <div class="cr-center pan-outer">${grid}</div></div></div>` + HARM_LEGEND +
        `<div class="cr-legend">
          <span><i class="sw sw-me"></i>我宫</span><span><i class="sw sw-shi"></i>事宫</span><span><i class="sw sw-dir"></i>第二方位</span>
          <span><b class="ji">吉将</b>／<b class="xiong">凶将</b></span><span><span class="ob-tag">命</span>本命</span>
          <span class="muted">外圈：地盘方位上所加的天盘支、天将、遁干；○＝六壬旬空，不配遁干</span>
        </div>`;
    }
    // 点宫跳到九宫详解
    $('chart').querySelectorAll('.pan-grid .gong').forEach((el, i) => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => { const t = document.getElementById('xj-g' + GRID_ORDER[i]); if (t) { jumpTo(t, 'center'); t.classList.add('xj-hit'); setTimeout(() => t.classList.remove('xj-hit'), 1200); } });
    });
    // 我宫、事宫、第二方位：只加内阴影描边，不动宫格内的排版
    const R = String((res && res.quYong.R) || ''), Y = String((res && res.quYong.Y) || '');
    const r5 = res && res.rules.find(x => x.rule === 5);
    const dirs = new Set(((r5 && r5.secondGongs) || []).map(String));
    $('chart').querySelectorAll('.pan-grid .gong').forEach((el, i) => {
      const g = GRID_ORDER[i];
      if (g === R) el.classList.add('cr-me');
      if (g === Y) el.classList.add('cr-shi');
      if (dirs.has(g)) el.classList.add('cr-dir');
    });
  }

  /* ---------- 穿壬层 ---------- */
  const RULE_NAME = { 1: '用神天将', 2: '五行推理·天盘支', 3: '末传落宫', 4: '空亡互检', 5: '方位第二意见', 6: '命干',
    7: '应期融合·穿壬', 8: '类神入传', 9: '贵人互参', 10: '我彼双读' };
  const GONG_LABEL = (g) => { const J = QM.JIU_GONG[String(g)] || {}; return (J.name || '') + NUM_CN[+g]; };

  function voteHtml(r) {
    if (r.rule === 5 || r.rule === 7 || (r.rule === 4 && !r.applicable && r.Y)) return '<span class="vote z">—</span>';   // 规则 7 只给应期
    if (r.verdict === '混') return '<span class="vote z">混</span>';   // 规则 5 只给方位；规则 4 事宫不空不投票
    if (!r.applicable) return '<span class="vote z">弃权</span>';
    return r.vote > 0 ? '<span class="vote p">+1</span>' : r.vote < 0 ? '<span class="vote n">−1</span>' : '<span class="vote z">0</span>';
  }
  function ruleDetail(r) {
    if (r.rule === 1) {
      const rd = (r.readings || []).map(x => `${x.di}上${x.tian}·${x.jiang}`).join('；');
      return `事宫${GONG_LABEL(r.gong)}：${esc(rd)} → ${esc(r.verdict || '')}`;
    }
    if (r.rule === 2 && r.applicable) {
      return `我（${(r.rZhi || []).join('')}，${esc(r.rWx)}，${esc(r.lR)}）对事（${(r.yZhi || []).join('')}，${esc(r.yWx)}，${esc(r.lY)}）：` +
        `<b>${esc(r.relation)}</b>——${esc(r.why)}（得分 ${r.score > 0 ? '+' : ''}${r.score}）`;
    }
    if (r.rule === 3 && r.applicable) {
      return `末传${esc(r.mo)}临地盘${esc(r.moDi)}，落${GONG_LABEL(r.moGong)}（${esc(r.moWx)}）对我宫${GONG_LABEL(r.R)}（${esc(r.meWx)}）：<b>${esc(r.relation)}</b>`;
    }
    if (r.rule === 4 && r.applicable) {
      return `事宫${GONG_LABEL(r.Y)}奇门空亡；末传${esc(r.mo)}${r.moKong ? '亦落六壬旬空' : '不空'} → <b>${esc(r.verdict)}</b>${r.yingQi ? `；应期候选：${esc(r.yingQi)}` : ''}`;
    }
    if (r.rule === 5 && r.applicable) {
      return `奇门方位 ${GONG_LABEL(r.qimenGong)}；第二方位 <b>${r.secondGongs.map(GONG_LABEL).join('、')}</b>`;
    }
    if (r.rule === 6 && r.applicable) {
      return `本命${esc(r.benMingZhi)}上神${esc(r.shangShen)}（${esc(r.meWx)}，乘${esc(r.shangShenJiang)}）对事宫天盘支（${(r.yZhi || []).join('')}，${esc(r.yWx)}）：<b>${esc(r.relation)}</b>`;
    }
    if (r.rule === 7) {
      if (!r.applicable) return '';
      const qp = Object.entries(r.qimenParts || {}).map(([k, v]) => `${esc(k)} ${v.join('') || '—'}`).join('；');
      const lp = Object.entries(r.parts || {}).map(([k, v]) => `${esc(k)} ${v.join('')}`).join('；');
      const qm = r.qimenPicks ? `奇门融合法 v1 取 ${r.qimenPicks.join('') || '—'}${qp ? '（' + qp + '）' : ''}` : '飞盘无奇门融合法';
      const gu = r.gui ? `<br><b>贵人冲空</b>：${esc(r.gui.zhouYe || '')}贵${esc(r.gui.zhi)}冲 ${esc(r.gui.gong)} 宫空亡之${esc(r.gui.chongZhi)} → 加取${esc(r.gui.zhi)}日（v2.3，用户所定）` : '';
      return `应期日支：<b>${r.picks.map(esc).join('、')}</b>（${esc(r.how)}）<div class="muted">${qm}<br>六壬：${lp}${gu}</div>`;
    }
    if (r.rule >= 8 && r.rule <= 10 && (r.lrWhy || r.qmWhy)) {
      const sg = (v) => v > 0 ? '＋' : v < 0 ? '－' : '〇';
      const head = r.rule === 8 ? `类神（${esc(r.leiShen)}）${r.inChuan && r.inChuan.length ? '入传：' + r.inChuan.join('') : ''}<br>` : '';
      return `${head}六壬${sg(r.lr)} ${esc(r.lrWhy)}<br>奇门${sg(r.qm)} ${esc(r.qmWhy)}${r.verdict && r.verdict !== '混' ? ` → <b>${esc(r.verdict)}</b>` : ''}`
        + (r.rule === 8 ? '<div class="muted">规则 8 判「事是否成形」，不等于如愿；问怕发生之事时，＋1 反是坏消息。</div>' : '');
    }
    return '';
  }

  /* ---------- 奇门分析：照 Qimen-pwa renderAnalysis 搬来（只展示引擎已算好的结果） ---------- */
  function qimenAnalysisPanels(pan, res) {
    const a = pan.analysis || {};
    const purpose = (pan.basicInfo && pan.basicInfo.purpose) || '综合';
    let html = '';
    if (school === 'feipan') html += `<p class="muted">飞盘解断复用通用奇门基线(五行生克/十干克应/门迫/空亡/格局/用神)，飞盘专法(遁干81格/三乙四宫)以 AI 占断为准。</p>`;
    html += `<div class="panel" id="fxPanel"><h3>分析与建议 · 目的：${esc(purpose)}</h3>`;
    const yp = res && res.yongPick;
    if (a.yongShen) html += `<p>用神（${esc(purpose)}）：<b>${esc(a.yongShen.name)}</b> 落 <b>${esc(a.yongShen.direction)}方(${esc(a.yongShen.gongName)}宫，${esc(a.yongShen.jiXiongText)})</b> <span class="muted">${esc(a.yongShen.tip)}</span></p>`;
    else if (yp && yp.gong) html += `<p>用神（${esc(purpose)}）：<b>${esc(yp.name)}</b> 落 <b>${esc(yp.direction || '')}方(${esc(yp.gongName || '')}宫)</b> `
      + `<span class="muted">${yp.source === 'engine' ? '按引擎占类「' + esc(yp.category || '') + '」取' : '按占类表取（引擎无此占类）'}，与 AI 解读所用同一取用（同奇门 app Phase 44）</span></p>`;
    else html += `<p class="muted">目的「${esc(purpose)}」无专一用神，综观全盘。</p>`;
    if (Array.isArray(a.suggestions) && a.suggestions.length) html += `<b>建议:</b><ul class="suggestion-list">${a.suggestions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    html += `</div><div class="panel"><h3>格局</h3>`;
    if (Array.isArray(pan.geju) && pan.geju.length) html += `<ul class="geju-list">${pan.geju.map(g => `<li><b>${esc(g.name)}</b>${g.gong ? '(' + g.gong + '宫)' : ''} — ${esc(g.explain || (g.jiXiong === 'ji' ? '吉' : g.jiXiong === 'xiong' ? '凶' : '平'))}</li>`).join('')}</ul>`;
    else html += `<p class="muted">本盘未见显著格局。</p>`;
    return html + `</div>`;
  }

  /* ---------- 本盘拆解：照问句指出先看哪几处（core/chaijie.js；只摆事实，不下总吉凶） ---------- */
  function chaiJiePanel(pan, res) {
    const CJ = window.ChuanRenChaiJie, WJ = window.ChuanRenWenJu, YQ = window.YingQi;
    if (!CJ) return '';
    let r;
    try {
      const w = WJ ? WJ.split($('aiQuestion').value) : { parts: [] };
      const sc = res.sanChuan, ln = sc && sc.liuren, kong = new Set(res.liuren.xunKong), riGan = pan.siZhu.day[0], fei = school === 'feipan';
      const actors = { riGan, riZhu: pan.siZhu.day, shiGan: pan.siZhu.time[0], nianMingGan: '' };
      let shi = '';
      if (!fei) { const m = YS && YS.locate ? YS.locate(pan, '时干', actors) : null; shi = (m && m.gong) || (pan.siZhu.time[0] === '甲' ? pan.zhiFuGong : ''); }
      const ask = $('inDate').value;
      const dz = QM.qimen.calculate(new Date(ask + 'T12:00'), { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' }).siZhu.day[1];
      const chuan = sc ? sc.chuan.map((z) => { const j = ln.jiangOf(z), x = XY.read(j, z, riGan); return { zhi: z, jiang: j, liuQin: x.liuQin, text: x.text, kong: kong.has(z) }; }) : [];
      const yp = res.yongPick || {};
      r = CJ.build({ pan, ws: WS.analyze(pan).gongs, school: fei ? 'feipan' : 'zhuanpan', R: res.quYong.R, shi, Y: res.quYong.Y, yName: res.quYong.yName || yp.name || '',
        parts: w.parts, fusion: !fei && YQ && YQ.fusionV1 ? YQ.fusionV1(pan, res.domain || '') : null, ask, dayZhi: dz, heTu: YQ && YQ.heTuOf, chuan });
    } catch (e) { console.warn('[本盘拆解] 排不出：', e.message); return ''; }
    const go = (g, t) => (g ? `<a href="#" class="tl-gong cj-goto" data-gong="${g}">${t || CJ.GN[g] + '宫'}</a>` : '');
    let h = `<div class="panel" id="cjPanel"><h3>本盘拆解 <span class="muted" style="font-weight:normal;">先看这里：哪几处要紧，各对应哪一问</span></h3>`;
    if (r.asks.length) {
      h += `<div class="cj-sub">你问了 ${r.asks.length} 件事，各看盘上哪里</div><table class="cj-table"><thead><tr><th>所问</th><th>看哪里 → 本盘所见</th></tr></thead><tbody>`
        + r.asks.map((x) => `<tr><td>${r.asks.length > 1 ? x.no + '、' : ''}${esc(x.ask.length > 60 ? '…' + x.ask.slice(-56) : x.ask || x.optText)}${x.options ? `<span class="muted">（${x.options} 个选项）</span>` : ''}</td>`
          + `<td><span class="muted">${esc(x.where)}</span><br>${esc(x.see || '本盘未取到')} ${go(x.gong, '看这一宫')}</td></tr>`).join('') + '</tbody></table>';
    } else h += '<p class="muted">还没填问句。填了再排盘，这里会逐问列出该看盘上哪一处。</p>';
    h += '<div class="cj-sub">要紧的几宫</div>' + r.gongs.map((g) => `<div class="cj-g">${g.roles.map((x) => `<span class="cj-role" title="${esc(x.what)}">${esc(x.name)}</span>`).join('')}<b>${g.name}宫</b> ${g.dir}`
      + `　${g.jiXiong ? '引擎判' + esc(g.jiXiong) + '，' : ''}力量 <span class="cj-lv lv-${g.level}">${g.level || '未算'}</span> ${go(g.gong, '详解')}`
      + `<br><span class="muted">${g.roles.map((x) => esc(x.name + '：' + x.what)).join('；')}</span>`
      + `<br>${g.signs.map((s) => `<b>${esc(s.k)}</b>${s.t ? '（' + esc(s.t) + '）' : ''}`).join('　')}${g.geju ? `<br>格局 <b>${esc(g.geju.name)}</b>${g.geju.jx ? '（' + g.geju.jx + '）' : ''}：${esc(g.geju.text)}` : ''}`
      + `${g.why ? `<br><span class="muted">强弱由来：${esc(g.why)}</span>` : ''}</div>`).join('');
    if (r.relation) h += `<div class="cj-sub">人与事的关系</div><p style="margin:0;font-size:13px;"><b>${r.relation.name}</b>（${r.relation.wx}）　${esc(r.relation.text)}。</p>`;
    if (r.sanChuan.length) h += `<div class="cj-sub">六壬看事情怎么走</div><p style="margin:0;font-size:13px;line-height:1.7;">${r.sanChuan.map((s) => `<b>${s.step}</b>　${s.zhi}·${s.jiang}（${s.liuQin}）：${esc(s.text)}${s.kong ? '<span class="muted">　落旬空，此步虚</span>' : ''}`).join('<br>')}</p>`;
    return h + `<p class="muted" style="margin:8px 0 0;font-size:12px;">这里只摆盘上的事实，不下总吉凶；答案看下方 AI 的两份断语。力量说的是省力还是费力、快还是慢，不等于会不会发生。
      宫位关系、场所、门星意思据《转盘奇门·解断方法纲要》；三传象义据 ${esc(XY.SOURCE)}。</p></div>`;
  }

  /* ---------- 九宫详解：奇门一行（引擎）＋ 六壬一行（本宫地盘支上的天盘支、天将、遁干，天将×六亲象义） ---------- */
  function jiuGongPanel(pan, res) {
    const ja = pan.jiuGongAnalysis || {}, sc = res.sanChuan, ln = sc.liuren;
    const dun = TDP.dunGan(pan.siZhu.day), kong = new Set(res.liuren.xunKong), riGan = pan.siZhu.day[0];
    const R = String(res.quYong.R || ''), Y = String(res.quYong.Y || '');
    const r5 = res.rules.find(x => x.rule === 5), dirs = new Set(((r5 && r5.secondGongs) || []).map(String));
    const chuanAt = {}; sc.chuan.forEach((z, i) => { (chuanAt[z] = chuanAt[z] || []).push('初中末'[i] + '传'); });
    const keUp = new Set(sc.ke.map(k => k.shang));
    const CJ = window.ChuanRenChaiJie;
    let ws = {}; try { ws = WS.analyze(pan).gongs; } catch (e) { ws = {}; }
    let html = `<div class="panel" id="jiuGongXiangJie"><h3>九宫详解 <span class="muted" style="font-weight:normal;">点盘上任一宫可跳到这里</span></h3><div class="gong-details">`;
    for (let i = 1; i <= 9; i++) {
      const g = String(i), d = ja[i] || {};
      const roles = (g === R ? '<span class="cr-role me">我</span>' : '') + (g === Y ? '<span class="cr-role shi">事</span>' : '') + (dirs.has(g) ? '<span class="cr-role dir">向</span>' : '');
      html += `<div class="xj-gong" id="xj-g${i}"><div><b>${roles}${i}-${esc(d.gongName || GONG_LABEL(i))}</b> <span class="muted">${esc(d.direction || '')}</span> · ${esc(d.jiXiongText || '')}`
        + `${d.isYongShen ? ' <b style="color:#3c763d;">【用神·' + esc(d.yongShenName) + '】</b>' : ''}${d.keYing ? '[' + esc(d.keYing.name) + ']' : ''}${d.menPo ? ' [门迫]' : ''}${d.kongWang ? ' [空亡]' : ''}${d.yiMa ? ' [驿马]' : ''}`
        + `${CJ && ws[g] ? `　力量 <span class="cj-lv lv-${CJ.level(ws[g].power)}">${CJ.level(ws[g].power)}</span>` : ''}`
        + `<br><span class="muted">${esc(CJ ? CJ.tidy(d) : d.explain || '')}${CJ && ws[g] ? `<br>强弱由来：${esc(CJ.whyPower(ws[g]))}` : ''}</span></div>`;
      for (const di of (TDP.GONG_ZHI[i] || [])) {
        const t = ln.tianOver(di), j = ln.jiangOf(t), x = XY.read(j, t, riGan);
        const marks = [...(chuanAt[t] || []), keUp.has(t) ? '入课' : '', kong.has(t) ? '六壬旬空' : ''].filter(Boolean);
        html += `<div class="xj-lr"><span class="muted">六壬·${di}位</span> 上${t}·<span class="${TDP.JI_JIANG.has(j) ? 'ji' : 'xiong'}">${j}</span>·${dun[t] || '○'}`
          + `（${x.liuQin}）${marks.length ? ' <span class="xj-mark">' + marks.join('·') + '</span>' : ''}：${esc(x.text)}${x.fromBase ? '<span class="muted">（书未载此组合，取本义）</span>' : ''}</div>`;
      }
      if (!(TDP.GONG_ZHI[i] || []).length) html += `<div class="xj-lr muted">六壬·中五无支</div>`;
      html += `</div>`;
    }
    return html + `</div><p class="muted" style="margin:6px 0 0;">奇门一行为引擎解断（同 Qimen-pwa）。六壬一行：本宫地盘支上所加天盘支·天将·遁干，括号内为该支对日干的六亲；
      象义取 ${esc(XY.SOURCE)}，书中原则「以十二神与六亲的结合为准」。我＝我宫，事＝事宫，向＝规则 5 第二方位。</p></div>`;
  }

  /* ---------- 逐条「问」：请 AI 结合本盘讲这一条（web/ai.js explainLine） ---------- */
  let _askLines = [];
  async function askLine(btn) {
    const li = btn.closest('li');
    const old = li.querySelector(':scope > .tl-askbox');
    if (old && !btn.disabled) { old.remove(); btn.classList.remove('tl-on'); return; }
    const AI = window.ChuanRenAI, ctx = window._chuanrenCtx;
    const box = document.createElement('div');
    box.className = 'tl-askbox';
    li.appendChild(box);
    btn.classList.add('tl-on');
    if (!AI || !AI.explainLine || typeof LLM === 'undefined') { box.textContent = 'AI 模块未载入，请先在「AI 解读」里设好模型。'; return; }
    if (!ctx) { box.textContent = '请先排盘。'; return; }
    btn.disabled = true;
    box.textContent = 'AI 讲解中…';
    try {
      const t = await AI.explainLine(ctx, _askLines[+btn.dataset.ask], (full) => { box.textContent = full || 'AI 讲解中…'; });
      box.textContent = t || '（无内容）';
      box.insertAdjacentHTML('beforeend', '<div class="muted tl-askfoot">AI 讲解，供学习参考；术语原文以白话卡所注书页为准。</div>');
    } catch (e) { box.textContent = '失败：' + e.message + '（可在「AI 解读」里检查模型设置）'; }
    finally { btn.disabled = false; }
  }

  /* ---------- 复盘心得（单案）：六壬盘象相近、已复盘的旧案例（core/liuren/xinde.js） ---------- */
  const HOW_LABEL = { overrated: '当时高估了', underrated: '当时低估了', missed: '当时漏看了', misread: '当时读错了' };
  // 奇门条目：g1–g9 为宫，其余照复盘所用代号
  const QM_ITEM = { yong: '用神', kw: '奇门空亡', ma: '马星', wx: '五行推理', zt: '值符值使', r1: '规则 1', r2: '规则 2', r3: '规则 3', r4: '规则 4', r5: '规则 5', r6: '规则 6' };
  const ITEM_LABEL = (id) => (/^g[1-9]$/.test(id) ? GONG_LABEL(id.slice(1)) + '宫' : QM_ITEM[id]) || ({ xk: '六壬旬空', gui: '贵人', sc: '三传', ke: '四课', r7: '规则 7 应期', r8: '规则 8 类神', r9: '规则 9 贵人互参', r10: '规则 10 我彼双读' }[id]
    || (/^tl-/.test(id) ? '六壬推理·' + ({ keti: '课体', xianfeng: '先锋门', zhishi: '直事门', waishi: '外事门', neishi: '内事门', fadian: '发端门（初传）', yiyi: '移易门（中传）', guiji: '归计门（末传）', bianti: '变体门（年命）', de: '德', zhuanxiang: '占类专项', yingqi: '应期', he: '合看' }[id.slice(3)] || id.slice(3)) : id));
  let _xdSeq = 0;
  // 旧案例的奇门盘象：照存档的起盘时间重排转盘（与起盘同一组选项），四柱与存档相符才用；按案例 id 缓存
  const _qmCache = new Map();
  function recQm(rec) {
    if (_qmCache.has(rec.id)) return _qmCache.get(rec.id);
    let f = null;
    try {
      const inp = rec.input || {}, sz = (rec.chart && rec.chart.siZhu) || {};
      if (inp.school === 'zhuanpan' && inp.date) {
        const c = QM.qimen.calculate(new Date(String(inp.date).replace(' ', 'T')), { type: '四柱', method: '时家', purpose: inp.ui || '综合', location: '默认位置' });
        if (c.siZhu && c.siZhu.day === sz.day && c.siZhu.time === sz.time) f = XD.qmFeatures({ chart: c, ws: WS.analyze(c), Y: (rec.quYong || {}).Y, school: 'zhuanpan' });
      }
    } catch (e) { f = null; }
    _qmCache.set(rec.id, f);
    return f;
  }
  async function renderXinDe(pan, res) {
    const host = $('xindePanel');
    if (!host) return;
    const seq = ++_xdSeq;
    host.innerHTML = '';
    if (!XD || !window.ChuanRenCases || !window.ChuanRenCases.list) return;
    let recs;
    try { recs = await window.ChuanRenCases.list(); } catch (e) { return; }
    if (seq !== _xdSeq) return;   // 期间又排了新盘
    const reviewed = recs.filter((c) => c.review && c.review.lesson);
    if (!reviewed.length) return;
    const cur = XD.features({ riZhu: pan.siZhu.day, yueJiang: res.yueJiang.yueJiang, shiZhi: pan.siZhu.time[1],
      xunKong: res.liuren.xunKong, ui: res.uiName || (window._chuanrenCtx || {}).ui, gui: !!((res.rules || []).find((x) => x.rule === 7) || {}).gui });
    const qm = XD.qmFeatures ? XD.qmFeatures({ chart: pan, ws: WS.analyze(pan), Y: res.quYong && res.quYong.Y, school: res.school }) : [];
    const hits = XD.match(cur, reviewed, { qm, qmOf: recQm });
    const VL = (window.ChuanRenCasebook && window.ChuanRenCasebook.VERDICT_LABEL) || {};
    const body = hits.length ? hits.map((h) => {
      const c = h.rec, f = c.feedback || {};
      const ns = [...(h.layers.includes('奇门') ? h.qmNotes || [] : []), ...(h.layers.includes('六壬') ? h.notes : [])];
      const notes = ns.map((n) => `<li>${esc(HOW_LABEL[n.how] || n.how)}「${esc(ITEM_LABEL(n.itemId))}」：${esc(n.why)}</li>`).join('');
      return `<div class="xd-item"><div><b>${esc(String(c.question || '').replace(/\s+/g, ' ').slice(0, 60))}</b>
        <span class="muted">${esc(String(c.input.date || '').slice(0, 10))} · ${esc(c.input.ui || '')}${f.verdict ? ' · ' + esc(VL[f.verdict] || f.verdict) : ''}</span></div>
        <div class="xd-shared"><b class="xd-layer">${h.layers.join('、')}相近</b> ${h.shared.map((s) => `<span class="tag">${esc(s)}</span>`).join('')}</div>
        <div>复盘心得：${esc(c.review.lesson)}</div>
        ${notes ? `<ul class="xd-notes">${notes}</ul>` : ''}
        <a href="#caseBody" class="xd-open" data-id="${esc(c.id)}">打开这个案例</a></div>`;
    }).join('') : `<p class="muted">案例本里 ${reviewed.length} 个已复盘的案例，暂无与本盘奇门或六壬盘象相近的。</p>`;
    host.innerHTML = `<div class="panel"><h3>复盘心得 <span class="exp-badge">单案·未经检验</span></h3>
      <p class="muted" style="margin:0 0 6px;">从已做过 AI 复盘的旧案例里，分奇门、六壬两层找盘象相近的，把当时的复盘心得列出来。
      奇门层：同盘（同局同时辰）、同局、值符值使、用神宫的门星神与干加干、用神宫空亡入墓门迫击刑、伏吟反吟（旧案例照起盘时间重排转盘）。
      六壬层：同占类、课体、初传末传落空、初传天将六亲、干上神对日干、贵人冲空。
      这些都是单个案例的事后总结，不是规则；同样的盘象下次未必同样应。</p>${body}</div>`;
    foldPanels(host);
    host.querySelectorAll('.xd-open').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); window.ChuanRenCases.openCase(a.dataset.id); }));
  }

  /** 术语白话卡：原文（书页）／白话（本 app 转述）／对照奇门（本 app 取法） */
  function cardHtml(t) {
    return `<div class="tl-card" data-card="${t.id}"><b>${esc(t.title)}</b>
      <div><span class="tl-lab">白话</span>${esc(t.bai)}</div>
      <div class="tl-yuan"><span class="tl-lab">原文</span>「${esc(t.yuan)}」<span class="tl-src">${esc(t.src)}</span></div>
      ${t.qm ? `<div class="tl-qm"><span class="tl-lab">对照奇门</span>${esc(t.qm)} <span class="tl-src">本 app 取法</span></div>` : ''}</div>`;
  }

  /** 六壬推理：照《探原》论断篇八门逐项讲（伍剑虹书作参照）；只显示，不投票，不进规则账本 */
  function tuiliPanel(pan, res) {
    if (!TL || !res.sanChuan) return '';
    const r = TL.analyze({ sc: res.sanChuan, riZhu: pan.siZhu.day, yueZhi: String(pan.siZhu.month || '')[1],
      taiSui: String(pan.siZhu.year || '')[1], xunKong: res.liuren.xunKong, nianMing: res.nianMing || '', xingNian: res.xingNian || '', domain: res.domain || '' });
    const gl = (h) => h.replace(/奇门(\d)宫/g, (m, g) => `<a href="#xj-g${g}" class="tl-gong" data-gong="${g}">奇门${g}宫</a>`);
    // 术语点开看白话（core/liuren/cidian.js）
    const rich = (t) => {
      if (!CD) return gl(esc(t));
      let out = '', pos = 0;
      for (const h of CD.find(t)) {
        if (h.at < pos) continue;
        out += gl(esc(t.slice(pos, h.at))) + `<span class="tl-term" data-term="${h.id}" role="button" tabindex="0">${esc(t.slice(h.at, h.at + h.len))}</span>`;
        pos = h.at + h.len;
      }
      return out + gl(esc(t.slice(pos)));
    };
    _askLines = [];
    const item = (it) => {
      const n = _askLines.push(it.text + (it.own ? '〔本 app 取法〕' : it.src ? `〔${it.src}〕` : '')) - 1;
      return `<li${it.own ? ' class="tl-own"' : ''}>${rich(it.text)}${it.src ? ` <span class="tl-src">${esc(it.src)}</span>` : ''}${it.own ? ' <span class="tl-src">本 app 取法</span>' : ''} <button type="button" class="tl-ask" data-ask="${n}" title="请 AI 结合这张盘讲解这一条">问</button></li>`;
    };
    const stepTitle = (st) => `<b>${esc(st.title)}</b>${CD && CD.STEP_TERM[st.key] ? ` <span class="tl-term tl-q" data-term="${CD.STEP_TERM[st.key]}" role="button" tabindex="0" title="这一门看什么">？</span>` : ''}`;
    // 各门默认收起，标出条数；「先看这几条」常开
    const steps = r.steps.map((st) => `<details class="tl-step" data-step="${esc(st.key)}"><summary>${stepTitle(st)} <span class="muted tl-n">${st.items.length} 条</span></summary><ul>${st.items.map(item).join('')}</ul></details>`).join('');
    const r7 = (res.rules || []).find((x) => x.rule === 7);
    const r7picks = r7 && Array.isArray(r7.picks) && r7.picks.length ? r7.picks.join('、') : '';
    const focus = (r.focus || []).map(item).join('') + (r7picks ? item({ text: `规则 7 所取应期之支：${r7picks}（含贵人冲空，〔用户所定〕）。`, src: '', own: false }) : '');
    const cidian = CD ? `<details class="tl-cidian"><summary>六壬术语白话表（${CD.TERMS.length} 条）</summary>${CD.TERMS.map((t) => cardHtml(t)).join('')}</details>` : '';
    return `<div class="panel" id="tuiliPanel"><h3>六壬推理 <span class="exp-badge">只显示·不投票</span></h3>
      <div class="tl-focus"><b>先看这几条</b> <span class="muted">照《探原》所言轻重；只指出从哪里看起，不给吉凶。带虚线的词可点开看白话；每句末的「问」请 AI 结合本盘讲这一条。</span><ul>${focus}</ul></div>
      ${steps}
      <details class="tl-step tl-he"><summary><b>合看</b> <span class="muted tl-n">${r.heKan.length} 条</span></summary><ul>${r.heKan.map(item).join('')}</ul></details>
      <p class="muted" style="margin:6px 0 0;">${esc(r.caution.text)}（${esc(r.caution.src)}）<br>
        出处：${esc(r.source)}。「探原 N」＝《大六壬探原》书页，「伍书 N」＝伍剑虹书页（参照），均为页脚页码。「本 app 取法」＝书中无逐字规定、本 app 自定，可改。点「奇门N宫」跳到九宫详解。</p>
      ${cidian}</div>`;
  }

  /** 四课三传（版式同六壬书：四课右起第一课，上行天将、中行上神、下行下神） */
  function sanChuanPanel(pan, res) {
    const sc = res.sanChuan;
    if (!sc) return '';
    const ln = sc.liuren, dun = TDP.dunGan(pan.siZhu.day), kong = new Set(res.liuren.xunKong);
    const jx = (z) => { const j = ln.jiangOf(z); return `<span class="${TDP.JI_JIANG.has(j) ? 'ji' : 'xiong'}">${JIANG_SHORT[j]}</span>`; };
    const ke = sc.ke.slice().reverse();   // 第四课在左，第一课在右
    const keHtml = `<table class="ke-table"><tr>${ke.map(k => `<td>${jx(k.shang)}</td>`).join('')}</tr>
      <tr>${ke.map(k => `<td class="ke-up">${k.shang}</td>`).join('')}</tr>
      <tr>${ke.map(k => `<td class="ke-down">${k.xia}</td>`).join('')}</tr>
      <tr class="muted">${ke.map(k => `<td>第${'一二三四'[k.n - 1]}课</td>`).join('')}</tr></table>`;
    const chHtml = `<table class="chuan-table">${sc.chuan.map((z, i) => `<tr><td class="muted">${'初中末'[i]}传</td>
      <td>${dun[z] || '<span class="muted">○</span>'}</td><td class="ke-up">${z}${kong.has(z) ? '<sup class="kong-mark">空</sup>' : ''}</td><td>${jx(z)}</td>
      <td class="muted">临${ln.diUnder(z)}·${GONG_LABEL(TDP.ZHI_GONG[ln.diUnder(z)])}</td></tr>`).join('')}</table>`;
    return `<div class="panel"><h3>四课三传 <span class="exp-badge">${esc(sc.name)}${sc.keTi && sc.keTi !== sc.name ? '·' + esc(sc.keTi) : ''}</span></h3>
      <div class="sc-wrap">${chHtml}${keHtml}</div>
      <p class="muted" style="margin:6px 0 0;">${esc(sc.why)}。<span class="exp-badge">三传取法据《探原》</span>（袁树珊《大六壬探原》，720 课逐课核对）；
        「临」＝该支加在地盘何位、属奇门何宫。空＝六壬日旬空，○＝旬空无遁干。</p>
      ${sc.flags.length ? `<p class="muted" style="margin:4px 0 0;color:#8a6d3b;">${sc.flags.map(esc).join('；')}</p>` : ''}</div>`;
  }


  /* ---------- 书中同课案例 ---------- */
  function bookCaseHtml(c, lv, open) {
    const title = (BOOK && BOOK._books && BOOK._books[c.book]) || c.book;
    const short = c.book === 'wang' ? '王雷之' : c.book === 'wu' ? '伍剑虹' : c.book === 'yuan' ? '袁树珊' : c.book;
    const jiang = c.yueJiang ? `${c.yueJiang}将${c.yueJiangDerived ? '<span class="muted">(推)</span>' : ''}` : '';
    const shi = c.shiZhi ? `${c.shiZhi}时` : '';
    const chuan = c.chuanBook || c.chuanEngine;
    const lvTag = lv ? `<span class="bk-lv ${lv.key}">${lv.label}</span>` : '';
    const notes = [];
    if (c.flags.includes('活动时')) notes.push('日柱与书记公历日不同，当为活动时（抽签取干支）');
    if (c.flags.includes('书中三传与本 app 不同')) notes.push(`本 app 起得 ${c.chuanEngine}（${c.keTiEngine}）`);
    if (c.bookNote) notes.push(c.bookNote);
    return `<details class="bk-case"${open ? ' open' : ''}><summary>${lvTag}<b>${esc(c.q)}</b>
        <span class="bk-meta">　${esc(short)} ${esc(c.id.replace(/^[^-]+-/, '例'))}·p${esc(c.page)}${c.cat ? '·' + esc(c.cat) : ''}</span></summary>
      <div class="bk-meta">${esc(c.riZhu)}日 ${jiang}${shi}${c.zhouYe ? '（' + esc(c.zhouYe) + '）' : ''}　三传 ${esc(chuan)}${c.keTiBook ? '　' + esc(c.keTiBook) : ''}${c.keTiTanyuan && c.keTiTanyuan !== c.keTiBook ? '<span class="muted">（《探原》课名 ' + esc(c.keTiTanyuan) + '）</span>' : ''}
        ${c.date ? '　' + esc(c.date) : ''}${c.ganzhiNote ? '　' + esc(c.ganzhiNote) : ''}${c.src ? '　出自' + esc(c.src) : ''}</div>
      ${c.read ? `<div><b>断</b> ${esc(c.read)}</div>` : ''}
      ${c.out ? `<div><b>验</b> ${esc(c.out)}</div>` : ''}
      ${notes.length ? `<div class="bk-flag">${notes.map(esc).join('；')}</div>` : ''}
      <div class="muted">${esc(title)}（摘要，非原文）</div></details>`;
  }

  function renderBookMatches(pan, res) {
    const box = $('bookCases');
    if (!box) return;
    if (!BOOK) { box.innerHTML = '<div class="panel"><h3>书中同课案例</h3><p class="muted">案例库载入中…</p></div>'; return; }
    const cur = { riZhu: pan.siZhu.day, yueJiang: res.yueJiang.yueJiang, shiZhi: pan.siZhu.time[1], chuan: res.sanChuan && res.sanChuan.chuan };
    const m = CM.match(BOOK.cases, cur);
    let html = `<div class="panel"><h3>书中同课案例 <span class="exp-badge">${m.total ? m.total + ' 例' : '无'}</span></h3>`;
    if (!m.total) {
      html += `<p class="muted" style="margin:0;">书中 ${BOOK.cases.length} 例中，没有与本课（${esc(cur.riZhu)}日 ${esc(cur.yueJiang)}将${esc(cur.shiZhi)}时，三传 ${esc((cur.chuan || []).join(''))}）同课或同三传的案例。</p>`;
    }
    for (const lv of CM.LEVELS) {
      const list = m[lv.key];
      if (!list.length) continue;
      html += `<div class="muted" style="margin-top:6px;">${lv.label}：${esc(lv.note)}</div>`;
      html += list.map(c => bookCaseHtml(c, lv, lv.key !== 'tongChuan')).join('');
    }
    html += `<details id="bkBrowse" style="margin-top:8px;"><summary>浏览全部书中案例（${BOOK.cases.length} 例）</summary>
      <input id="bkSearch" class="bk-search" placeholder="搜问事、日柱、三传、课体…"><div id="bkAll"></div></details>
      <p class="muted" style="margin:6px 0 0;">${Object.values(BOOK._books || {}).map(esc).join('、')}。盘式照书录入，问事、断法、应验是摘要，注明页码，请以原书为准。
      同课＝日柱与天地盘相同，四课三传全同；同三传＝三传相同而日柱不同。</p></div>`;
    box.innerHTML = html;
    foldPanels(box);
    const all = $('bkAll'), q = $('bkSearch');
    const draw = () => {
      const k = (q.value || '').trim();
      const hit = BOOK.cases.filter(c => !k || [c.q, c.read, c.out, c.riZhu, c.chuanBook, c.chuanEngine, c.keTiBook, c.cat, c.id].join(' ').includes(k));
      const g = CM.byCategory(hit);
      all.innerHTML = Object.keys(g).map(cat => `<div class="muted" style="margin-top:6px;">${esc(cat)}（${g[cat].length}）</div>` + g[cat].map(c => bookCaseHtml(c, null, false)).join('')).join('') || '<p class="muted">没有符合的案例。</p>';
    };
    q.addEventListener('input', draw);
    $('bkBrowse').addEventListener('toggle', function once() { draw(); }, { once: true });
  }

  const YSRC = { engine: '（事宫取 AI 解读【用神落宫】中第一个在盘者）', domain: '（引擎无此占类，按占类表取）',
    'wuxing-v1': '（照五行推理 v1）', shigan: '（无专一用神，取时干）' };
  /* ---------- 版面收拢：长面板可收起；各面板展开与否记在本机（localStorage，读写失败就用默认） ---------- */
  const FOLD = [   // [标题开头, 键, 默认展开]
    ['本盘拆解', 'chaijie', true], ['六壬层', 'lr', true], ['四课三传', 'ke', true], ['六壬推理', 'tuili', true], ['书中同课案例', 'book', false],
    ['分析与建议', 'fx', true], ['格局', 'geju', true], ['九宫详解', 'jiugong', false], ['穿壬规则', 'rules', true], ['复盘心得', 'xinde', false],
  ];
  const FOLD_KEY = 'chuanren.fold.v1';
  const foldState = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const foldSave = (k, open) => { try { const s = foldState(); s[k] = open; localStorage.setItem(FOLD_KEY, JSON.stringify(s)); } catch (e) { /* 存不了就算了 */ } };
  /** 把 root 下直属的 .panel（有 h3 标题的）换成可收起的 details，id、class 原样保留 */
  function foldPanels(root) {
    if (!root) return;
    const st = foldState();
    root.querySelectorAll(':scope > .panel, :scope > div > .panel').forEach((el) => {
      if (el.tagName === 'DETAILS') return;
      const h = el.querySelector(':scope > h3');
      if (!h) return;
      const f = FOLD.find(([t]) => h.textContent.trim().startsWith(t));
      if (!f) return;
      const d = document.createElement('details');
      for (const at of el.attributes) d.setAttribute(at.name, at.value);
      d.classList.add('fold');
      d.dataset.fold = f[1];
      const sum = document.createElement('summary');
      sum.appendChild(h);
      d.appendChild(sum);
      while (el.firstChild) d.appendChild(el.firstChild);
      d.open = f[1] in st ? !!st[f[1]] : f[2];
      d.addEventListener('toggle', () => foldSave(f[1], d.open));
      el.replaceWith(d);
    });
  }
  /** 跳到某处：沿途收起的 details 先展开 */
  function jumpTo(t, block) {
    for (let e = t; e; e = e.parentElement) if (e.tagName === 'DETAILS' && !e.open) e.open = true;
    if (t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: block || 'start' });
  }

  function renderChuanRen(pan, res) {
    const R = String(res.quYong.R || ''), Y = String(res.quYong.Y || '');
    const yj = res.yueJiang, L = res.liuren;

    let html = chaiJiePanel(pan, res) + `<div class="panel" id="lrPanel"><h3>六壬层 <span class="exp-badge">实验</span></h3>
      <div style="font-size:13px;line-height:1.8;">
        <b>月将</b> ${esc(yj.yueJiang)}（${esc(yj.zhongQi || '')}后${yj.since ? '，自 ' + esc(yj.since) : ''}）
        <span class="muted">月将切换规则${esc(yj.status)}</span><br>
        <b>占时</b> ${esc(pan.siZhu.time[1])}　<b>${esc(L.zhouYe)}贵</b> ${esc(L.guiRen)} 加地盘 ${esc(L.guiRenOverDi)}，${L.shun ? '顺' : '逆'}行
        　<b>六壬日旬空</b> ${esc(L.xunKong.join(''))}<br>
        <b>取用</b> 我＝${esc(res.quYong.rLabel)}${R ? GONG_LABEL(R) : '（未定）'}　事＝${esc(res.quYong.yName || '')}宫${Y ? GONG_LABEL(Y) : '（未定）'}
        <span class="muted">${esc(YSRC[res.quYong.ySource] || '')}</span>
        ${res.nianMingAuto ? `<br><span class="muted">终身局按出生时间起盘，年命自动取本盘年柱 ${esc(res.nianMingAuto)}。</span>` : ''}
        ${school === 'feipan' && !R ? `<br><b style="color:#a94442">飞盘以年命宫为「我」：未填年命，规则 2、3、6、10 弃权。</b><span class="muted">请在上方选年命。</span>` : ''}
      </div></div>`;

    html += sanChuanPanel(pan, res);
    html += tuiliPanel(pan, res);
    html += '<div id="bookCases"></div>';
    html += qimenAnalysisPanels(pan, res);
    html += jiuGongPanel(pan, res);

    html += `<div class="panel" id="rulesPanel"><h3>穿壬规则 <span class="exp-badge">未检验</span></h3>
      <table class="rule-table"><thead><tr><th>规则</th><th>票</th><th>依据</th></tr></thead><tbody>`;
    for (const r of res.rules) {
      const why = `${ruleDetail(r)}${r.reason ? `<div class="muted">${esc(r.reason)}</div>` : ''}`;
      const es = window.ChuanRenEvalStatus ? window.ChuanRenEvalStatus.statusOf(r.rule) : '';
      const esTag = es ? ` <span class="es-tag es-${es === '停止' ? 'stop' : es === '通过' ? 'pass' : 'go'}" title="评估（${window.ChuanRenEvalStatus.evalAt ? window.ChuanRenEvalStatus.evalAt(r.rule) : window.ChuanRenEvalStatus.EVAL1.at}）">${es}</span>` : '';
      html += `<tr${es === '停止' ? ' class="es-stopped"' : ''}><td>${r.rule}　${RULE_NAME[r.rule]}${esTag}</td><td>${voteHtml(r)}</td><td>${why ? `<details class="rule-why"><summary>看依据</summary>${why}</details>` : ''}</td></tr>`;
    }
    html += `</tbody></table>
      <p class="muted" style="margin:6px 0 0;">自创实验流派（appliesTo: ${esc(res.appliesTo)}）。+1／−1 只是关系分值，不等于吉或成功；
      各规则分开计票、不相加，冲突原样保留。
      第一次评估（${window.ChuanRenEvalStatus ? window.ChuanRenEvalStatus.EVAL1.at : ''}）判「停止」的规则照算照记账，但不再送进 AI 解读；规则 7 应期另于 ${window.ChuanRenEvalStatus && window.ChuanRenEvalStatus.EVAL_R7 ? window.ChuanRenEvalStatus.EVAL_R7.at : ''} 评估，判停止，同样处置。规则 3、4 依第二层三传（取法据《探原》）。
      规则 7–10 为 v2：奇门、六壬两边同向才投票，相反记「混」。</p></div>`;
    $('chuanren').innerHTML = html;
    foldPanels($('chuanren'));
    // 本盘拆解、六壬推理里的宫名：跳到九宫详解并闪一下
    $('chuanren').querySelectorAll('.tl-gong').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const t = document.getElementById('xj-g' + a.dataset.gong);
      if (t) { jumpTo(t, 'center'); t.classList.add('xj-hit'); setTimeout(() => t.classList.remove('xj-hit'), 1200); }
    }));
    // 术语：点开／再点收起，卡片插在该句下面
    const toggleTerm = (el) => {
      const host = el.closest('li') || el.closest('.tl-step') || el.parentNode;
      const old = host.querySelector(':scope > .tl-card[data-card="' + el.dataset.term + '"]');
      if (old) { old.remove(); el.classList.remove('tl-on'); return; }
      const t = CD && CD.BY_ID[el.dataset.term];
      if (!t) return;
      host.insertAdjacentHTML('beforeend', cardHtml(t));
      el.classList.add('tl-on');
    };
    $('chuanren').querySelectorAll('#tuiliPanel .tl-ask').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); askLine(b); }));
    renderXinDe(pan, res);
    $('chuanren').querySelectorAll('#tuiliPanel .tl-term').forEach((el) => {
      el.addEventListener('click', (e) => { e.preventDefault(); toggleTerm(el); });
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleTerm(el); } });
    });
    renderBookMatches(pan, res);
  }

  function renderBasicInfo(pan) {
    const bi = pan.basicInfo || {}, sz = pan.siZhu || {};
    const zfGong = pan.zhiFuLuoGong || pan.zhiFuGong;
    $('basicInfo').style.display = 'block';
    $('basicInfo').innerHTML = [
      `<span class="item"><b>公历</b> ${esc(bi.date)}</span>`,
      `<span class="item"><b>四柱</b> ${esc(sz.year)} ${esc(sz.month)} ${esc(sz.day)} ${esc(sz.time)}</span>`,
      `<span class="item"><b>局</b> ${esc(pan.juShu && pan.juShu.fullName)}</span>`,
      `<span class="item"><b>旬首</b> ${esc(pan.xunShou || pan.xunShouYi)}</span>`,
      `<span class="item"><b>值符</b> ${esc(pan.zhiFuXing)}(${esc(zfGong)}宫)</span>`,
      `<span class="item"><b>值使</b> ${esc(pan.zhiShiMen)}(${esc(pan.zhiShiGong)}宫)</span>`
    ].join('');
  }

  /** 下方的 AI 解读若不是这一盘、这一问句的，标灰并提示重解（存案例时也不会收它） */
  function markAIStale() {
    const box = $('aiAnswer'), last = window._lastAI;
    if (!box || box.style.display === 'none' || !last) return;
    const q = ($('aiQuestion').value || '').trim();
    const stale = last.ctx !== window._chuanrenCtx || last.question !== q;
    box.classList.toggle('ai-stale', stale);
    for (const id of ['aiLrAnswer', 'aiCmp']) { const el = $(id); if (el) el.classList.toggle('ai-stale', stale); }
    if (stale) $('aiStatus').textContent = last.ctx !== window._chuanrenCtx
      ? '⚠ 盘已重排，下方是上一盘的解读，请重新按「AI 解读此盘」'
      : '⚠ 问句已改，下方是旧问句的解读，请重新按「AI 解读此盘」';
    else if (/^⚠ (盘已重排|问句已改)/.test($('aiStatus').textContent)) $('aiStatus').textContent = '完成';
  }

  /* ---------- 排盘 ---------- */
  // 从案例本载入的那一盘（loadCase 期间为真）；之后用户自己再排盘，就不再算是那一例
  let _loading = false, _loaded = null;
  function cast() {
    if (!_loading && _loaded) { _loaded = null; $('loadedNote').hidden = true; }
    $('secNav').hidden = false;
    updateMoreSum();
    const date = getDate(), juShu = getJuShuOverride();
    const dom = resolveDomain(), ui = dom.ui;
    lastDomainUi = ui;
    renderDomainTag(dom);
    markUnsupportedDomains();
    // 终身局按出生年月日时起盘：命主之年命即本盘年柱，没选年命时自动取（同奇门 app Phase 42 effectiveNianMing）
    const nmPicked = $('inNianMing').value;
    let nianMing = nmPicked;
    const opts = school === 'feipan'
      ? { method: '时家', purpose: ui }
      : { type: '四柱', method: '时家', purpose: ui, location: '默认位置' };   // 同 Qimen-pwa：引擎按占类取用神
    if (juShu) opts.juShu = juShu;
    const pan = school === 'feipan' ? QM.feipanQimen.calculate(date, opts) : QM.qimen.calculate(date, opts);
    if (pan.error) { $('chuanren').innerHTML = `<div class="panel">排盘出错：${esc(pan.message)}</div>`; return; }
    if (!pan.jiuGongAnalysis) pan.jiuGongAnalysis = {};
    renderBasicInfo(pan);

    if (!nianMing && ui === '终身局' && pan.siZhu && pan.siZhu.year) nianMing = pan.siZhu.year;

    // 取用（v2.2）：事宫＝AI 解读【用神落宫】里第一个落在盘上的用神（Qimen-pwa YongShen.pickMain，两派同一取法）；
    // 引擎无此占类（终身局、异梦）取占类表 primary；都没有则照五行推理 v1（时干）。飞盘三乙四宫亦取自同一 context。
    const sk = schoolKey(), ec = engineCategoryOf(ui, sk), nmGan = nianMingGanForEngine(nianMing);
    const builder = sk === 'feipan' ? QM.feipanPredict : QM.zhuanpanPredict;
    let ctx = {};
    try { ctx = (builder.buildPrompt(pan, '', { category: ec, fallbackCategory: ec, nianMingGan: nmGan }) || {}).context || {}; } catch (e) { ctx = {}; }
    let yong = null, selfless = false;
    if (YS && YS.isLoaded && YS.isLoaded() && YS.pickMain) {
      try { yong = YS.pickMain(YS.resolve({ domain: ui, chart: pan, options: { engineYong: ctx.yong, school: sk, nianMingGan: nmGan } })); } catch (e) { yong = null; }
      const dd = YS.getDomain(domainKeyOf(ui));
      selfless = !!(dd && dd.yongshen && Array.isArray(dd.yongshen.self) && !dd.yongshen.self.length);
    } else {
      const loc = ((ctx.yong && ctx.yong.located) || []).find((x) => x && x.gong);
      if (loc) yong = { name: loc.name, gong: loc.gong, source: 'engine' };
    }
    let feipan = null;
    if (sk === 'feipan') {
      feipan = { nianMingGong: ctx.sanyi && ctx.sanyi.nianMingGong, shiGanGong: ctx.sanyi && ctx.sanyi.shiGanGong,
        yongGong: yong && yong.gong, yongName: yong && yong.name };
    }
    try {
      const ws = WS.analyze(pan);
      const res = RULES.evaluate({ chart: pan, wangshuai: ws, domain: domainKeyOf(ui), date, feipan, nianMing,
        yong: sk === 'zhuanpan' && yong ? { gong: yong.gong, name: yong.name, source: yong.source } : null, selfless });
      res.yongPick = yong;
      res.nianMing = nianMing;
      res.nianMingAuto = nianMing !== nmPicked ? nianMing : '';
      res.domain = domainKeyOf(ui);
      res.uiName = ui;
      // 行年（《探原》凡例）：性别＋虚岁；虚岁＝起课年柱减本命年柱（六十甲子）加一，勾选「61 岁以上」再加六十
      res.xingBie = $('inXingBie').value;
      res.xuSui = nianMing && nianMing.length === 2 ? TL.xuSui(pan.siZhu.year, nianMing, $('inOver60').checked) : 0;
      res.xingNian = res.xuSui ? TL.xingNian(res.xingBie, res.xuSui) : '';
      $('xnHint').textContent = res.xingNian ? `虚岁 ${res.xuSui}，行年 ${res.xingNian}` : res.xingBie ? '须选年命（含年支）才算得出岁数' : '';
      renderBoard(pan, res);
      renderChuanRen(pan, res);
      window._chuanren = res;
      // 供 AI 解读（web/ai.js）取用：同一张盘、同一份穿壬结果，不重算
      // 影子追踪 v2（docs/SHADOW-liuren-v2.md）：只记账，存进案例；不进规则票、不进面板、不进 AI 提示词
      let shadow2 = null;
      try {
        shadow2 = window.LiurenShadow2 ? window.LiurenShadow2.evaluate({ school: res.school, chart: pan, ws, sc: res.sanChuan,
          riZhu: pan.siZhu.day, xunKong: res.liuren.xunKong, Y: res.quYong && res.quYong.Y, domain: res.domain,
          yueZhi: String(pan.siZhu.month || '')[1], taiSui: String(pan.siZhu.year || '')[1] }) : null;
      } catch (e) { console.warn('[影子 v2] 算不出：', e.message); }
      // 影子追踪 v3（docs/SHADOW-v3.md）：失物空亡伏吟、健康芮虎；同样只记账
      let shadow3 = null;
      try {
        const c1z = res.sanChuan && res.sanChuan.chuan[0], c1j = c1z ? res.sanChuan.liuren.jiangOf(c1z) : '';
        const c1 = c1z ? { zhi: c1z, jiang: c1j, liuQin: XY.read(c1j, c1z, pan.siZhu.day[0]).liuQin } : null;
        shadow3 = window.ChuanRenShadow3 ? window.ChuanRenShadow3.evaluate({ school: res.school, chart: pan, ws, Y: res.quYong && res.quYong.Y, domain: res.domain, c1 }) : null;
      } catch (e) { console.warn('[影子 v3] 算不出：', e.message); }
      window._chuanrenCtx = { pan, res, school, date, ui, domainSource: dom.source, nianMing, xingNian: res.xingNian, xingBie: res.xingBie, domain: res.domain, engineCategory: engineCategoryOf(ui, school), dateStr: `${$('inDate').value} ${$('inTime').value}` , shadow2, shadow3 };
      markAIStale();
    } catch (e) {
      renderBoard(pan, null);
      $('chuanren').innerHTML = `<div class="panel">穿壬层计算出错：${esc(e.message)}</div>`;
      console.error(e);
    }
  }

  /* ---------- 初始化 ---------- */
  /* 年命：先选年干（10 个），年支选填、只列与年干同阴阳的 6 个。
   * 引擎只要年干（甲年须连支，以定所遁之仪）；规则 6 要年支，未选年支则规则 6 弃权。 */
  const NM_GAN = '甲乙丙丁戊己庚辛壬癸', NM_ZHI = '子丑寅卯辰巳午未申酉戌亥';
  const JIA_DUN = { 子: '戊', 戌: '己', 申: '庚', 午: '辛', 辰: '壬', 寅: '癸' };
  function fillNianMing() {
    $('inNmGan').innerHTML = '<option value="">不提供</option>' + NM_GAN.split('').map((g) => `<option>${g}</option>`).join('');
    fillNmZhi();
  }
  function fillNmZhi() {
    const g = $('inNmGan').value, cur = $('inNmZhi').value;
    const yang = g && NM_GAN.indexOf(g) % 2 === 0;
    const zs = !g ? [] : NM_ZHI.split('').filter((z, i) => (i % 2 === 0) === yang);
    $('inNmZhi').innerHTML = `<option value="">${g === '甲' ? '年支（甲年必选）' : '年支（选填）'}</option>`
      + zs.map((z) => `<option value="${z}"${z === cur ? ' selected' : ''}>${z}${g === '甲' ? '（遁' + JIA_DUN[z] + '）' : ''}</option>`).join('');
    $('inNmZhi').disabled = !g;
  }
  /** 两个下拉 → 隐藏的 inNianMing（排盘、规则、案例都读它）。甲年未选年支：引擎定不了所遁之仪，当作不提供 */
  function syncNianMing() {
    const g = $('inNmGan').value, z = $('inNmZhi').value;
    $('inNianMing').value = !g ? '' : g === '甲' && !z ? '' : g + z;
    $('nmHint').textContent = g === '甲' && !z ? '甲年请选年支' : g && !z ? '未选年支：规则 6 弃权' : '';
  }
  /** 外部（万年历）设年命：传完整干支 */
  function setNianMing(gz) {
    $('inNmGan').value = gz ? gz[0] : '';
    fillNmZhi();
    $('inNmZhi').value = gz && gz[1] ? gz[1] : '';
    syncNianMing();
    cast();
  }
  function setNow() {
    const n = new Date(), p = (x) => String(x).padStart(2, '0');
    $('inDate').value = `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
    $('inTime').value = `${p(n.getHours())}:${p(n.getMinutes())}`;
  }
  $('schoolSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    school = b.dataset.school;
    [...$('schoolSeg').children].forEach(x => x.classList.toggle('on', x === b));
    cast();
  });
  $('viewSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    view = b.dataset.view;
    [...$('viewSeg').children].forEach(x => x.classList.toggle('on', x === b));
    cast();
  });
  $('castBtn').addEventListener('click', cast);

  /* ---------- 「更多设置」摘要：收起时也看得到局、年命、行年选了什么 ---------- */
  function updateMoreSum() {
    const el = $('moreSum');
    if (!el) return;
    const parts = [];
    const ju = $('inJuShu');
    if (ju && ju.value) parts.push(ju.options[ju.selectedIndex].text);
    const g = $('inNmGan').value, z = $('inNmZhi').value;
    if (g) parts.push('年命 ' + g + (z || ''));
    const xb = $('inXingBie').value;
    if (xb) parts.push(xb + ($('inOver60').checked ? '·61 岁以上' : ''));
    el.textContent = parts.length ? parts.join(' · ') : '局、年命、行年、万年历';
    el.style.color = parts.length ? '#3c763d' : '';
  }
  $('moreOpts').addEventListener('change', updateMoreSum);
  $('calPanel').addEventListener('click', () => setTimeout(updateMoreSum, 0));   // 万年历「设为年命」
  updateMoreSum();

  /* ---------- 分区导航：排盘后显示；点哪去哪，收起的先展开 ---------- */
  $('secNav').addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    const t = document.getElementById(a.getAttribute('href').slice(1));
    if (!t) return;
    e.preventDefault();
    jumpTo(t);
  });
  $('foldAll').addEventListener('click', () => {
    const all = [...document.querySelectorAll('details.fold, #tuiliPanel details.tl-step')];
    const open = all.some((d) => !d.open);
    all.forEach((d) => { d.open = open; });
    $('foldAll').textContent = open ? '全部收起' : '全部展开';
  });
  // 自动判定时，问句一改就重判占类；占类真变了才重排盘
  let qTimer = null;
  $('aiQuestion').addEventListener('input', () => {
    markAIStale();
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      if ($('inDomain').value) return;
      const d = resolveDomain();
      if (d.ui !== lastDomainUi) cast(); else renderDomainTag(d);
    }, 400);
  });
  $('inDomain').addEventListener('change', cast);
  $('inNmGan').addEventListener('change', () => { fillNmZhi(); syncNianMing(); cast(); });
  $('inNmZhi').addEventListener('change', () => { syncNianMing(); cast(); });
  $('inXingBie').addEventListener('change', cast);
  $('inOver60').addEventListener('change', cast);
  /**
   * 载入案例：照存档的起盘时间、派别、占类、问句、年命、性别、局重排这一盘，并显示存档的 AI 解读。
   * 规则票、六壬推理按现行规则重算（与存档时可能不同）；AI 解读是存档原文，不重新调用模型。
   * @returns { ok, same }  same＝重排出来的四柱与存档相符
   */
  function loadCase(c) {
    const inp = (c && c.input) || {};
    const m = String(inp.date || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    if (!m) return { ok: false, why: '这一例没有起盘时间' };
    _loading = true;
    try {
      school = inp.school === 'feipan' ? 'feipan' : 'zhuanpan';
      [...$('schoolSeg').children].forEach((x) => x.classList.toggle('on', x.dataset.school === school));
      $('inDate').value = m[1]; $('inTime').value = m[2];
      $('aiQuestion').value = c.question || '';
      // 占类：当时是自己选的，或现在自动判定会判成别的，就照存档选定
      $('inDomain').value = '';
      const hasOpt = [...$('inDomain').options].some((o) => o.value === inp.ui);
      if (hasOpt && (inp.domainSource === 'explicit' || resolveDomain().ui !== inp.ui)) $('inDomain').value = inp.ui;
      $('inNmGan').value = inp.nianMing ? inp.nianMing[0] : '';
      fillNmZhi();
      $('inNmZhi').value = inp.nianMing && inp.nianMing[1] ? inp.nianMing[1] : '';
      syncNianMing();
      $('inXingBie').value = inp.xingBie || '';
      $('inOver60').checked = false;
      // 局：存档的局名带「自定义」的，当时是手选的
      const mj = String((c.chart && c.chart.juShu) || '').match(/^(阴|阳)遁(\d)局（自定义）/);
      $('inJuShu').value = mj ? (mj[1] === '阴' ? 'yin' : 'yang') + '-' + mj[2] : '';
      cast();
      // 行年：存档没记「61 岁以上」，排出来的行年与存档不同就勾上再排
      let ctx = window._chuanrenCtx;
      if (inp.xingNian && ctx && ctx.res && ctx.res.xingNian !== inp.xingNian) { $('inOver60').checked = true; cast(); ctx = window._chuanrenCtx; }
      const sz = (c.chart && c.chart.siZhu) || {};
      const same = !!(ctx && ctx.pan && ctx.pan.siZhu && ctx.pan.siZhu.day === sz.day && ctx.pan.siZhu.time === sz.time);
      if (ctx) ctx.loadedFrom = c.id;
      _loaded = { id: c.id, question: c.question };
      const q = String(c.question || '').replace(/\s+/g, ' ');
      $('loadedText').textContent = `📂 已载入案例「${q.length > 40 ? q.slice(0, 40) + '…' : q}」（起盘 ${inp.date}${c.input.ui ? '，' + c.input.ui : ''}）。`
        + '盘按当时的起盘时间重排，规则票与六壬推理按现行规则重算；AI 解读是存档原文。'
        + (same ? '' : ' ⚠ 重排出来的四柱与存档不同，可能当时改过时间或局。');
      $('loadedNote').hidden = false;
      updateMoreSum();
      if (window.ChuanRenAI && window.ChuanRenAI.showSaved) window.ChuanRenAI.showSaved(c);
      jumpTo($('loadedNote'));   // 回到页面上方看盘
      return { ok: true, same };
    } finally { _loading = false; }
  }
  $('loadedBack').addEventListener('click', () => { setNow(); $('aiQuestion').value = ''; $('inDomain').value = ''; cast(); });

  // 供万年历调用：用某天排盘、把某年柱设为年命
  window.ChuanRenApp = { cast, setNianMing, loadCase };
  window.CalendarHost = { cast, setNianMing };   // 万年历（vendor/qimen-pwa/calendar-ui.js）的宿主钩子

  fillNianMing(); setNow();
  fetch('knowledge/liuren-cases.json').then(r => r.json())
    .then(d => { BOOK = d; const c = window._chuanrenCtx; if (c && c.res) renderBookMatches(c.pan, c.res); })
    .catch(e => console.warn('[书中案例] 载入失败：', e.message));
  fetch('vendor/qimen-pwa/knowledge/domains.json').then(r => r.json())
    .then(d => { DOMAINS = d; if (YS && YS.load) YS.load(d); })
    .catch(e => console.warn('[domains] 载入失败，占类一律按时干宫取：', e.message))
    .finally(cast);
})();
