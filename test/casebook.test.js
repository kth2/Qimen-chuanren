const test = require('node:test');
const assert = require('node:assert/strict');
const CB = require('../core/casebook.js');

function rec(i, { want = 'hope', hap = 'yes', ai = 'wish', votes = {}, note } = {}) {
  return { id: 'c' + i, question: '问' + i, feedback: { archived: true, type: 'yesno', want, happened: hap, aiVerdict: ai, note: note || '况' + i },
    votes: [1, 2, 3, 4, 5, 6].map((k) => ({ rule: k, applicable: votes[k] != null, vote: votes[k] || 0 })), wuxing: null };
}

test('如愿：盼的发生、怕的没发生', () => {
  assert.equal(CB.outcome(rec(1, { want: 'hope', hap: 'yes' })), true);
  assert.equal(CB.outcome(rec(1, { want: 'fear', hap: 'yes' })), false);
  assert.equal(CB.outcome(rec(1, { want: 'fear', hap: 'no' })), true);
  assert.equal(CB.outcome(rec(1, { hap: '?' })), null);
  assert.equal(CB.outcome(rec(1, { hap: 'partial' })), null);
});

test('平衡准确率、同题去重、弃权不计', () => {
  const rs = [rec(1, { votes: { 1: 1 } }), rec(2, { votes: { 1: 1 } }), rec(3, { hap: 'no', votes: { 1: -1 } }), rec(4, { hap: 'no', votes: { 1: 1 } }),
    rec(5, { votes: {} }), Object.assign(rec(6, { votes: { 1: 1 } }), { question: '问1', feedback: Object.assign(rec(1).feedback) })];
  const s = CB.stats(rs);
  assert.equal(s.yesno, 5);                       // 例6 与例1 同题同实况，去重
  assert.equal(s.rules[1].n, 4);                  // 例5 弃权
  assert.equal(s.rules[1].balanced, (1 + 0.5) / 2);
  assert.equal(s.rules[1].verdict, null);         // 未到评估点不下结论
});

test('到第一次评估点才给判定', () => {
  const rs = [];
  for (let i = 0; i < 40; i++) {
    const wish = i % 2 === 0;
    rs.push(rec(i, { hap: wish ? 'yes' : 'no', ai: i % 4 === 0 ? 'unwish' : (wish ? 'wish' : 'unwish'), votes: { 3: wish ? 1 : -1, 6: 1 } }));
  }
  const s = CB.stats(rs);
  assert.equal(s.stage.reached.n, 40);
  assert.equal(s.rules[3].balanced, 1);
  assert.equal(s.rules[3].verdict, '通过');       // 100% ≥ AI 75% + 5
  assert.equal(s.rules[6].verdict, '停止');       // 恒 +1：50% < AI
});

test('v2：规则 8 对「实况发生」计分而非如愿；规则账本按版本主号分开；规则 7 计应期命中', () => {
  const mk = (i, o) => {
    const r = rec(i, o);
    r.rulesVersion = o.ver || '2.0.0';
    r.votes.push({ rule: 7, applicable: true, vote: 0, method: 'm7' in o ? o.m7 : 'qimen-first', picks: ['子', '午'] }, { rule: 8, applicable: o.v8 != null, vote: o.v8 || 0 });
    if (o.day) r.feedback.actualDayZhi = o.day;
    return r;
  };
  const rs = [
    mk(1, { want: 'fear', hap: 'yes', v8: 1, day: '午' }),   // 怕的事发生：不如愿，但规则 8 判发生——判对
    mk(2, { want: 'hope', hap: 'no', v8: -1, day: '丑' }),   // 规则 8 判不发生——判对
    mk(3, { want: 'hope', hap: 'yes', v8: 1, ver: '1.0.0-dev' }), // v1 记录：不计入规则账本
    mk(4, { want: 'hope', hap: 'yes', day: '子', m7: '' }),       // 规则 7 旧法（四法等权）记录：不计
  ];
  const s = CB.stats(rs, { rulesVersion: '2.0.0' });
  assert.equal(s.rules[8].n, 2);
  assert.equal(s.rules[8].acc, 1);
  assert.equal(s.rule7.n, 2);
  assert.equal(s.rule7.hit, 1);
  assert.equal(s.rule7.expect, +(2 * 2 / 12).toFixed(2));
  assert.equal(CB.stats(rs).rules[8].n, 3);   // 不给版本则全计（例 4 规则 8 弃权）
  assert.equal(CB.happened(rs[0]), true);
});

