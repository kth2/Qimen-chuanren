const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../core/dilv.js');
const CB = require('../core/casebook.js');

test('问句归类：只认四类；寻人、官非、找工作、选项里的字眼不算', () => {
  const k = (q) => D.kindOf(q);
  assert.equal(k('车钥匙还能找到吗？'), 'shiwu');
  assert.equal(k('母猫跑丢了，还能找回来么？'), 'shiwu');
  assert.equal(k('刚才闯红灯，会不会被拍罚款？'), 'danyou');
  assert.equal(k('爷爷病重昏迷，吉凶如何？'), 'zhongbing');
  assert.equal(k('和前男友还能复合吗？'), 'fuhe');
  for (const q of ['四岁孩子走失，能不能找到？', '儿子会不会被判刑坐牢？', '要重新找一个工作室，能找到吗？', '这次投资能赚钱吗？', '人、船不见了，连人带船还能找到吗？',
    '问大概什么场景？\nA:有人跳水。\nB:交警抢救休克老人。', '儿子的婚姻状况？①在找新目标 ②争取复合 ③没结过婚', '']) assert.equal(k(q), '', q);
});
test('底率：合计两本旧案；不属四类回 null', () => {
  const x = D.lookup('耳机不见了，能找到吗？');
  assert.deepEqual([x.hit, x.n, x.good], [x.old[0] + x.cr[0], x.old[1] + x.cr[1], true]);
  assert.ok(x.hit / x.n > 0.8);
  assert.equal(D.lookup('会升职吗'), null);
  for (const K of Object.values(D.KINDS)) assert.equal((K.old[0] + K.cr[0]) / (K.old[1] + K.cr[1]) > 0.5, K.good, K.label);
});
test('D2：时干宫八神；甲时按所遁之仪；飞盘不立', () => {
  const ch = (time, gan, shen) => ({ siZhu: { time }, jiuGongAnalysis: { 3: { tianGan: gan, shen } } });
  assert.deepEqual(D.evaluate({ school: 'zhuanpan', chart: ch('丙寅', '丙', '六合') }).D2, { gong: '3', shen: '六合', vote: -1 });
  assert.equal(D.evaluate({ school: 'zhuanpan', chart: ch('甲子', '戊', '白虎') }).D2.vote, 1);
  assert.equal(D.evaluate({ school: 'feipan', chart: ch('丙寅', '丙', '六合') }).D2, null);
});
test('记账：只算定规格后录入的；D1 与同批 AI 比；到评估点才判', () => {
  const mk = (i, at, q, good, verdict) => ({ id: 'c' + i, createdAt: at, question: q + i, ai: { answer: 'x' }, shadow4: { v: D.SPEC.id, D2: { vote: good ? 1 : -1 } },
    feedback: { archived: true, note: 'n' + i, verdict, labels: { type: 'yesno', want: 'hope', happened: good ? 'yes' : 'no' } } });
  const recs = [mk(0, '2027-01-02T00:00:00Z', '钥匙不见了能找到吗', true, 'happened')];
  for (let i = 1; i <= 19; i++) recs.push(mk(i, '2027-02-01T00:00:00Z', '钥匙不见了能找到吗', true, i % 2 ? 'happened' : 'not_happened'));
  let s = D.stats(recs, CB);
  assert.deepEqual([s.D1.n, s.D1.right, s.D1.ai, s.D1.verdict], [19, 19, 10, null]);
  recs.push(mk(20, '2027-02-01T00:00:00Z', '钥匙不见了能找到吗', true, 'not_happened'));
  s = D.stats(recs, CB);
  assert.equal(s.D1.verdict, '通过');
  assert.equal(s.D2.n, 20); assert.equal(s.D2.verdict, null);
});
