/**
 * 冒烟测试：在 jsdom 里打开 dist/index.html，按真实页面载入全部脚本，
 * 排转盘、飞盘各一次，检查奇门盘、穿壬九宫、规则表都画出来了，且没有报错。
 * 用法：npm run build && npm run smoke
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const DIST = path.join(__dirname, '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(DIST, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
      if (!p.startsWith(DIST) || !fs.existsSync(p)) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', TYPES[path.extname(p)] || 'application/octet-stream');
      fs.createReadStream(p).pipe(res);
    }).listen(0, () => resolve(srv));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function assert(c, msg) { if (!c) throw new Error('冒烟失败：' + msg); }

(async () => {
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  vc.on('error', (...a) => errors.push(a.join(' ')));
  const dom = await JSDOM.fromURL(base + 'index.html', {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.fetch = (u) => fetch(new URL(u, base)); },
  });
  const w = dom.window, d = w.document;
  for (let i = 0; i < 50 && !d.querySelector('.cr-board'); i++) await sleep(100);

  function check(label) {
    assert(d.querySelectorAll('#chart .gong').length === 9, label + '：奇门盘不是九宫');
    assert(d.querySelectorAll('.cr-board .cr-ob').length === 12, label + '：合盘外圈不是十二格');
    assert(d.querySelectorAll('.cr-board .cr-center .gong').length === 9, label + '：合盘中间不是九宫');
    assert(d.querySelectorAll('.cr-ob.ob-gui').length === 1, label + '：贵人不是正好一格');
    const rows = d.querySelectorAll('.rule-table tbody tr');
    assert(rows.length === 10, label + '：规则表不是十行');
    assert(d.querySelectorAll('.xj-gong').length === 9 && d.querySelectorAll('.xj-lr').length === 13, label + '：九宫详解应九宫、十二支加中五一行');
    assert(/格局/.test(d.getElementById('chuanren').textContent), label + '：缺格局');
    assert(/月将/.test(d.getElementById('chuanren').textContent), label + '：缺月将');
    assert(d.querySelectorAll('.chuan-table tr').length === 3 && d.querySelectorAll('.ke-table .ke-up').length === 4, label + '：缺四课三传');
    console.log(`✓ ${label}：${[...rows].map((r) => r.children[0].textContent.trim() + ' ' + r.children[1].textContent.trim()).join(' ｜ ')}`);
  }

  d.getElementById('inDate').value = '2026-10-28';
  d.getElementById('inTime').value = '15:30';
  // 占类自动判定：留「跟随问句自动判定」，问句含「考试」→ 学业（引擎功名）；显式选择优先
  d.getElementById('inDate').value = '2026-10-28';
  d.getElementById('inTime').value = '15:30';
  d.getElementById('inDomain').value = '';
  d.getElementById('aiQuestion').value = '这次考试能考上吗？';
  d.getElementById('castBtn').click();
  assert(/「学业」/.test(d.getElementById('domainTag').textContent) && /自动判定/.test(d.getElementById('domainTag').textContent), '自动判定占类不对：' + d.getElementById('domainTag').textContent);
  assert(w._chuanrenCtx.ui === '学业' && w._chuanrenCtx.domainSource === 'auto', '自动占类未用于排盘');
  d.getElementById('aiQuestion').value = '';
  d.getElementById('castBtn').click();
  assert(/综合/.test(d.getElementById('domainTag').textContent), '无问句应暂按综合');
  console.log('✓ 占类自动判定：' + '学业／空问句综合');
  d.getElementById('inDomain').value = '财运';
  { const g = d.getElementById('inNmGan'), z = d.getElementById('inNmZhi');
    assert(g.options.length === 11, '年干应为 10 个加「不提供」');
    g.value = '庚'; g.dispatchEvent(new w.Event('change'));
    assert([...z.options].map((o) => o.value).filter(Boolean).join('') === '子寅辰午申戌', '庚年年支只列阳支');
    z.value = '午'; z.dispatchEvent(new w.Event('change'));
    assert(d.getElementById('inNianMing').value === '庚午', '年命未合成干支');
    g.value = '甲'; g.dispatchEvent(new w.Event('change'));
    z.value = ''; z.dispatchEvent(new w.Event('change'));
    assert(d.getElementById('inNianMing').value === '' && /甲年请选年支/.test(d.getElementById('nmHint').textContent), '甲年未选支应提示');
    g.value = '庚'; g.dispatchEvent(new w.Event('change')); z.value = '午'; z.dispatchEvent(new w.Event('change'));
    console.log('✓ 年命：年干 10 个，年支按阴阳只列 6 个'); }
  d.getElementById('castBtn').click();
  check('转盘 2026-10-28 15:30 财运 年命庚午');
  // 2026-10-28 15:30：乙亥日、卯将、申时（offset 7）。课一 乙寄辰上亥，下贼上之类由引擎定；只核对三传与引擎一致
  { const S = w.LiurenSanChuan.compute({ riGan: '乙', riZhi: '亥', yueJiang: '卯', shiZhi: '申' });
    const shown = [...d.querySelectorAll('.chuan-table .ke-up')].map((e) => e.textContent.replace('空', '')).join('');
    assert(shown === S.chuan.join(''), '页面三传与引擎不符：' + shown + ' vs ' + S.chuan.join(''));
    assert(d.getElementById('chuanren').textContent.includes('三传取法据《探原》'), '缺「三传取法据《探原》」标注');
    console.log('✓ 四课三传：' + S.name + ' ' + shown); }
  assert(/卯/.test(d.getElementById('chuanren').textContent), '霜降后应为卯将');
  { const tl = d.getElementById('tuiliPanel');
    assert(tl, '缺六壬推理面板');
    const titles = [...tl.querySelectorAll('.tl-step > summary > b')].map((e) => e.textContent).join(' ');
    assert(/大局·课体 先锋门·占时 直事门·月将 外事门·日干（我） 内事门·日枝（彼） 发端门·初传 移易门·中传 归计门·末传 变体门·年命 德（福佑之神） 应期（参照） 合看/.test(titles), '六壬推理八门不全：' + titles);
    assert(/本命庚午，上神/.test(tl.textContent) && /探原 66/.test(tl.textContent) && /贵人.*(顺治|逆行)/.test(tl.textContent) && /课名/.test(tl.textContent), '六壬推理内容不全');
    const a = tl.querySelector('.tl-gong');
    assert(a, '三传应可跳到九宫详解');
    // 版面收拢：九宫详解默认收起；各门默认收起且标条数；规则依据收起；局、年命、行年收在「更多设置」里
    assert(d.getElementById('jiuGongXiangJie').tagName === 'DETAILS' && !d.getElementById('jiuGongXiangJie').open, '九宫详解应默认收起');
    assert(tl.tagName === 'DETAILS' && tl.open && [...tl.querySelectorAll('details.tl-step')].every((x) => !x.open && /\d+ 条/.test(x.querySelector('summary').textContent)), '六壬推理各门应默认收起并标条数');
    assert(d.querySelectorAll('#rulesPanel details.rule-why').length === 10, '规则依据应逐行收起');
    assert(['inJuShu', 'inNmGan', 'inXingBie', 'calBtn'].every((id) => d.getElementById(id).closest('#moreOpts')), '局、年命、行年、万年历应在「更多设置」里');
    assert(!d.getElementById('secNav').hidden, '排盘后应显示分区导航');
    a.click();
    assert(d.getElementById('jiuGongXiangJie').open, '点「奇门N宫」应先展开九宫详解');
    assert(d.getElementById('xj-g' + a.dataset.gong).classList.contains('xj-hit'), '点「奇门N宫」未跳到九宫详解');
    // 先看这几条、术语白话卡
    assert(/先看这几条/.test(tl.querySelector('.tl-focus').textContent) && tl.querySelectorAll('.tl-focus li').length >= 4, '缺「先看这几条」');
    const term = tl.querySelector('.tl-term[data-term="fadian"]');
    assert(term, '初传未标成可点术语');
    term.click();
    const card = term.closest('li').querySelector('.tl-card[data-card="fadian"]');
    assert(card && /白话/.test(card.textContent) && /原文/.test(card.textContent) && /探原 61、63/.test(card.textContent), '点术语未展开白话卡');
    term.click();
    assert(!term.closest('li').querySelector('.tl-card[data-card="fadian"]'), '再点未收起');
    assert(tl.querySelectorAll('.tl-cidian .tl-card').length >= 25, '术语表不全');
    console.log('✓ 六壬推理：八要素＋合看，每句注书页，可跳九宫详解；先看这几条；术语点开白话、原文、对照奇门'); }
  // 行年：2026-10-28 年柱丙午，庚午命虚岁 37；男一岁丙寅顺行 → 壬寅
  { const xb = d.getElementById('inXingBie');
    xb.value = '男'; xb.dispatchEvent(new w.Event('change'));
    assert(d.getElementById('xnHint').textContent === '虚岁 37，行年 壬寅', '行年提示不对：' + d.getElementById('xnHint').textContent);
    assert(/行年壬寅，上神/.test(d.getElementById('tuiliPanel').textContent), '六壬推理未列行年');
    assert(w._chuanrenCtx.xingNian === '壬寅', '行年未进 AI／案例上下文');
    xb.value = ''; xb.dispatchEvent(new w.Event('change'));
    console.log('✓ 行年：男 37 岁壬寅，进推理面板与上下文'); }

  // 书中同课案例：等案例库载入；2024-01-07 02:30 为庚午日丑将丑时，与伍剑虹书伍-10 全同
  for (let i = 0; i < 60 && /载入中/.test(d.getElementById('bookCases').textContent); i++) await new Promise((r) => setTimeout(r, 50));
  assert(/书中同课案例/.test(d.getElementById('bookCases').textContent), '缺书中同课案例面板');
  d.getElementById('inDate').value = '2024-01-07';
  d.getElementById('inTime').value = '02:30';
  d.getElementById('castBtn').click();
  { const bc = d.getElementById('bookCases');
    assert(bc.querySelector('.bk-lv.quanTong') && /家中被盗/.test(bc.textContent), '庚午日丑将丑时应列出伍-10（全同）：' + d.getElementById('basicInfo').textContent + ' ｜ ' + bc.textContent.slice(0, 200));
    d.getElementById('bkBrowse').open = true; d.getElementById('bkBrowse').dispatchEvent(new w.Event('toggle'));
    const n = d.querySelectorAll('#bkAll .bk-case').length;
    assert(n === JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../knowledge/liuren-cases.json'), 'utf8')).cases.length, '浏览全部案例条数不对：' + n);
    d.getElementById('bkSearch').value = '海湾'; d.getElementById('bkSearch').dispatchEvent(new w.Event('input'));
    assert(d.querySelectorAll('#bkAll .bk-case').length === 1, '搜索「海湾」应得一例');
    console.log(`✓ 书中同课案例：全同 ${bc.querySelectorAll('.bk-lv.quanTong').length}、同课 ${bc.querySelectorAll('.bk-lv.tongKe').length}、同三传 ${bc.querySelectorAll('.bk-lv.tongChuan').length}；浏览 ${n} 例`); }
  d.getElementById('inDate').value = '2026-10-28';
  d.getElementById('inTime').value = '15:30';
  d.getElementById('castBtn').click();

  // v2.2 占类取用：股市在「分析与建议」有用神（按引擎占类求财取），事宫取【用神落宫】首个在盘者
  { const dsel = d.getElementById('inDomain');
    dsel.value = '股市'; dsel.dispatchEvent(new w.Event('change', { bubbles: true })); d.getElementById('castBtn').click();
    const t = d.getElementById('chuanren').textContent;
    assert(/用神（股市）：生门/.test(t) && /按引擎占类「求财」取/.test(t), '股市分析与建议缺用神：' + t.slice(0, 300));
    assert(/事＝生门宫/.test(t) && /用神落宫】中第一个在盘者/.test(t), '股市事宫应取生门');
    dsel.value = '天气'; dsel.dispatchEvent(new w.Event('change', { bubbles: true })); d.getElementById('castBtn').click();
    assert([...d.querySelectorAll('.rule-table tbody tr')].filter((tr) => /无「我」/.test(tr.textContent)).length === 4, '天气应有 4 条规则因无「我」弃权');
    dsel.value = '财运'; dsel.dispatchEvent(new w.Event('change', { bubbles: true })); d.getElementById('castBtn').click();
    console.log('✓ 占类取用 v2.2：股市用神生门、事宫同 AI；天气我彼诸条弃权'); }
  d.querySelector('#schoolSeg button[data-school="feipan"]').click();
  check('飞盘 同一时刻');
  { // 飞盘不填年命：提示规则 2、3、6、10 弃权
    const g = d.getElementById('inNmGan'), keep = g.value;
    g.value = ''; g.dispatchEvent(new w.Event('change', { bubbles: true })); d.getElementById('castBtn').click();
    assert(/飞盘以年命宫为「我」：未填年命，规则 2、3、6、10 弃权/.test(d.getElementById('chuanren').textContent), '飞盘未填年命应提示');
    g.value = keep; g.dispatchEvent(new w.Event('change', { bubbles: true }));
    const z = d.getElementById('inNmZhi'); z.value = '午'; z.dispatchEvent(new w.Event('change', { bubbles: true }));
    d.getElementById('castBtn').click();
    assert(!/未填年命，规则/.test(d.getElementById('chuanren').textContent), '填了年命不应再提示');
    console.log('✓ 飞盘未填年命：提示我彼诸条弃权'); }

  // AI：组出的提示词（两派各一次）+ 用假模型走一遍流式显示
  const AI = w.ChuanRenAI;
  assert(AI, 'AI 模块未载入');
  d.getElementById('inDomain').value = '财运';
  for (const sch of ['zhuanpan', 'feipan']) {
    d.querySelector(`#schoolSeg button[data-school="${sch}"]`).click();
    const m = await AI.buildMessages(w._chuanrenCtx, '这次投资能赚钱吗');
    const name = sch === 'feipan' ? '飞盘' : '转盘';
    const other = sch === 'feipan' ? '转盘奇门·解断方法纲要' : '飞盘奇门·解断方法纲要';
    assert(m.system.includes('解断方法纲要') && !m.system.includes(other), name + '：纲要串派或缺失');
    assert(m.user.includes('【穿壬·六壬层】') && /  规则5 /.test(m.user) && !/  规则(1|2|3|4|6|7|8|9|10) /.test(m.user), name + '：缺穿壬段，或仍列已停止的规则');
    // 第二次评估（2027-01-02）判停止的规则不送进 AI；五行推理 v1 也不给穿壬的 AI 看
    assert(/规则 1、2、3、4、6、8、9、10 在第二次评估（2027-01-02）未胜过 AI 解读，判停止/.test(m.user), name + '：停止的规则不应进提示词');
    assert(!m.user.includes('【五行推理 v1】') && !m.system.includes('五行推理 v1 一段'), name + '：五行推理不应进提示词');
    assert(m.user.includes('【旺衰与四害'), name + '：缺旺衰块');
    assert(/三传（.+）：初传/.test(m.user) && m.user.includes('四课：第一课'), name + '：提示词缺四课三传');
    assert(m.user.includes('六壬推理（照') && /发端门·初传：.*〔探原 61、63〕/.test(m.user) && m.system.includes('〔探原 N〕为袁树珊《大六壬探原》书页'), name + '：提示词缺六壬推理段或其纪律');
    assert(m.category === '求财', name + '：占类应为求财，实为 ' + m.category);
    // 结构化证据包：与奇门 app 同一份编排（vendor/qimen-pwa/core/reading.js），E 规则随之带入；旺衰块只进一次
    assert(m.evidence && m.user.includes('【结构化证据包 Evidence') && m.user.includes('占类：wealth'), name + '：缺结构化证据包');
    assert(m.system.includes('结构化证据（Evidence）使用规则') && m.system.includes('E 规则与穿壬各条的关系'), name + '：缺 E 规则或其与穿壬各条的关系说明');
    assert(m.user.split('\n【旺衰与四害').length === 2 && m.user.split('\n【应期与数字').length === 2, name + '：旺衰或应期块应恰好一份');
    assert(m.user.includes('证据合流') && m.user.includes('力量校验'), name + '：证据包缺合流或力量校验');
    assert(m.user.indexOf('【结构化证据包') < m.user.indexOf('【穿壬·六壬层】'), name + '：穿壬段应排在证据包之后');
    console.log(`✓ AI 提示词（${name}）：system ${m.system.length} 字，user ${m.user.length} 字，含纲要、证据包、穿壬段、六壬推理`);
  }
  // v2.3 规则 7 贵人冲空：复盘那例（2026-10-23 08:18 怀孕）应加取丑；AI 提示词合看奇门六壬应期
  { d.querySelector('#schoolSeg button[data-school="zhuanpan"]').click();
    const keep = { date: d.getElementById('inDate').value, time: d.getElementById('inTime').value, dom: d.getElementById('inDomain').value };
    d.getElementById('inDate').value = '2026-10-23'; d.getElementById('inTime').value = '08:18';
    d.getElementById('inDomain').value = '怀孕'; d.getElementById('inDomain').dispatchEvent(new w.Event('change', { bubbles: true }));
    d.getElementById('castBtn').click();
    const row7 = [...d.querySelectorAll('.rule-table tbody tr')].find((tr) => /应期融合/.test(tr.textContent));
    assert(row7 && /贵人冲空/.test(row7.textContent) && /应期日支：申、丑/.test(row7.textContent), '规则 7 应显示贵人冲空并加取丑：' + (row7 && row7.textContent));
    const m = await AI.buildMessages(w._chuanrenCtx, '何时做手术');
    // 规则 7 于 2026-12-10 评估判停止：面板照列，AI 提示词不列规则 7、应期只走奇门一路
    assert(/12\. 问到应期时，照奇门一路给答案/.test(m.system) && /判停止：不再作应期依据/.test(m.system) && !/两路合看/.test(m.system), 'AI 纪律第 12 条未改为只走奇门一路');
    assert(!/规则7 应期融合/.test(m.user) && /规则 7 应期在评估（2026-12-10）中不胜瞎猜/.test(m.user), 'AI 提示词仍列规则 7');
    assert(/停止/.test(row7.textContent), '面板未标规则 7 停止');
    assert(w._chuanrenCtx.school === 'zhuanpan' && w._chuanrenCtx.nianMing === '庚午', '此处应为转盘、年命庚午'); assert(/【日干\/时干\/年命落宫（转盘断局补充）】/.test(m.user) && /年命\(求测人本命\)\S+：.*天盘落\d宫/.test(m.user) && /时干宫对年命宫/.test(m.user), '转盘提示词缺年命落宫：' + w._chuanrenCtx.nianMing);
    d.getElementById('inDate').value = keep.date; d.getElementById('inTime').value = keep.time;
    d.getElementById('inDomain').value = keep.dom; d.getElementById('inDomain').dispatchEvent(new w.Event('change', { bubbles: true }));
    d.getElementById('castBtn').click();
    console.log('✓ 规则 7 v2.3：贵人冲空加取丑；12-10 评估停止后不进 AI，应期只走奇门一路'); }
  // 两份断语：奇门断与六壬断同时发出；六壬断只给六壬材料（kt 2026-12-20）
  w.eval(`window._calls = []; LLM.chat = async (s, u, onTok) => { window._calls.push({ s, u });
    if (/独立于奇门的一份六壬断/.test(s)) { onTok('## 用神'); return '## 用神\\n财爻。\\n【六壬断】所问之事：不会发生；在何处：—；应期：酉'; }
    onTok('## 结论\\n可成。'); return '## 结论\\n可成。\\n\\n## 穿壬旁证\\n规则1 弃权\\n【奇门断】所问之事：会发生；在何处：—；应期：酉'; }`);
  d.getElementById('aiQuestion').value = '这次投资能赚钱吗';
  d.getElementById('aiBtn').click();
  for (let i = 0; i < 50 && d.getElementById('aiStatus').textContent !== '完成'; i++) await sleep(50);
  assert(d.getElementById('aiStatus').textContent === '完成', 'AI 未完成：' + d.getElementById('aiStatus').textContent);
  assert(/穿壬旁证/.test(d.getElementById('aiAnswer').textContent), 'AI 答案未显示');
  for (let i = 0; i < 40 && !(w._lastAI && w._lastAI.lr); i++) await sleep(50);
  { const qmCall = w._calls.find((c) => !/独立于奇门/.test(c.s)), lrCall = w._calls.find((c) => /独立于奇门/.test(c.s));
    assert(w._calls.length === 2 && qmCall && lrCall, '应同时发出奇门断、六壬断两份：' + w._calls.length + ' ' + d.getElementById('aiLrStatus').textContent);
    assert(/结尾最后一行固定格式[^\n]*【奇门断】所问之事/.test(qmCall.u), '奇门断缺结论行要求');
    assert(/四课：/.test(lrCall.u) && /三传/.test(lrCall.u) && /六壬推理/.test(lrCall.u) && /本份断语的主要依据/.test(lrCall.u), '六壬断缺课传或推理');
    assert(/照【问句分解】逐问作答/.test(lrCall.s) && /【问句分解】/.test(lrCall.u) && /必须从所给选项里选一个/.test(lrCall.s) && /论住居/.test(lrCall.s), '六壬断缺逐问作答、选项或论住居的要求');
    assert(/【起盘后各日支】\S{1,2} \d{2}-\d{2}（当日）/.test(lrCall.u) && (lrCall.u.match(/【起盘后各日支】.*/)[0].split('，').length === 12), '六壬断缺起盘后各日支对照：' + (lrCall.u.match(/【起盘后各日支】.*/) || [''])[0]);
    assert(!/纲要|值符|值使|休门|生门|伤门|杜门|死门|惊门|天蓬|天芮|天冲|天辅|天英|天心|天任|[坎坤震巽乾兑艮离][一二三四六七八九]宫|奇门\d宫|规则 ?\d|穿壬·六壬层/.test(lrCall.u + lrCall.s.replace('独立于奇门', '').replace('不要提奇门', '').replace('看不到奇门盘', '')), '六壬断混进了奇门或规则材料：' + ((lrCall.u + lrCall.s.replace('独立于奇门', '').replace('不要提奇门', '').replace('看不到奇门盘', '')).match(/.{0,40}(纲要|值符|值使|休门|生门|伤门|杜门|死门|惊门|天蓬|天芮|天冲|天辅|天英|天心|天任|[坎坤震巽乾兑艮离][一二三四六七八九]宫|奇门\d宫|规则 ?\d|穿壬·六壬层).{0,40}/) || [''])[0]);
    const ratio = (lrCall.s.length + lrCall.u.length) / (qmCall.s.length + qmCall.u.length);
    assert(ratio < 0.35, '六壬断提示词应远小于奇门断：' + ratio.toFixed(2));
    if (process.env.DUMP_LR) console.log(lrCall.s + '\n-----\n' + lrCall.u);
    console.log(`  六壬断提示词约为奇门断的 ${(ratio * 100).toFixed(0)}%（${lrCall.s.length + lrCall.u.length} 对 ${qmCall.s.length + qmCall.u.length} 字）`);
    assert(/六壬断/.test(d.getElementById('aiLrAnswer').textContent) && d.getElementById('aiLrAnswer').style.display === 'block', '六壬断未显示');
    const cmp = d.getElementById('aiCmp');
    assert(cmp.style.display === 'block' && /会发生/.test(cmp.textContent) && /不会发生/.test(cmp.textContent) && /异/.test(cmp.textContent) && /同/.test(cmp.textContent), '对照表不对：' + cmp.textContent);
    // 重问只重跑奇门那份
    w._calls.length = 0;
    d.getElementById('aiRetryBtn').click();
    for (let i = 0; i < 50 && w._calls.length < 1; i++) await sleep(50);
    await sleep(100);
    assert(w._calls.length === 1 && !/独立于奇门/.test(w._calls[0].s), '重问应只重跑奇门断：' + w._calls.length);
    for (let i = 0; i < 40 && !(w._lastAI && w._lastAI.lr); i++) await sleep(50);
    assert(w._lastAI.lr && /【六壬断】/.test(w._lastAI.lr.answer), '重问后六壬断应沿用'); }
  // 问句分解、本盘拆解、成文格式（kt 2026-12-23）
  { const q0 = d.getElementById('aiQuestion').value, old = w.LLM ? w.LLM.chat : null;
    const q = '昨天要用眼镜，找不到了\n一①找不到？②能找到？\n二如果能找到，在什么时候找到？\n三在什么位置能找到？【六选一】\n①客厅 ②书房③卧室④包里面 ⑤衣服口袋⑥楼上办公桌';
    d.getElementById('aiQuestion').value = q; d.getElementById('castBtn').click(); await sleep(100);
    const cj = d.getElementById('cjPanel');
    assert(cj && /你问了 3 件事/.test(cj.textContent) && /候选 .日（\d\d-\d\d/.test(cj.textContent) && /人与事的关系/.test(cj.textContent), '本盘拆解不对：' + (cj ? cj.textContent.slice(0, 200) : '无'));
    assert(!/入宫，。|」\(\)/.test(d.getElementById('jiuGongXiangJie').textContent), '九宫详解仍有残句');
    const m = await w.ChuanRenAI.buildMessages(w._chuanrenCtx, q);
    assert(/【问句分解】共 3 问/.test(m.user) && /## 直接回答/.test(m.system) && !/所问「(书|房)/.test(m.user), '提示词缺问句分解／成文格式，或仍把选项当所问之物');
    w.eval(`window._old2 = LLM.chat; LLM.chat = async (s, u, onTok) => (/独立于奇门/.test(s) ? '一、②能找到（把握：低）\\n【六壬断】所问之事：会发生；在何处：①客厅；应期：酉；各问：一＝②能找到｜二＝酉日 12-13｜三＝①客厅'
      : '## 直接回答\\n一、②能找到\\n\\n## 为什么这样断\\n- 甲\\n\\n## 专业细析\\n### 用神\\n巽四宫\\n\\n## 穿壬旁证\\n规则5\\n\\n【奇门断】所问之事：会发生；在何处：③卧室；应期：午；各问：一＝②能找到｜二＝午日 12-10｜三＝③卧室');`);
    d.getElementById('aiBtn').click();
    for (let i = 0; i < 60 && !(w._lastAI && w._lastAI.question === q && w._lastAI.lr); i++) await sleep(50);
    const fold = d.querySelector('#aiAnswer details.ai-more');
    assert(fold && /巽四宫/.test(fold.textContent) && /规则5/.test(fold.textContent) && !/直接回答/.test(fold.textContent) && !fold.open, '专业细析未收起');
    assert(w._lastAI.pv === 2, '未记提示词版本');
    const rows = [...d.querySelectorAll('#aiCmp tbody tr')].map((r) => r.textContent);
    assert(rows.length === 4 && /能找到.*同$/.test(rows[1]) && /③卧室①客厅异$/.test(rows[3]), '逐问对照不对：' + rows.join(' / '));
    // 漏写末行 → 照直接回答补；说错门星落宫 → 提醒，改正再答时带上盘面；繁忙 → 少重试且不改用户设置
    { const bm = w._chuanrenCtx.pan.baMen, g0 = Object.keys(bm).find((g) => bm[g] === '杜门'), bad = g0 === '8' ? '震三' : '艮八';
      w._seenRetry = []; w._fixU = '';
      w.localStorage.setItem('qm_llm_cfg', JSON.stringify({ provider: 'gemini', geminiKey: 'k', geminiFallbackModel: 'b', maxRetries: 3 }));
      w.eval(`LLM.chat = async (s, u, onTok, onSt) => { if (/独立于奇门/.test(s)) return '一、②能找到\\n【六壬断】所问之事：会发生；在何处：—；应期：—；各问：一＝②能找到';
        window._seenRetry.push(LLM.getCfg().maxRetries); window._fixU = u; onSt('Gemini 服务方过载(503)，1 秒后第 1 次重试…');
        return '## 直接回答\\n一、②能找到（把握：中）——在屋里。\\n二、**12月8日**（把握：中）\\n三、⑥楼上办公桌（把握：低）\\n\\n## 为什么这样断\\n玄武落${bad}宫且逢杜门，物被盖住。'; }`);
      d.getElementById('aiBtn').click(); await sleep(30); for (let i = 0; i < 60 && d.getElementById('aiStatus').textContent !== '完成'; i++) await sleep(50);
      const rs = [...d.querySelectorAll('#aiCmp tbody tr')].map((r) => r.textContent);
      assert(/会发生会发生同/.test(rs[0]) && /12月8日/.test(rs[2]) && /⑥楼上办公桌/.test(rs[3]), '漏写末行未补：' + rs.join(' / '));
      assert(d.getElementById('aiHeDui').style.display === 'block' && d.getElementById('aiHeDuiText').textContent.includes('AI 说杜门在' + bad + '宫'), '说错落宫未提醒');
      d.getElementById('aiFixBtn').click(); await sleep(30); for (let i = 0; i < 60 && d.getElementById('aiStatus').textContent !== '完成'; i++) await sleep(50);
      assert(/【改正】[^\n]*杜门在/.test(w._fixU), '改正再答未带盘面');
      assert(w._seenRetry.join() === '1,0', '有备用时应少重试：' + w._seenRetry.join());
      assert(JSON.parse(w.localStorage.getItem('qm_llm_cfg')).maxRetries === 3, '改动了用户的 AI 设置');
      w.localStorage.removeItem('qm_llm_cfg'); }
    w.eval('LLM.chat = window._old2');
    d.getElementById('aiQuestion').value = q0; d.getElementById('castBtn').click(); await sleep(100);
    d.getElementById('aiBtn').click();
    for (let i = 0; i < 60 && !(w._lastAI && w._lastAI.question === q0 && w._lastAI.lr); i++) await sleep(50); }
  console.log('✓ 问句分解、本盘拆解、成文格式、逐问对照');
  console.log('✓ AI 解读：奇门断、六壬断同时作答并对照；六壬断只给六壬材料；重问只重跑奇门断');
  // 六壬推理逐条「问」：请 AI 讲这一条
  { w.eval("window._askCalls = []; const _orig = LLM.chat; window._origChat = _orig; LLM.chat = async (s, u, onTok) => { window._askCalls.push({ s, u }); onTok('这一条说的是……'); return '这一条说的是……（讲解完）'; }");
    const btn = d.querySelector('#tuiliPanel .tl-ask');
    assert(btn, '六壬推理每句应有「问」');
    btn.click();
    for (let i = 0; i < 40 && !/讲解完/.test((btn.closest('li').querySelector('.tl-askbox') || {}).textContent || ''); i++) await sleep(50);
    const box = btn.closest('li').querySelector('.tl-askbox');
    assert(box && /讲解完/.test(box.textContent) && /供学习参考/.test(box.textContent), '「问」未显示讲解');
    const call = w._askCalls[0];
    assert(call && /大六壬老师/.test(call.s) && /【学生点的这一条】初传/.test(call.u) && /【术语卡】/.test(call.u) && /这次投资能赚钱吗/.test(call.u) && /穿壬/.test(call.u), '「问」的提示词不全');
    btn.click(); assert(!btn.closest('li').querySelector('.tl-askbox'), '再点「问」应收起');
    btn.click(); await sleep(50);
    assert(w._askCalls.length === 1, '同一条再问应取缓存，不再调模型');
    w.eval("LLM.chat = window._origChat");
    console.log('✓ 六壬推理逐条「问」：带本盘与术语卡请 AI 讲解，可收起，同句不重问'); }

  // 案例本：存 → 回填归档 → 准确率
  d.getElementById('caseSaveBtn').click();
  for (let i = 0; i < 40 && !d.querySelector('.case-card'); i++) await sleep(50);
  assert(/含 AI 解读/.test(d.getElementById('caseSaveTag').textContent), '存案例未带 AI 解读：' + d.getElementById('caseSaveTag').textContent);
  { const all = await w.ChuanRenCases.store.list(), r = all.find((x) => x.ai && /投资能赚钱/.test(x.question));
    assert(r && r.aiLr && /【六壬断】/.test(r.aiLr.answer) && r.aiLr.model, '存案例未带六壬断'); }
  const fb = d.querySelector('.case-card .fb');
  // 回填同奇门 app：只写实况、选应验程度；是非题／盼怕／发生由 AI 标注员只看问句与实况代标
  fb.querySelector('button[data-act="archive"]').click();
  assert(/请先写 ① 实际发生了什么/.test(fb.textContent), '没写实况也能归档');
  w.eval(`window._labelCalls = 0; const _ans = LLM.chat; LLM.chat = async (s, u, a, b) => /标注员/.test(s)
    ? (window._labelCalls++, window._labelSeen = u, '{"isYesNo":true,"event":"投资赚钱","want":"hope","happened":"yes"}') : _ans(s, u, a, b);`);
  fb.querySelector('[data-k="note"]').value = '赚了两万';
  fb.querySelector('input[value="happened"]').checked = true;
  fb.querySelector('button[data-act="archive"]').click();
  for (let i = 0; i < 60 && /待回填 1/.test(d.getElementById('caseCountTag').textContent); i++) await sleep(50);
  // 归档不等 AI：判读在后台做
  for (let i = 0; i < 60 && !(await w.ChuanRenCases.store.list()).some((r) => r.feedback && r.feedback.labels); i++) await sleep(50);
  assert(w._labelCalls === 1 && !/生门|规则|结论/.test(w._labelSeen), '标注员没调用，或看到了盘与断语');
  assert(/共 1 条，待回填 0/.test(d.getElementById('caseCountTag').textContent), '归档失败：' + d.getElementById('caseCountTag').textContent);
  d.querySelector('#caseTabSeg button[data-tab="stats"]').click();
  assert(/可计分的是非题 1 题/.test(d.getElementById('caseBody').textContent) && /未到评估点/.test(d.getElementById('caseBody').textContent), '准确率页不对');
  assert(/完全应验 1/.test(d.getElementById('caseBody').textContent) && /应验分 100\.0%/.test(d.getElementById('caseBody').textContent), '准确率页缺应验分');
  { const s0 = w.ChuanRenCases.stats(); assert(s0.ai.n === 1 && s0.ai.acc === 1, 'AI 结论方向未由应验推出'); }
  assert(/六壬判法影子追踪 v1/.test(d.getElementById('caseBody').textContent) && /S1 干上神生克日干〔探原 61〕/.test(d.getElementById('caseBody').textContent) && /S2 初传落旬空〔探原 63〕/.test(d.getElementById('caseBody').textContent), '准确率页缺影子追踪');
  // 影子追踪 v2：起盘时算好存进案例；准确率页有表；AI 提示词不带
  { const recs = await w.ChuanRenCases.store.list(), r0 = recs[recs.length - 1];
    assert(r0.shadow2 && r0.shadow2.v === 'liuren-shadow-v2' && r0.shadow2.N1 && r0.shadow2.N3 && r0.shadow2.S7A && r0.shadow2.S8A, '案例未存影子 v2');
    assert(r0.shadow3 && r0.shadow3.v === 'chuanren-shadow-v3', '案例未存影子 v3');
    assert(/影子追踪 v3/.test(d.getElementById('caseBody').textContent) && /Q1 失物/.test(d.getElementById('caseBody').textContent) && /Q2 健康/.test(d.getElementById('caseBody').textContent), '准确率页缺影子 v3');
    assert(r0.shadow4 && r0.shadow4.D2 && /影子追踪 v4/.test(d.getElementById('caseBody').textContent) && /D1 同类事底率/.test(d.getElementById('caseBody').textContent), '未存影子 v4 或准确率页缺 v4');
    assert(!/影子追踪 v3|Q1 失物|Q2 健康/.test((await AI.buildMessages(w._chuanrenCtx, '这次投资能赚钱吗')).user), 'AI 提示词带进了影子 v3');
    const body = d.getElementById('caseBody').textContent;
    assert(/影子追踪 v2/.test(body) && /N1 天干融合/.test(body) && /N3 迟速融合/.test(body) && /S7-A 初传合为成期/.test(body) && /S8-A 发用逢墓/.test(body) && /组合实验/.test(body), '准确率页缺影子 v2');
    const m2 = await AI.buildMessages(w._chuanrenCtx, '这次投资能赚钱吗');
    assert(!/影子|N1 天干|S7-A|S8-A/.test(m2.system + m2.user), 'AI 提示词带进了影子 v2'); }
  // S8-A 另标：失物题回填表多出「东西还在」「最后找回」「在哪里」，存进 feedback.s8
  { const recs = await w.ChuanRenCases.store.list(), r0 = recs[recs.length - 1];
    const r1 = JSON.parse(JSON.stringify(r0)); r1.id = r0.id + 'L'; r1.question = '钥匙丢了能找到吗'; r1.input.domain = 'lost_item'; r1.feedback = null;
    await w.ChuanRenCases.store.save(r1);
    d.querySelector('#caseTabSeg button[data-tab="open"]').click(); await w.ChuanRenCases.refresh(); await sleep(50);
    const box = d.querySelector(`.fb[data-id="${r1.id}"]`);
    assert(box && box.querySelector('[data-s8="wuZai"]') && box.querySelector('[data-s8="zhaoHui"]') && box.querySelector('[data-s8="weiZhi"]'), '失物题缺 S8-A 另标栏');
    box.querySelector('[data-k="note"]').value = '在沙发缝里找到';
    box.querySelector('input[value="happened"]').checked = true;
    box.querySelector('[data-s8="wuZai"]').value = 'yes'; box.querySelector('[data-s8="zhaoHui"]').value = 'yes'; box.querySelector('[data-s8="weiZhi"]').value = '沙发缝';
    box.querySelector('button[data-act="archive"]').click();
    for (let i = 0; i < 60 && !((await w.ChuanRenCases.store.get(r1.id)).feedback || {}).archived; i++) await sleep(50);
    const saved = (await w.ChuanRenCases.store.get(r1.id)).feedback.s8;
    assert(saved && saved.wuZai === 'yes' && saved.zhaoHui === 'yes' && saved.weiZhi === '沙发缝', 'S8-A 另标未存：' + JSON.stringify(saved));
    await w.ChuanRenCases.store.remove(r1.id); await w.ChuanRenCases.refresh();
    d.querySelector('#caseTabSeg button[data-tab="stats"]').click(); }
  console.log('✓ 影子追踪 v2：起盘存进案例、准确率页、失物另标；AI 提示词不带');
  // AI 盲标顺带代填：题目与时间有无关系、明说的方位、失物几项；手填优先；旧案例可补判
  { const recs = await w.ChuanRenCases.store.list(), r0 = recs.find((r) => !(r.feedback && r.feedback.archived)) || recs[0];
    w.eval(`window._fillOrig = LLM.chat; LLM.chat = async (s, u, a, b) => /标注员/.test(s)
      ? (window._fillSeen = u, '{"isYesNo":true,"event":"找钥匙","want":"hope","happened":"yes","timed":false,"dir":"东北","wuZai":"yes","zhaoHui":"yes","weiZhi":"沙发缝","yqDate":"' + (window._yq || '') + '","yqGz":"","yqGzMonth":""}') : window._fillOrig(s, u, a, b);`);
    const r2 = JSON.parse(JSON.stringify(r0)); r2.id = r0.id + 'F'; r2.question = '钥匙放哪了'; r2.input.domain = 'lost_item'; r2.feedback = null;
    await w.ChuanRenCases.store.save(r2);
    d.querySelector('#caseTabSeg button[data-tab="open"]').click(); await w.ChuanRenCases.refresh(); await sleep(50);
    let box = d.querySelector(`.fb[data-id="${r2.id}"]`);
    box.querySelector('[data-k="note"]').value = '次日在东北角沙发缝里找到';
    box.querySelector('input[value="happened"]').checked = true;
    { const a0 = String(r2.input.date).slice(0, 10), t = Date.parse(a0 + 'T00:00:00Z') + 864e5; w._yq = new Date(t).toISOString().slice(0, 10); }
    box.querySelector('[data-s8="zhaoHui"]').value = 'no';   // 手填与 AI 不同：手填为准
    box.querySelector('button[data-act="archive"]').click();
    for (let i = 0; i < 60 && !((await w.ChuanRenCases.store.get(r2.id)).feedback || {}).aiFill; i++) await sleep(50);
    const got = await w.ChuanRenCases.store.get(r2.id), F = got.feedback.aiFill;
    assert(/wuZai/.test(w._fillSeen) && !/规则|天盘|三传/.test(w._fillSeen), '标注员提示缺失物几项，或带进了盘：' + w._fillSeen);
    assert(F && F.timed === false && F.gong === 8 && F.wuZai === 'yes' && F.by === 'ai', 'AI 代填未存：' + JSON.stringify(F));
    assert(/【起盘】/.test(w._fillSeen) && F.date === w._yq && F.dayZhi && F.dateHow === '公历' && F.v === w.ChuanRenCasebook.FILL_V, 'AI 未代填应期：' + JSON.stringify(F));
    const CBk = w.ChuanRenCasebook;
    assert(CBk.s8Of(got).zhaoHui === 'no' && CBk.s8Of(got).wuZai === 'yes' && CBk.gongOf(got) === '8' && CBk.yingQiOk(got) === false, '手填优先／应期排除不对');
    d.querySelector('#caseTabSeg button[data-tab="done"]').click(); await sleep(30);
    box = d.querySelector(`.fb[data-id="${r2.id}"]`);
    assert(/题目与时间无关/.test(box.textContent) && /不进应期账本/.test(box.textContent), '回填卡未标与时间无关');
    assert(/AI 从实况代填：东北/.test(box.textContent) && /AI 代填：是/.test(box.textContent), '回填卡未显示 AI 代填');
    assert(box.textContent.includes('AI 从实况代填：' + w._yq), '回填卡未显示 AI 代填的应期');
    // 手改：判为与时间有关
    box.querySelector('[data-lab="timed"]').value = 'yes';
    box.querySelector('button[data-act="label-save"]').click();
    for (let i = 0; i < 40 && (await w.ChuanRenCases.store.get(r2.id)).feedback.timedSet !== 'yes'; i++) await sleep(50);
    assert(CBk.yingQiOk(await w.ChuanRenCases.store.get(r2.id)) === true, '手改「与时间有关」未生效');
    // 手填应期与实况所写不同：回填卡提醒、准确率页报条数
    { const c2 = await w.ChuanRenCases.store.get(r2.id); c2.feedback.actualDate = '2026-12-31'; c2.feedback.actualDayZhi = '巳'; await w.ChuanRenCases.store.save(c2); await w.ChuanRenCases.refresh();
      d.querySelector('#caseTabSeg button[data-tab="done"]').click(); await sleep(30);
      { const cc = await w.ChuanRenCases.store.get(r2.id); assert(/实况里写的是/.test(d.querySelector(`.fb[data-id="${r2.id}"]`).textContent), '手填应期与实况不同未提醒：' + JSON.stringify(cc.feedback.aiFill) + cc.feedback.actualDate + d.querySelector(`.fb[data-id="${r2.id}"]`).textContent.slice(0, 400)); }
      d.querySelector('#caseTabSeg button[data-tab="stats"]').click(); await sleep(30);
      assert(/手填的实际应期与实况里写的日期不同/.test(d.getElementById('caseBody').textContent), '准确率页未报应期不符'); }
    // 旧案例补判：有三项、没代填的只补代填，不动三项
    const r3 = JSON.parse(JSON.stringify(got)); r3.id = r0.id + 'G'; r3.question = '老题'; r3.feedback = { archived: true, note: '老实况', verdict: 'happened',
      labels: { type: 'yesno', want: 'fear', happened: 'no', by: 'manual' } };
    await w.ChuanRenCases.store.save(r3); await w.ChuanRenCases.refresh();
    d.querySelector('#caseTabSeg button[data-tab="stats"]').click(); await sleep(30);
    const fb = d.getElementById('fillBtn');
    assert(fb && /补判/.test(fb.textContent), '准确率页缺补判按钮');
    assert(/规则 7 检验集/.test(d.getElementById('caseBody').textContent), '准确率页缺规则 7 检验集');
    fb.click();
    for (let i = 0; i < 80 && !(await w.ChuanRenCases.store.get(r3.id)).feedback.aiFill; i++) await sleep(50);
    for (let i = 0; i < 40 && !/补判完/.test((d.getElementById('fillOut') || {}).textContent || ''); i++) await sleep(50);
    const r3b = await w.ChuanRenCases.store.get(r3.id);
    assert(r3b.feedback.aiFill && r3b.feedback.labels.want === 'fear' && r3b.feedback.labels.by === 'manual', '补判动了手改的三项或没补上：' + JSON.stringify(r3b.feedback));
    assert(/补判完/.test(d.getElementById('fillOut').textContent), '补判未报完成');
    // 更正文件也能带补判代填：实况一字不差才换上
    { const before = await w.ChuanRenCases.store.get(r3.id);
      const patch = { format: 'qimen-chuanren-yingqi-patch', patches: [
        { id: r3.id, actualDate: '2026-10-29', note: before.feedback.note, aiFill: { timed: true, v: w.ChuanRenCasebook.FILL_V, by: 'claude' } },
        { id: r2.id, note: '实况不同', aiFill: { timed: false, v: w.ChuanRenCasebook.FILL_V, by: 'claude' } }] };
      patch.patches.push({ id: r2.id, note: '实况不同', labels: { type: 'other' } }, { id: r3.id, note: before.feedback.note, labels: { type: 'yesno', want: 'hope', happened: 'yes' } });   // 实况不同、手改过：都不换
      const file = new w.File([JSON.stringify(patch)], 'p.json', { type: 'application/json' });
      const inp = d.getElementById('caseImportInput'); Object.defineProperty(inp, 'files', { value: [file], configurable: true }); inp.dispatchEvent(new w.Event('change'));
      for (let i = 0; i < 60 && !/补判代填换上/.test(d.getElementById('caseSaveTag').textContent); i++) await sleep(50);
      assert(/改了 1 例.*补判代填换上 1 例，实况已改过而跳过 2 例/.test(d.getElementById('caseSaveTag').textContent), '更正文件带代填未生效：' + d.getElementById('caseSaveTag').textContent);
      const after = await w.ChuanRenCases.store.get(r3.id);
      assert(after.feedback.aiFill.by === 'claude' && after.feedback.actualDayZhi === '子' && after.feedback.labels.by === 'manual', '代填或应期未换上，或动了判读'); }
    w.eval('LLM.chat = window._fillOrig');
    await w.ChuanRenCases.store.remove(r2.id); await w.ChuanRenCases.store.remove(r3.id); await w.ChuanRenCases.refresh();
    d.querySelector('#caseTabSeg button[data-tab="stats"]').click(); }
  console.log('✓ AI 盲标代填：与时间无关不计应期、方位与失物几项、手填优先、旧案例补判');
  // 后台判读：AI 卡住时归档照样立刻完成；等的时候改了实况，旧判读作废、用新实况重判；手改过的三项不被盖掉；格式坏了自动重问一次
  { const S = w.ChuanRenCases.store, recs = await S.list(), r0 = recs[0], nn = JSON.parse(JSON.stringify(r0));
    nn.id = r0.id + 'Q'; nn.question = '包裹会到吗'; nn.feedback = null; await S.save(nn);
    w.eval(`window._bgOrig = LLM.chat; window._gate = []; window._seenU = []; LLM.chat = (s, u, a, b) => /标注员/.test(s)
      ? new Promise((res) => { window._seenU.push(u); window._gate.push(res); }) : window._bgOrig(s, u, a, b);`);
    const good = (h) => '{"isYesNo":true,"event":"包裹到","want":"hope","happened":"' + h + '","timed":true,}';   // 尾逗号照收
    const waitN = async (n) => { for (let i = 0; i < 60 && w._gate.length < n; i++) await sleep(20); assert(w._gate.length === n, '标注员调用次数不对：' + w._gate.length); };
    d.querySelector('#caseTabSeg button[data-tab="open"]').click(); await w.ChuanRenCases.refresh();
    let b = d.querySelector(`.fb[data-id="${nn.id}"]`);
    b.querySelector('[data-k="note"]').value = '没到'; b.querySelector('input[value="happened"]').checked = true;
    b.querySelector('button[data-act="archive"]').click();
    await waitN(1);
    assert((await S.get(nn.id)).feedback.archived && !d.querySelector(`.fb[data-id="${nn.id}"]`), 'AI 没回时归档未完成');
    assert(/AI 判读中，还有 1 条/.test(d.getElementById('caseJobTag').textContent), '没显示后台判读');
    d.querySelector('#caseTabSeg button[data-tab="done"]').click();
    b = d.querySelector(`.fb[data-id="${nn.id}"]`);
    assert(/AI 判读中/.test(b.querySelector('.lab').textContent), '卡片没显示判读中');
    b.querySelector('[data-k="note"]').value = '更正：到了'; b.querySelector('button[data-act="archive"]').click();
    for (let i = 0; i < 60 && (await S.get(nn.id)).feedback.note !== '更正：到了'; i++) await sleep(20);
    await sleep(50); w._gate[0](good('no'));
    await waitN(2);
    assert(!(await S.get(nn.id)).feedback.labels && /更正：到了/.test(w._seenU[1]), '旧实况的判读没作废');
    w._gate[1]('{"isYesNo":true,"want":"ho');
    await waitN(3);
    assert(/上一次的回答不能用：回答没写完/.test(w._seenU[2]), '格式坏了没重问');
    // 正在写字的卡片：判读回来不冲掉没存的字
    d.querySelector(`.fb[data-id="${nn.id}"] [data-k="note"]`).value = '更正：到了，还没写完';
    w._gate[2](good('yes'));
    for (let i = 0; i < 60 && !(await S.get(nn.id)).feedback.labels; i++) await sleep(20);
    await sleep(50);
    const f = (await S.get(nn.id)).feedback, b2 = d.querySelector(`.fb[data-id="${nn.id}"]`);
    assert(f.labels.happened === 'yes' && f.aiFill, '重判未存');
    assert(b2.querySelector('[data-k="note"]').value === '更正：到了，还没写完' && /发生了/.test(b2.querySelector('.lab').textContent), '判读回来冲掉了没存的字，或没更新判读栏');
    assert(!d.getElementById('caseJobTag').textContent, '后台判读做完仍显示进行中');
    w.eval('LLM.chat = window._bgOrig'); await S.remove(nn.id); await w.ChuanRenCases.refresh();
    d.querySelector('#caseTabSeg button[data-tab="stats"]').click();
    console.log('✓ 后台判读：归档不等 AI，改实况重判，格式坏了自动重问，不冲掉没存的字'); }
  // 离题检测与问法提示
  assert(w.QimenReading.offChart('石头是自然界中的矿物集合体，建议寻求专业的心理健康顾问的建议。').off === true, '离题回复未判出');
  assert(w.QimenReading.offChart('用神生门落艮八宫，乘天任、值符，旺相不空；日干落震三宫。').off === false, '照盘回复误判离题');
  assert(d.getElementById('aiOffChart') && d.getElementById('aiRetryBtn') && /不问事物的真假/.test(d.body.textContent), '缺离题提醒栏或问法提示');
  assert(/S3 类神九处〔探原 66、75〕/.test(d.getElementById('caseBody').textContent), '准确率页缺 S3');
  console.log('✓ 案例本：存（含 AI 解读）→ 只填实况与应验 → AI 盲标 → 准确率页');

  // 问句方向：怕发生之事要在提示词里点出；盼发生之事不点
  { const mFear = await AI.buildMessages(w._chuanrenCtx, '这次会不会被裁员');
    const mHope = await AI.buildMessages(w._chuanrenCtx, '这次投资能赚钱吗');
    assert(/⚠ \**问句方向/.test(mFear.user) && mFear.system.includes('【问句方向】'), '怕发生之事未点出');
    assert(!/⚠ \**问句方向/.test(mHope.user), '盼发生之事不该点出问句方向');
    console.log('✓ 问句方向：怕发生之事已点出'); }
  // 改了问句：旧解读标灰；存案例不收旧解读；检出怕发生之事时回填预选「怕」
  d.querySelector('#caseTabSeg button[data-tab="open"]').click();
  d.getElementById('aiQuestion').value = '这次会不会被裁员';
  d.getElementById('aiQuestion').dispatchEvent(new w.Event('input'));
  assert(d.getElementById('aiAnswer').classList.contains('ai-stale') && /问句已改/.test(d.getElementById('aiStatus').textContent), '改问句后旧解读未标灰');
  d.getElementById('caseSaveBtn').click();
  for (let i = 0; i < 40 && !/已存/.test(d.getElementById('caseSaveTag').textContent + '') ; i++) await sleep(50);
  for (let i = 0; i < 40 && !/问句已改/.test(d.getElementById('caseSaveTag').textContent); i++) await sleep(50);
  assert(/问句已改，未含/.test(d.getElementById('caseSaveTag').textContent), '改问句后仍收了旧解读：' + d.getElementById('caseSaveTag').textContent);
  console.log('✓ 改问句：旧解读标灰、不入案例');

  // AI 复盘：已归档案例写好实况 → 按复盘 → 假模型回 JSON → 存进案例并显示；准确率页有复盘汇总
  d.querySelector('#caseTabSeg button[data-tab="done"]').click();
  { let card = d.querySelector('.case-card .fb');
    card.querySelector('[data-k="note"]').value = '没赚到，亏了三千';
    card.querySelector('input[value="not_happened"]').checked = true;
    { // 实际应期误填为今天（起局在多日之前）：先提醒、不存；清空后照常归档
      const t = new Date(), p2 = (n) => String(n).padStart(2, '0');
      card.closest('.case-card').querySelector('details.fb-more').open = true;
      card.querySelector('[data-k="date"]').value = `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
      card.querySelector('button[data-act="archive"]').click();
      await sleep(100);
      assert(/实际应期填的是今天/.test(card.querySelector('[data-k="fbtag"]').textContent), '误填今天应提醒：' + card.querySelector('[data-k="fbtag"]').textContent);
      card.querySelector('[data-k="date"]').value = '';
      console.log('✓ 实际应期误填今天：先提醒、不存'); }
    card.querySelector('button[data-act="archive"]').click();
    for (let i = 0; i < 40 && !/没赚到/.test(d.getElementById('caseBody').innerHTML); i++) await sleep(50);
    w.eval(`LLM.chat = async (s, u) => (window._rvUser = u, JSON.stringify({ misreads: [{ claim: '可成。', basedOn: 'r8', actual: '亏了三千', why: '只看了生门旺相' }],
      verdict: 'partly_derivable', correction: '用神宫虽旺，规则 8 两边同吉却挂在旬空……', misweighted: [{ itemId: 'yong', how: 'overrated', why: '旺而有阻' }],
      lesson: '用神旺不等于得财', observations: [] }))`);
    card = d.querySelector('.case-card .fb');
    assert(/规则对错/.test(card.textContent), '缺规则对错');
    card.querySelector('button[data-act="review"]').click();
    for (let i = 0; i < 60 && !d.querySelector('.rv-box'); i++) await sleep(50);
    const box = d.querySelector('.rv-box');
    assert(box && /断错分析/.test(box.textContent) && /可成。/.test(box.textContent) && /部分可断出/.test(box.textContent) && /下次留意/.test(box.textContent),
      '复盘未显示：' + (d.querySelector('[data-k="rvtag"]') || {}).textContent);
    assert((await w.ChuanRenCases.store.list()).some((r) => r.review && r.review.verdict === 'partly_derivable'), '复盘未存进案例');
    assert(!/未能重排/.test(box.textContent), '复盘时未能重排当时的盘');
    assert(/- tl-fadian ｜ 六壬推理·发端门·初传/.test(w._rvUser) && /- tl-he ｜ 六壬推理·合看/.test(w._rvUser), '复盘条目缺六壬推理');
    d.querySelector('#caseTabSeg button[data-tab="stats"]').click();
    assert(/复盘汇总（1 例）/.test(d.getElementById('caseBody').textContent) && /规则8/.test(d.getElementById('caseBody').textContent), '准确率页缺复盘汇总');
    console.log('✓ AI 复盘：断错分析、当时该怎么断、偏差、心得已存进案例；准确率页有复盘汇总'); }
  // 复盘心得：同一张盘再排一次，应列出刚复盘的这一例的心得，并可打开该案例
  { d.getElementById('castBtn').click();
    for (let i = 0; i < 60 && !/用神旺不等于得财/.test(d.getElementById('xindePanel').textContent); i++) await sleep(50);
    const xp = d.getElementById('xindePanel');
    assert(/用神旺不等于得财/.test(xp.textContent) && /单案·未经检验/.test(xp.textContent) && /同盘＋同课/.test(xp.textContent) && /九宫门星神干全同/.test(xp.textContent) && /四课三传全同/.test(xp.textContent), '复盘心得未列出同盘同课：' + xp.textContent.slice(0, 300));
    xp.querySelector('.xd-open').click();
    for (let i = 0; i < 40 && !d.querySelector('.case-card[open]'); i++) await sleep(50);
    assert(d.querySelector('.case-card[open]'), '「打开这个案例」未展开该案例');
    // 载入这一例本身：不把自己列成同盘
    { const c = (await w.ChuanRenCases.store.list()).find((r) => r.review && r.review.lesson); w.ChuanRenApp.loadCase(c);
      for (let i = 0; i < 40 && !/没有与本盘同盘或同课/.test(d.getElementById('xindePanel').textContent); i++) await sleep(50);
      assert(/没有与本盘同盘或同课/.test(d.getElementById('xindePanel').textContent), '载入案例时把它自己列成同盘'); d.getElementById('castBtn').click(); await sleep(50); }
    console.log('✓ 复盘心得：只列同盘、同课的已复盘案例，写明相同与不同，可打开该案例，不列自己'); }
  // 判读不对可手改：改成怕发生 → 记为手改，如愿翻转
  d.querySelector('#caseTabSeg button[data-tab="done"]').click();
  { const card = d.querySelector('.case-card .fb');
    card.querySelector('[data-lab="want"]').value = 'fear';
    card.querySelector('[data-lab="happened"]').value = 'no';
    card.querySelector('button[data-act="label-save"]').click();
    for (let i = 0; i < 40 && !/你改过/.test(d.getElementById('caseBody').textContent); i++) await sleep(50);
    assert(/怕它发生 · 没发生/.test(d.getElementById('caseBody').textContent) && /如愿/.test(d.querySelector('.case-card .lab').textContent), '手改判读未生效');
    console.log('✓ 判读手改：盼怕、发生可改，如愿随之重算'); }

  // 万年历：打开 → 月历格子 → 点一天看四柱时辰 → 用此日排盘、设为年命
  d.getElementById('calBtn').click();
  { const cp = d.getElementById('calPanel');
    assert(cp.style.display === 'block' && cp.querySelectorAll('.cal-c').length % 7 === 0 && cp.querySelectorAll('.cal-c').length >= 28, '万年历未打开或格子不对');
    cp.querySelector('select[data-cal="y"]').value = '2024'; cp.querySelector('select[data-cal="y"]').dispatchEvent(new w.Event('change', { bubbles: true }));
    cp.querySelector('select[data-cal="m"]').value = '2'; cp.querySelector('select[data-cal="m"]').dispatchEvent(new w.Event('change', { bubbles: true }));
    assert(/立春 4 日/.test(cp.textContent) && /癸卯 → 甲辰/.test(cp.textContent), '2024 年 2 月应见立春与年柱换年');
    cp.querySelector('.cal-c[data-date="2024-02-04"]').click();
    assert(/16:27 交立春/.test(d.getElementById('calDay').textContent) && d.querySelectorAll('#calDay button[data-cal="nm"]').length === 2, '立春当天应分交节前后两个年命');
    cp.querySelector('.cal-c[data-date="2024-02-03"]').click();
    assert(/年柱 癸卯/.test(d.getElementById('calDay').textContent) && /夜子/.test(d.getElementById('calDay').textContent), '立春前一天年柱应为癸卯');
    d.querySelector('#calDay button[data-cal="nm"]').click();
    assert(d.getElementById('inNmGan').value === '癸' && d.getElementById('inNmZhi').value === '卯', '设为年命未生效');
    d.querySelector('.cal-c[data-date="2024-02-10"]').click();
    d.querySelector('#calDay button[data-cal="use"]').click();
    assert(d.getElementById('inDate').value === '2024-02-10' && cp.style.display === 'none' && /2024-02-10/.test(d.getElementById('basicInfo').textContent), '用此日排盘未生效');
    d.getElementById('calBtn').click();
    assert(cp.querySelector('.cal-grid') && cp.querySelector('#calFindBox'), '万年历应同时有月历与四柱反查');
    const pick = (k, v) => { const e = cp.querySelector(`select[data-cal="${k}"]`); e.value = v; e.dispatchEvent(new w.Event('change', { bubbles: true })); };
    pick('fy', '丙午');
    assert([...cp.querySelectorAll('select[data-cal="fm"] option')].map((o) => o.value).join(' ') === '庚寅 辛卯 壬辰 癸巳 甲午 乙未 丙申 丁酉 戊戌 己亥 庚子 辛丑', '丙年月柱应按五虎遁列 12 个');
    pick('fm', '戊戌'); pick('fd', '丁丑');
    assert([...cp.querySelectorAll('select[data-cal="fh"] option')].length === 13, '时柱应为不限加 12 个');
    pick('fh', '乙巳');
    cp.querySelector('button[data-cal="find"]').click();
    assert(/共 3 处/.test(d.getElementById('calFind').textContent) && /2026-10-30/.test(d.getElementById('calFind').textContent), '四柱反查不对：' + d.getElementById('calFind').textContent);
    d.querySelector('#calFind button[data-cal="use"][data-date="2026-10-30"]').click();
    assert(d.getElementById('inDate').value === '2026-10-30' && d.getElementById('inTime').value === '10:00' && /丙午 戊戌 丁丑 乙巳/.test(d.getElementById('basicInfo').textContent), '反查后排盘四柱不对：' + d.getElementById('basicInfo').textContent);
    console.log('✓ 万年历：月历、立春换年、四柱时辰、设为年命、用此日排盘、四柱反查'); }

  d.querySelector('#viewSeg button[data-view="qimen"]').click();
  assert(!d.querySelector('.cr-board') && d.querySelectorAll('#chart .gong').length === 9, '只看奇门：应无外圈');
  console.log('✓ 只看奇门：外圈收起');
  // 载入盘局：照存档重排这一盘、显示存档的 AI 解读；问句没改不另存
  { const recs = await w.ChuanRenCases.store.list(), r0 = recs.find((x) => x.ai && x.ai.answer);
    assert(r0, '应有一例含 AI 解读的案例');
    d.getElementById('inDate').value = '2020-01-01'; d.getElementById('inTime').value = '08:00'; d.getElementById('aiQuestion').value = '别的问句';
    w.ChuanRenApp.cast(); await sleep(50);
    await w.ChuanRenCases.openCase(r0.id); await sleep(50);
    const lb = d.querySelector(`button[data-load="${r0.id}"]`);
    assert(lb && /载入盘局与 AI 解读/.test(lb.textContent), '案例缺「载入盘局」按钮');
    lb.click(); await sleep(100);
    const ctx = w._chuanrenCtx;
    assert(d.getElementById('inDate').value + ' ' + d.getElementById('inTime').value === r0.input.date, '起盘时间未载入');
    assert(d.getElementById('aiQuestion').value === r0.question, '问句未载入');
    assert(ctx.pan.siZhu.day === r0.chart.siZhu.day && ctx.pan.siZhu.time === r0.chart.siZhu.time && ctx.loadedFrom === r0.id, '重排的盘与存档不符');
    assert(!d.getElementById('loadedNote').hidden && /已载入案例/.test(d.getElementById('loadedText').textContent), '缺载入提示');
    assert(/案例存档的 AI 解读/.test(d.getElementById('aiAnswer').textContent) && d.getElementById('aiAnswer').textContent.replace(/\s+/g, '').includes(r0.ai.answer.replace(/[#*\s]/g, '').slice(0, 6)), '未显示存档的 AI 解读');
    const n0 = (await w.ChuanRenCases.store.list()).length;
    d.getElementById('caseSaveBtn').click(); await sleep(100);
    assert((await w.ChuanRenCases.store.list()).length === n0 && /不另存/.test(d.getElementById('caseSaveTag').textContent), '载入的盘不应另存一份');
    // 自己再排盘（改时间），就不再算是那一例
    d.getElementById('loadedBack').click(); await sleep(50);
    assert(d.getElementById('loadedNote').hidden && !w._chuanrenCtx.loadedFrom, '回到现在后应清掉载入状态');
    d.querySelector('#caseTabSeg button[data-tab="stats"]').click(); await sleep(50);
    console.log('✓ 载入盘局：照存档重排、显示存档 AI 解读、不重复存、回到现在'); }

  assert(!errors.length, '页面报错：' + errors.join(' / '));
  // 同类旧案提示：只在四类问句出现，断语与多数相反时点明；不进提示词
  { const S = w.ChuanRenCases.store, r0 = (await S.list())[0], c = JSON.parse(JSON.stringify(r0)); c.id = r0.id + 'D'; c.question = '钥匙不见了，还能找到吗？'; c.feedback = null;
    c.ai = { answer: '断。\n【奇门断】所问之事：不会发生；在何处：—；应期：—', model: 'x' }; c.aiLr = { answer: '断。\n【六壬断】所问之事：会发生；在何处：—；应期：—', model: 'x' };
    w.ChuanRenApp.loadCase(c); const box = d.getElementById('aiCmp');
    assert(/同类旧案/.test(box.textContent) && /奇门断与同类多数相反/.test(box.textContent) && !/六壬断与同类/.test(box.textContent), '同类旧案提示不对：' + box.textContent);
    c.question = '这次投资能赚钱吗'; w.ChuanRenApp.loadCase(c); assert(!/同类旧案/.test(box.textContent), '不属四类也报底率');
    const pm = await AI.buildMessages(w._chuanrenCtx, '钥匙不见了，还能找到吗？'); assert(!/同类旧案|底率/.test(pm.user + pm.system), '底率进了提示词');
    d.getElementById('castBtn').click();
    console.log('✓ 同类旧案提示：四类才报，相反时点明，不进提示词'); }
  console.log('冒烟通过，无脚本报错。');
  w.close(); srv.close();
})().catch((e) => { console.error(process.env.SMOKE_STACK ? e.stack : e.message); process.exit(1); });