test('新版回填：AI 盲标的 labels 决定如愿与发生；AI 结论方向由应验程度推出；旧版勾选照认', () => {
  const mk = (verdict, labels, ai = true) => ({ id: 'n' + verdict, question: 'q' + verdict + JSON.stringify(labels), ai: ai ? { answer: 'x' } : null,
    feedback: { archived: true, note: 'n', verdict, labels }, votes: [] });
  const hopeYes = { type: 'yesno', want: 'hope', happened: 'yes', by: 'ai' };
  const fearYes = { type: 'yesno', want: 'fear', happened: 'yes', by: 'ai' };
  assert.equal(CB.outcome(mk('happened', hopeYes)), true);
  assert.equal(CB.outcome(mk('happened', fearYes)), false);
  assert.equal(CB.happened(mk('happened', fearYes)), true);
  assert.equal(CB.aiPred(mk('happened', hopeYes)), true);        // 应验：AI 断的方向＝实际如愿
  assert.equal(CB.aiPred(mk('not_happened', hopeYes)), false);   // 未应验：AI 断反了
  assert.equal(CB.aiPred(mk('opposite', fearYes)), true);
  assert.equal(CB.aiPred(mk('partial', hopeYes)), null);         // 部分应验不计方向
  assert.equal(CB.aiPred(mk('happened', hopeYes, false)), null); // 没有 AI 解读
  assert.equal(CB.outcome(mk('happened', null)), null);          // 未判读：不计分
  assert.equal(CB.outcome(mk('happened', { type: 'yesno', want: '?', happened: 'yes' })), null);
  const legacy = { id: 'L', question: 'L', feedback: { archived: true, type: 'yesno', want: 'hope', happened: 'no', aiVerdict: 'wish' } };
  assert.equal(CB.outcome(legacy), false);
  assert.equal(CB.aiPred(legacy), true);
  const s = CB.stats([mk('happened', hopeYes), mk('not_happened', fearYes), mk('partial', null)]);
  assert.equal(s.aiHit.n, 3);
  assert.equal(s.aiHit.avg, 0.5);
  assert.equal(s.unlabeled, 1);
  assert.equal(s.ai.n, 2);
  assert.equal(s.ai.acc, 0.5);
});

test('标注员提示只含问句与实况；输出严格校验', () => {
  const p = CB.labelPrompt('会不会被裁员', '名单出来了，没有我');
  assert.ok(p.user.includes('会不会被裁员') && p.user.includes('没有我'));
  assert.match(p.system, /看不到盘/);
  const ok = CB.parseLabel('```{"isYesNo":true,"event":"被裁员","want":"fear","happened":"no"}```');
  assert.deepEqual(ok, { ok: true, labels: { type: 'yesno', want: 'fear', happened: 'no', event: '被裁员' }, fill: { timed: null } });
  assert.equal(CB.parseLabel('{"isYesNo":"yes","want":"fear","happened":"no"}').ok, false);
  assert.equal(CB.parseLabel('{"isYesNo":true,"want":"maybe","happened":"no"}').ok, false);
  assert.equal(CB.parseLabel('无').ok, false);
});

test('同一次判读另标题目与时间有无关系、代填明说的方位与失物行人几项；不合法的只丢那一项', () => {
  const lost = CB.labelPrompt('钥匙能找到吗', '在东北角沙发缝找到', { domain: 'lost_item' });
  assert.match(lost.user, /wuZai/); assert.match(lost.user, /timed/); assert.match(lost.user, /不要从地名或常识推方向/);
  assert.doesNotMatch(CB.labelPrompt('会升职吗', '升了').user, /wuZai|renGui/);
  assert.match(CB.labelPrompt('他几时回', '周五回来了', { domain: 'traveler' }).user, /renGui/);
  const p = CB.parseLabel('{"isYesNo":true,"want":"hope","happened":"yes","timed":"false","dir":"东北","wuZai":"yes","zhaoHui":"maybe","weiZhi":"沙发缝","renGui":"yes"}', { domain: 'lost_item' });
  assert.equal(p.ok, true);
  assert.deepEqual(p.fill, { timed: false, dir: '东北', gong: 8, wuZai: 'yes', weiZhi: '沙发缝' });   // zhaoHui 不合法丢掉；renGui 不属失物
  const q = CB.parseLabel('{"isYesNo":false,"want":"?","happened":"?","timed":true,"dir":"上海"}');
  assert.deepEqual(q.fill, { timed: true });   // 方向只认八方
  assert.equal(CB.parseLabel('{"isYesNo":true,"want":"hope","happened":"yes","timed":"nope"}').fill.timed, null);
});

