// 影子追踪 v3：判法照 docs/SHADOW-v3.md
const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global.window || {};
require('../vendor/qimen-pwa/engine.bundle.js');
const QM = global.window.QM;
const WS = require('../vendor/qimen-pwa/core/wangshuai.js');
const S3 = require('../core/shadow3.js');
const CB = require('../core/casebook.js');

const zhuan = (iso, purpose) => QM.qimen.calculate(new Date(iso), { type: '四柱', method: '时家', purpose: purpose || '综合', location: '默认位置' });

test('伏吟：转盘星伏吟与「值符落本宫」逐时辰一致；门伏吟按八门本宫', () => {
  const t0 = Date.parse('2026-03-01T00:30:00+08:00');
  let seen = 0;
  for (let i = 0; i < 24 * 20; i += 2) {
    const c = zhuan(new Date(t0 + i * 3600e3).toISOString());
    const f = S3.fuYin(c);
    assert.equal(f.xing, String(c.zhiFuGong) === String(c.zhiFuYuanGong));
    if (f.men) assert.ok(['1', '2', '3', '4', '6', '7', '8', '9'].every((g) => c.baMen[g].startsWith(S3.HOME_MEN[g])));
    if (f.xing) seen++;
  }
  assert.ok(seen > 0);
});

test('Q1 只在失物；空亡或伏吟触发；用神未落宫不投；飞盘不立', () => {
  const c = zhuan('2026-11-30T09:10:00+08:00', '失物'), ws = WS.analyze(c);
  const fy = S3.fuYin(c);
  for (const Y of ['1', '2', '3', '4', '6', '7', '8', '9']) {
    const q = S3.evaluate({ school: 'zhuanpan', chart: c, ws, Y, domain: 'lost_item' }).Q1;
    assert.equal(q.kong, !!ws.gongs[Y].kongWang);
    assert.equal(q.fired, q.kong || fy.xing || fy.men);
  }
  assert.equal(S3.evaluate({ school: 'zhuanpan', chart: c, ws, Y: '', domain: 'lost_item' }).Q1.fired, false);
  assert.equal(S3.evaluate({ school: 'zhuanpan', chart: c, ws, Y: '3', domain: 'wealth' }).Q1, null);
  assert.equal(S3.evaluate({ school: 'feipan', chart: c, ws, Y: '3', domain: 'lost_item' }).reason, '飞盘本版不立');
});

test('Q2 五项任一成立即触发，各项分开记', () => {
  const c = zhuan('2026-11-30T09:10:00+08:00', '健康'), ws = WS.analyze(c);
  for (const Y of ['1', '2', '3', '4', '6', '7', '8', '9']) {
    for (const c1 of [{ zhi: '午', jiang: '螣蛇', liuQin: '鬼' }, { zhi: '寅', jiang: '青龙', liuQin: '父母' }]) {
      const q = S3.evaluate({ school: 'zhuanpan', chart: c, ws, Y, domain: 'health', c1 }).Q2;
      const xg = (c.jiuGongAnalysis[Y].keYing || {}).jiXiong === 'xiong';
      assert.equal(q.xiongGe, xg);
      assert.equal(q.sheGui, c1.jiang === '螣蛇');
      assert.equal(q.ruiHu, c.baShen[q.rui] === '白虎');
      assert.equal(q.fired, q.ruiHu || q.menPo || q.jiXing || q.xiongGe || q.sheGui);
    }
  }
});

// 造案例
const mk = (id, at, o) => ({ id, createdAt: at, question: 'q' + id, input: { date: '2026-12-02 10:00', ui: o.ui || '失物' },
  shadow3: { v: 'chuanren-shadow-v3', Q1: o.Q1 || null, Q2: o.Q2 || null },
  ai: o.ai ? { answer: 'x' } : null,
  feedback: { archived: true, note: 'n' + id, verdict: o.verdict || 'happened', labels: { type: 'yesno', want: 'hope', happened: o.happened } } });

test('计分：同批触发题上比这条与 AI 谁对得多；到 10 题才判', () => {
  const recs = [];
  // 10 题失物触发：实际 8 找到、2 没找到；AI 断对 4 题（verdict happened＝AI 对）
  for (let i = 0; i < 10; i++) recs.push(mk('a' + i, '2026-12-02T00:00:00.000Z', { Q1: { fired: true }, ai: true,
    happened: i < 8 ? 'yes' : 'no', verdict: i < 4 ? 'happened' : 'not_happened' }));
  recs.push(mk('b', '2026-12-02T00:00:00.000Z', { Q1: { fired: false }, ai: true, happened: 'yes' }));
  recs.push(mk('old', '2026-11-20T00:00:00.000Z', { Q1: { fired: true }, ai: true, happened: 'yes' }));   // 冻结前，只进回看
  const s = S3.stats(recs, CB);
  const q = s.test.Q1;
  assert.equal(q.n, 10);
  assert.equal(q.ruleRight, 8);
  assert.equal(q.aiRight, 4);
  assert.ok(Math.abs(q.diff - 0.4) < 1e-9);
  assert.equal(q.reached.label, '第一次评估');
  assert.equal(q.verdict, '通过');
  assert.equal(s.lookback.Q1.fired, 1);
});

test('规格登记：冻结日与分界一致', () => {
  assert.equal(S3.SPEC.cutoff.slice(0, 10), S3.SPEC.frozenAt);
});
