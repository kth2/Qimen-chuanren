const test = require('node:test');
const assert = require('node:assert/strict');
const RV = require('../core/review.js');

global.window = global.window || {};
require('../vendor/qimen-pwa/engine.bundle.js');
const QM = global.window.QM;

const CHART = QM.zhuanpanPredict.serializeChart(QM.qimen.calculate(new Date(2026, 9, 28, 15, 30), { type: '四柱', method: '时家', purpose: '财运', location: '默认位置' }));

function rec(o = {}) {
  return {
    id: 'c1', question: '这次投资能赚钱吗', framing: '', input: { ui: '财运', school: 'zhuanpan', date: '2026-10-28 15:30' },
    chart: { siZhu: {}, juShu: '' }, liuren: { yueJiang: '卯', keTi: '重审', sanChuan: ['午', '丑', '申'], xunKong: ['申', '酉'] },
    votes: [
      { rule: 1, applicable: false, vote: 0, verdict: '混' },
      { rule: 2, applicable: true, vote: -1, relation: '事克我' },
      { rule: 5, applicable: true, vote: 0, secondGongs: [3], qimenGong: 8 },
      { rule: 7, applicable: true, vote: 0, picks: ['未'], method: 'qimen-first' },
      { rule: 8, applicable: true, vote: 1, verdict: '两边同吉' },
      { rule: 9, applicable: true, vote: -1, verdict: '两边同凶' },
    ],
    wuxing: { score: 1, verdict: '如愿' },
    ai: { answer: '## 结论\n此财**可得**，生门旺相。\n\n应期在未日。', model: 'x' },
    feedback: Object.assign({ archived: true, type: 'yesno', want: 'hope', happened: 'no', aiVerdict: 'wish', note: '亏了三千', actualGong: '3', actualDayZhi: '酉' }, o.fb || {}),
  };
}
const LR = [{ id: 'ke', text: '四课：…' }, { id: 'sc', text: '三传：…' }, { id: 'gui', text: '贵人…' }, { id: 'xk', text: '六壬日旬空 申酉' }];

test('条目清单：九宫、值符、空亡、驿马、用神、总体、六壬四项、每条规则票、五行 v1，id 唯一', () => {
  const list = RV.items(rec(), CHART, LR);
  const ids = list.map((x) => x.id);
  for (const id of ['g1', 'g5', 'g9', 'zf', 'kw', 'ma', 'yong', 'zt', 'ke', 'sc', 'gui', 'xk', 'r1', 'r2', 'r5', 'r7', 'r8', 'r9', 'wx']) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(list.find((x) => x.id === 'r8').text, /\+1/);
  assert.match(list.find((x) => x.id === 'r1').text, /混/);
});

test('规则对错按实况确定性地算：规则 8 对发生，其余对如愿；规则 5 对方位，规则 7 对应期日支', () => {
  const by = Object.fromEntries(RV.ruleCheck(rec()).map((r) => [r.id, r.result]));
  assert.equal(by.ai, '错');      // 断如愿，实际没发生（盼的）→ 不如愿
  assert.equal(by.wx, '错');
  assert.equal(by.r1, '—');       // 混
  assert.equal(by.r2, '对');      // −1，实际不如愿
  assert.equal(by.r5, '对');      // 实际 3 宫在第二方位
  assert.equal(by.r7, '错');      // 实际酉日，所取未
  assert.equal(by.r8, '错');      // 断发生，实际没发生
  assert.equal(by.r9, '对');
  // 怕发生之事：没发生＝如愿；规则 8 仍对「发生」
  const fear = Object.fromEntries(RV.ruleCheck(rec({ fb: { want: 'fear' } })).map((r) => [r.id, r.result]));
  assert.equal(fear.ai, '对');
  assert.equal(fear.r8, '错');
  assert.equal(fear.r2, '错');
});