test('回填栏：手填优先，空着的用 AI 代填；判为与时间无关的不进应期账本', () => {
  const fb = (o) => ({ feedback: Object.assign({ archived: true, note: 'x' }, o) });
  assert.equal(CB.gongOf(fb({ actualGong: '3', aiFill: { gong: 8 } })), '3');
  assert.equal(CB.gongOf(fb({ actualGong: '', aiFill: { gong: 8 } })), '8');
  assert.deepEqual(CB.s8Of(fb({ s8: { wuZai: '?' }, aiFill: { wuZai: 'yes', zhaoHui: 'no' } })), { wuZai: '?', zhaoHui: 'no' });
  assert.equal(CB.timedOf(fb({ aiFill: { timed: false } })), false);
  assert.equal(CB.timedOf(fb({ aiFill: { timed: false }, timedSet: 'yes' })), true);   // 手改优先
  assert.equal(CB.timedOf(fb({})), null);
  assert.equal(CB.yingQiOk(fb({ actualDayZhi: '子', aiFill: { timed: false } })), false);
  assert.equal(CB.yingQiOk(fb({ actualDayZhi: '子' })), true);                         // 还没判的照旧收
  assert.equal(CB.yingQiOk(fb({ actualDayZhi: '子', aiFill: { timed: null } })), true);   // 看不出的照旧收
  assert.equal(CB.yingQiOk(fb({})), false);
  assert.equal(CB.needsLabel(fb({})), 'all');
  assert.equal(CB.needsLabel(fb({ labels: { type: 'other' } })), 'extra');
  assert.equal(CB.needsLabel({ feedback: { archived: true, note: 'x', type: 'yesno', want: 'hope', happened: 'yes' } }), 'extra');   // 旧版手填
  assert.equal(CB.needsLabel(fb({ labels: { type: 'other' }, aiFill: { timed: null, v: CB.FILL_V } })), '');
  assert.equal(CB.needsLabel(fb({ note: '' })), '');

  // 规则 7、规则 4：与时间无关的不计，另记题数；规则 5：AI 代填的方位计入并标出
  const r7 = (zhi, o) => Object.assign({ id: zhi + JSON.stringify(o), question: 'q' + zhi + JSON.stringify(o), rulesVersion: '2.3.0',
    votes: [{ rule: 7, applicable: true, picks: ['子'], method: 'qimen-first' },
      { rule: 5, applicable: true, secondGongs: [8], qimenGong: 1 }] }, fb(Object.assign({ actualDayZhi: zhi }, o)));
  const s = CB.stats([r7('子', {}), r7('丑', { aiFill: { timed: false } }), r7('子', { note: 'y', aiFill: { timed: true, gong: 8 } })], { rulesVersion: '2.3.0' });
  assert.deepEqual([s.rule7.n, s.rule7.hit, s.rule7.untimed], [2, 2, 1]);
  assert.deepEqual([s.rule5.n, s.rule5.second, s.rule5.byAi], [1, 1, 1]);
  assert.equal(s.pending, 3);   // 三条都还没判是非题三项
});

test('应期日期：AI 读到的要对得上日历与实况原文才收（实测几种写法）', () => {
  global.window = global.window || {};
  require('../vendor/qimen-pwa/engine.bundle.js');
  const QM = global.window.QM;
  const P = (d) => { const s = QM.qimen.calculate(new Date(d + 'T12:00'), { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' }).siZhu; return { day: s.day, month: s.month }; };
  const R = (raw, note, ask) => CB.resolveDate(raw, note, ask, P);
  assert.deepEqual(R({ date: '2026-11-02', gz: '庚辰' }, '11月2号戌月庚辰日谈成了。', '2026-09-22 13:27'), { date: '2026-11-02', dayZhi: '辰', how: '公历' });
  assert.equal(R({ date: '2026-08-28' }, '8.28日（甲戌日申时）找到了', '2026-08-22').date, '2026-08-28');
  assert.equal(R({ date: '2026-11-26' }, 'B:当日戌时找到', '2026-11-26 18:04').date, '2026-11-26');
  assert.equal(R({ date: '2026-02-22' }, '第二天应凶。', '2026-02-21 10:26').date, '2026-02-22');
  assert.equal(R({ date: '2026-11-11', gz: '己丑' }, '11号己丑日未时出生', '2026-11-10').date, '2026-11-11');   // 只写日，限当月下月
  assert.deepEqual(R({ gz: '癸未', gzMonth: '戊戌' }, '戊戌月癸未日领证结婚。', '2026-08-01'), { date: '2026-11-05', dayZhi: '未', how: '干支' });
  assert.equal(R({ gz: '丁丑', gzMonth: '丙申' }, '丙申月，丁丑日，酉时', '2026-08-19').date, '2026-08-31');
  assert.equal(R({ date: '2023-07-31', gz: '庚寅' }, '庚寅日（六月十四）', '2023-07-20').how, '干支');       // 农历写法：靠日柱对上
  assert.match(R({ date: '2026-05-13' }, '13号就到了', '2026-05-14').reject, /早于起盘/);                  // 问已发生之事
  assert.match(R({ date: '2026-11-02', gz: '辛巳' }, '11月2号辛巳日', '2026-09-22').reject, /对不上/);
  assert.match(R({ date: '2026-11-03' }, '11月2号谈成', '2026-09-22').reject, /找不到这个日期/);          // 编出来的不收
  assert.equal(R({ gz: '辛酉' }, '辛酉日', '2026-10-09'), null);                                           // 只有干支日，定不到哪天
  assert.equal(R({ gz: '甲申', gzMonth: '戊戌' }, '甲申日', '2026-11-03'), null);                          // 月不在原文里
});

test('应期：手填优先，空着用 AI 代填；手填与实况不同记一条提醒；旧版代填要补判', () => {
  const fb = (o) => ({ feedback: Object.assign({ archived: true, note: 'x', labels: { type: 'other' } }, o) });
  const a = { v: CB.FILL_V, timed: true, date: '2026-11-02', dayZhi: '辰' };
  assert.equal(CB.dateOf(fb({ aiFill: a })), '2026-11-02');
  assert.equal(CB.dayZhi(fb({ aiFill: a })), '辰');
  assert.equal(CB.dayZhi(fb({ actualDate: '2026-10-29', actualDayZhi: '子', aiFill: a })), '子');
  assert.equal(CB.dateConflict(fb({ actualDate: '2026-10-29', actualDayZhi: '子', aiFill: a })), '2026-11-02');
  assert.equal(CB.dateConflict(fb({ actualDate: '2026-11-02', actualDayZhi: '辰', aiFill: a })), '');
  assert.equal(CB.yingQiOk(fb({ aiFill: a })), true);
  assert.equal(CB.needsLabel(fb({ aiFill: { timed: true } })), 'extra');   // v1 代填：再补判一次读应期
  assert.equal(CB.needsLabel(fb({ aiFill: a })), '');
  const r7 = (o) => Object.assign({ id: JSON.stringify(o), question: 'q' + JSON.stringify(o), rulesVersion: '2.3.0',
    votes: [{ rule: 7, applicable: true, picks: ['辰'], method: 'qimen-first' }] }, fb(o));
  const s = CB.stats([r7({ aiFill: a }), r7({ actualDate: '2026-10-29', actualDayZhi: '子', aiFill: a, note: 'y' })], { rulesVersion: '2.3.0' });
  assert.deepEqual([s.rule7.n, s.rule7.hit, s.rule7.byAi, s.conflicts], [2, 1, 1, 1]);
});

test('标注员提示带起盘日期与应期一项', () => {
  const p = CB.labelPrompt('能谈成吗', '11月2号谈成', { askDate: '2026-09-22 13:27' });
  assert.match(p.user, /【起盘】2026-09-22 13:27/);
  assert.match(p.user, /yqDate/);
  const q = CB.parseLabel('{"isYesNo":true,"want":"hope","happened":"yes","timed":true,"yqDate":"2026-11-02","yqGz":"庚辰","yqGzMonth":"戌"}');
  assert.deepEqual(q.fill.yqRaw, { date: '2026-11-02', gz: '庚辰', gzMonth: '戌' });
  assert.equal(CB.parseLabel('{"isYesNo":true,"want":"hope","happened":"yes","yqDate":"11月2号","yqGz":"庚"}').fill.yqRaw, undefined);
});

test('规则 7 评估口径：检验集只计 2026-11-05 起录入；≥40 题才判；1.5 倍且 p<0.05 通过，不多于瞎猜停止', () => {
  const rows = (n, hit, k) => Array.from({ length: n }, (_, i) => ({ p: k / 12, hit: i < hit }));
  assert.equal(CB.judgeR7(rows(39, 39, 1)).verdict, null);                      // 未到 40
  assert.equal(CB.judgeR7(rows(40, 10, 1)).verdict, '通过');                    // 10 对期望 3.33，3 倍
  assert.equal(CB.judgeR7(rows(40, 3, 1)).verdict, '停止');                     // 3 ≤ 3.33
  assert.equal(CB.judgeR7(rows(40, 5, 1)).verdict, '继续');                     // 1.5 倍但 p 不够小
  assert.equal(CB.judgeR7(rows(100, 10, 1)).verdict, '停止');                   // 第二次：10 对 8.33，不到 1.5 倍即停止
  const mk = (id, at, zhi) => ({ id, question: 'q' + id, createdAt: at, rulesVersion: '2.3.0',
    votes: [{ rule: 7, applicable: true, picks: ['子'], method: 'qimen-first' }],
    feedback: { archived: true, note: 'n' + id, actualDate: '2026-11-20', actualDayZhi: zhi } });
  const s = CB.stats([mk(1, '2026-11-04T10:00:00.000Z', '子'), mk(2, '2026-11-06T10:00:00.000Z', '子'), mk(3, '2026-11-07T10:00:00.000Z', '丑')], { rulesVersion: '2.3.0' });
  assert.deepEqual([s.rule7.n, s.rule7.test.n, s.rule7.test.hit], [3, 2, 1]);
});

test('应期日期 v3：实况写了干支日，日柱须相符（防年份推错）；回填里的「今天」不认', () => {
  global.window = global.window || {};
  require('../vendor/qimen-pwa/engine.bundle.js');
  const QM = global.window.QM;
  const P = (d) => { const s = QM.qimen.calculate(new Date(d + 'T12:00'), { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' }).siZhu; return { day: s.day, month: s.month }; };
  const note = '丙午年戌月己巳日辰时早上7：40去世了 ，10月22日，跟姥姥当年去世时同一天。';
  assert.match(CB.resolveDate({ date: '2023-10-22', gzMonth: '戌' }, note, '2023-08-10 08:21', P).reject, /己巳/);
  assert.equal(CB.resolveDate({ date: '2026-10-22' }, note, '2023-08-10 08:21', P).date, '2026-10-22');
  assert.match(CB.resolveDate({ date: '2026-11-03' }, '今天跌破$52。亏损10%。', '2026-11-03 15:29', P).reject, /找不到/);
  assert.equal(CB.resolveDate({ date: '2026-11-26' }, 'B:当日戌时找到', '2026-11-26 18:04', P).date, '2026-11-26');
});

test('「与时间有无关系」v3 定义：有一问要等以后见分晓即算有关；失物问能否找到算有关；择日算无关', () => {
  const u = CB.labelPrompt('钥匙能否找到？哪里找到？', '找到了').user;
  assert.match(u, /只要有一问/);
  assert.match(u, /失物问能否找到、何时找到都是 true/);
  assert.match(u, /问择日/);
  assert.doesNotMatch(u, /东西现在在哪/);   // v2 的这个例子把失物题带偏了
  assert.equal(CB.FILL_V, 3);
});

test('两份断语：结论行取最后一条；对照盲标的盼怕换成如愿与否；「不定」不计；同题对比', () => {
  assert.deepEqual(CB.parseDuan('上文……\n【六壬断】所问之事：不会发生；在何处：西方金属小盒里；应期：—', '六壬断'), { event: 'no', where: '西方金属小盒里', when: '' });
  assert.deepEqual(CB.parseDuan('【奇门断】所问之事：会发生；在何处：—；应期：酉、戌。', '奇门断'), { event: 'yes', where: '', when: '酉、戌' });
  assert.equal(CB.parseDuan('【奇门断】所问之事：会发生', '六壬断'), null);
  const mk = (id, want, happened, qm, lr) => ({ id, question: 'q' + id, createdAt: '2026-12-21T00:00:00Z', rulesVersion: '2.3.0',
    ai: { answer: '……\n【奇门断】所问之事：' + qm, model: 'm' }, aiLr: lr ? { answer: '【六壬断】所问之事：' + lr, model: 'm' } : null,
    feedback: { archived: true, note: 'n' + id, verdict: 'happened', labels: { type: 'yesno', want, happened } } });
  const r1 = mk(1, 'hope', 'yes', '会发生', '不会发生');   // 奇门对、六壬错
  const r2 = mk(2, 'fear', 'no', '会发生', '不会发生');    // 怕的事没发生：如愿；奇门断「会发生」＝不如愿 → 错；六壬对
  const r3 = mk(3, 'hope', 'no', '不会发生', '不定');      // 六壬不定不计
  const r4 = mk(4, 'hope', 'yes', '会发生', null);         // 没有六壬断
  assert.equal(CB.duanPred(r2, 'qm'), false);
  assert.equal(CB.duanPred(r2, 'lr'), true);
  assert.equal(CB.duanPred(r3, 'lr'), null);
  const d = CB.stats([r1, r2, r3, r4], { rulesVersion: '2.3.0' }).duan;
  assert.deepEqual([d.qm.n, d.lr.n, d.undecided, d.withLr], [4, 2, 1, 3]);
  assert.deepEqual(d.both, { n: 2, qm: 1, lr: 1, agree: 0, agreeRight: 0 });
});

test('存案例：有六壬断就另存 aiLr', () => {
  const ctx = { dateStr: '2026-12-20 08:00', school: 'zhuanpan', ui: '失物', pan: { siZhu: {}, juShu: null },
    res: { rules: [], version: '2.3.0', yueJiang: { yueJiang: '寅' }, liuren: { xunKong: [] }, sanChuan: { chuan: [], name: '' }, quYong: {} } };
  const r = CB.makeRecord({ id: 'x', now: '2026-12-20T00:00:00Z', ctx, question: '钥匙在哪', ai: { answer: '奇门', model: 'g', lr: { answer: '【六壬断】所问之事：不定', model: 'g' } } });
  assert.deepEqual(r.aiLr, { answer: '【六壬断】所问之事：不定', model: 'g' });
  assert.equal(CB.makeRecord({ id: 'y', now: '2026-12-20T00:00:00Z', ctx, question: 'q', ai: { answer: 'a', model: 'g' } }).aiLr, null);
});

test('结论行带「各问」：逐问取答案；旧格式没有就不给；提示词版本随案例存', () => {
  const p = CB.parseDuan('【奇门断】所问之事：会发生；在何处：③卧室；应期：午；各问：一＝②能找到｜二＝午日 12-10｜三＝③卧室', '奇门断');
  assert.deepEqual(p.each, [{ no: '一', ans: '②能找到' }, { no: '二', ans: '午日 12-10' }, { no: '三', ans: '③卧室' }]);
  assert.equal(p.where, '③卧室');
  assert.equal(CB.parseDuan('【奇门断】所问之事：会发生；在何处：—；应期：午', '奇门断').each, undefined);
});

test('漏写末行：照「直接回答」抄出结论行；已有末行或没有该节就不补', () => {
  const parts = [{ no: '一', kind: 'yes' }, { no: '二', kind: 'when' }, { no: '三', kind: 'where' }];
  const t = '直接回答\n一、②能找到（把握：中）。眼镜被遮盖而非丢失。\n二、12月8日至12月10日（把握：中）。首看……\n三、⑥楼上办公桌（把握：中）。\n\n为什么这样断\n一、别的';
  const p = CB.parseDuan(CB.deriveDuan(t, '奇门断', parts), '奇门断');
  assert.deepEqual([p.event, p.where, p.when], ['yes', '⑥楼上办公桌', '12月8日至12月10日']);
  assert.equal(p.each[0].ans, '②能找到');
  assert.equal(CB.parseDuan(CB.deriveDuan('## 直接回答\n一、**①找不到**（把握：低）', '奇门断', parts), '奇门断').event, 'no');
  assert.equal(CB.deriveDuan('【奇门断】所问之事：不定', '奇门断', parts), '');
  assert.equal(CB.deriveDuan('别的格式', '奇门断', parts), '');
});