test('提示词：列条目与规则对错、附解读与实况，并写明不得新造断法、断不出就说', () => {
  const r = rec(), list = RV.items(r, CHART, LR);
  const { system, user } = RV.prompt(r, list);
  assert.match(system, /不新造断法/);
  assert.ok(user.includes('- r8 ｜ 规则8'));
  assert.ok(user.includes('规则8 类神入传：错'));
  assert.ok(user.includes('亏了三千'));
  assert.ok(user.includes('此财**可得**'));
  assert.match(user, /not_derivable/);
});

test('解析：原句须在解读里（容忍 Markdown 标记与空白）；条目 id 须存在；枚举不合法的丢弃', () => {
  const r = rec(), list = RV.items(r, CHART, LR);
  const out = '```json\n' + JSON.stringify({
    misreads: [
      { claim: '此财可得，生门旺相。', basedOn: 'yong', actual: '亏了', why: '高估生门' },   // 去掉 ** 后在解读里
      { claim: '必定大赚', basedOn: 'g8', actual: '亏了', why: '' },                       // 编造原句
      { claim: '应期在未日。', basedOn: 'r99', actual: '酉日', why: '' },                    // 依据不存在→清空
    ],
    verdict: 'partly_derivable', correction: '生门虽旺而空亡……', whyNotDerivable: 'x',
    misweighted: [{ itemId: 'kw', how: 'underrated', why: '空亡' }, { itemId: 'g8', how: 'bad', why: '' }, { itemId: 'zz', how: 'missed', why: '' }],
    lesson: '用神宫空亡先看虚实', observations: ['a', 'b', 'c', 'd'],
  }) + '\n```';
  const p = RV.parse(out, r, list);
  assert.ok(p.ok);
  assert.equal(p.misreads.length, 2);
  assert.equal(p.misreads[0].basedOn, 'yong');
  assert.equal(p.misreads[1].basedOn, '');
  assert.equal(p.misweighted.length, 1);
  assert.equal(p.whyNotDerivable, '');          // 非 not_derivable 不留
  assert.equal(p.observations.length, 3);
  assert.equal(p.dropped.length, 4);
  assert.equal(RV.parse('{"verdict":"maybe"}', r, list).ok, false);
  assert.equal(RV.parse('没有 JSON', r, list).ok, false);
  const nd = RV.parse('{"verdict":"not_derivable","correction":"x","whyNotDerivable":"盘上无相应之象"}', r, list);
  assert.equal(nd.correction, '');
  assert.equal(nd.whyNotDerivable, '盘上无相应之象');
});

test('无 AI 解读：断错分析一律丢弃', () => {
  const r = rec(); r.ai = null;
  const p = RV.parse(JSON.stringify({ verdict: 'derivable', correction: 'x', misreads: [{ claim: '此财可得', basedOn: '' }] }), r, RV.items(r, CHART, LR));
  assert.equal(p.misreads.length, 0);
});

test('并入与汇总：只加 review 一栏；按类别汇总断错与偏差', () => {
  const r = rec(), list = RV.items(r, CHART, LR);
  const p = RV.parse(JSON.stringify({ verdict: 'derivable', correction: 'x', misreads: [{ claim: '应期在未日。', basedOn: 'r7' }],
    misweighted: [{ itemId: 'g8', how: 'overrated', why: '' }], lesson: 'L' }), r, list);
  const r2 = RV.apply(r, p, { at: '2026-10-29T06:00:00Z', model: 'm', basedOnActual: '亏了三千' });
  assert.deepEqual(r2.feedback, r.feedback);
  assert.equal(r2.review.verdict, 'derivable');
  assert.ok(r2.review.ruleCheck.length > 0);
  const sm = RV.summarize([r2, rec()]);
  assert.equal(sm.n, 1);
  assert.deepEqual(sm.misreadBy[0], ['规则7 应期融合·穿壬', 1]);
  assert.deepEqual(sm.misweighted[0], ['奇门·宫中门星神干·高估', 1]);
  assert.equal(sm.lessons[0].lesson, 'L');
});

test('复盘对错：方位空着用 AI 代填并注明；判为与时间无关的题，规则 7 不计', () => {
  const ai = Object.fromEntries(RV.ruleCheck(rec({ fb: { actualGong: '', aiFill: { gong: 3, dir: '东' } } })).map((r) => [r.id, r]));
  assert.equal(ai.r5.result, '对');
  assert.match(ai.r5.why, /AI 从实况代填/);
  const un = Object.fromEntries(RV.ruleCheck(rec({ fb: { aiFill: { timed: false } } })).map((r) => [r.id, r]));
  assert.equal(un.r7.result, '—');
  assert.match(un.r7.why, /与时间无关/);
  const back = Object.fromEntries(RV.ruleCheck(rec({ fb: { aiFill: { timed: false }, timedSet: 'yes' } })).map((r) => [r.id, r.result]));
  assert.equal(back.r7, '错');   // 手改为与时间有关，照旧计
});

test('复盘对错：应期空着用 AI 从实况代填的日支并注明', () => {
  const by = Object.fromEntries(RV.ruleCheck(rec({ fb: { actualDayZhi: '', actualDate: '', aiFill: { date: '2026-10-31', dayZhi: '未' } } })).map((r) => [r.id, r]));
  assert.equal(by.r7.result, '对');
  assert.match(by.r7.why, /AI 从实况代填/);
});

test('复盘带六壬断：提示里附六壬断；断错原句可出自六壬断（标 liuren）；closer 只在有六壬断时收', () => {
  const r = rec();
  r.aiLr = { answer: '## 情状\n初传酉乘贵人，物在金属小盒。\n【六壬断】所问之事：会发生；在何处：西方金属小盒；应期：—', model: 'x' };
  const list = RV.items(r, { lr: LR });
  const pr = RV.prompt(r, list);
  assert.match(pr.user, /【当时的六壬断（另一份 AI 解读，只看六壬材料）】/);
  assert.match(pr.user, /closer/);
  const out = JSON.stringify({ verdict: 'derivable', correction: '照六壬初传断', misreads: [
    { claim: '初传酉乘贵人，物在金属小盒。', basedOn: '', actual: '对', why: '' }, { claim: '此财可得，生门旺相。', basedOn: '', actual: '亏了', why: '' }],
    misweighted: [], lesson: '', observations: [], closer: 'liuren' });
  const p = RV.parse(out, r, list);
  assert.equal(p.misreads.length, 2);
  assert.equal(p.misreads[0].side, 'liuren');
  assert.equal(p.misreads[1].side, undefined);
  assert.equal(p.closer, 'liuren');
  const r0 = rec();
  assert.doesNotMatch(RV.prompt(r0, RV.items(r0, { lr: LR })).user, /closer|六壬断/);
  assert.equal(RV.parse(out, r0, RV.items(r0, { lr: LR })).closer, '');   // 没有六壬断不收 closer
});

test('逐问比对与程序核对：有才写进提示；没答的不补，没有六壬断的记「实况没说」；汇总只数有定论的', () => {
  const r = rec(), list = RV.items(r, CHART, LR);
  const parts = [{ no: '一', ask: '能赚吗', options: [], kind: '是非' }, { no: '二', ask: '何时', options: [{ no: 'A', text: '本周' }], kind: '时间' }];
  const opts = { parts, wrong: [{ sign: '开门', saidName: '兑七', realName: '乾六' }] };
  const u = RV.prompt(r, list, opts).user;
  assert.match(u, /【分问】\n- 一、能赚吗\n- 二、何时　选项：A本周/);
  assert.match(u, /说开门在兑七宫，盘上在乾六宫/);
  assert.ok(!/【分问】|程序核对|"asks"/.test(RV.prompt(r, list).user));
  const p = RV.parse(JSON.stringify({ verdict: 'derivable', correction: 'x', asks: [{ no: '一', qimen: 'wrong', liuren: 'right', actual: '亏了' }, { no: '九', qimen: 'right' }] }), r, list, opts);
  assert.deepEqual(p.asks, [{ no: '一', kind: '是非', ask: '能赚吗', qimen: 'wrong', liuren: 'unknown', actual: '亏了' }]);
  const s = RV.summarize([RV.apply(r, p, {})]);
  assert.deepEqual(s.asks, { qimen: { n: 1, right: 0, half: 0 }, liuren: { n: 0, right: 0, half: 0 } });
});
