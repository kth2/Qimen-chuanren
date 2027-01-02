// 第一次评估的判定照冻结规格记录：与 casebook.stats 的算法一致，且不随案例增减而变
const test = require('node:test');
const assert = require('node:assert/strict');
const ES = require('../core/evalStatus.js');

test('第二次（最后一次）评估：成败各条全部停止；规则 5 未设成败判定', () => {
  assert.deepEqual(ES.STOPPED, [1, 2, 3, 4, 6, 8, 9, 10]);
  assert.equal(ES.statusOf(5), '');
  assert.deepEqual(ES.STOPPED_ALL, [1, 2, 3, 4, 6, 7, 8, 9, 10]);
  const { ai, rules, basis, relabeled } = ES.EVAL2;
  assert.ok(basis.yesno >= 100 && basis.pos >= 25 && basis.neg >= 25, '第二次评估点须已到');
  for (const [k, r] of Object.entries(rules)) {
    assert.equal(r.verdict, r.balanced >= ai.balanced + 0.05 && r.balanced >= 0.55 ? '通过' : '停止', '规则 ' + k);
    assert.ok(!(relabeled.rules[k] >= relabeled.ai + 0.05 && relabeled.rules[k] >= 0.55), '改正错标后规则 ' + k + ' 不应变成通过');
  }
});

test('规则 7 评估（2026-12-10）：记下的数照口径判，确为停止', () => {
  const CB = require('../core/casebook.js');
  const t = ES.EVAL_R7.test;
  assert.ok(t.n >= CB.R7_EVAL.points[0].n, '第一次评估点须已到');
  const v = t.ratio >= CB.R7_EVAL.ratio && t.p < CB.R7_EVAL.p ? '通过' : t.hit <= t.expect ? '停止' : '继续';
  assert.equal(ES.EVAL_R7.verdict, v);
  assert.equal(ES.evalAt(7), '2026-12-10');
  assert.equal(ES.evalAt(1), '2027-01-02');
});

test('记下的判定与规格的判法相符（高 AI 5 点且 ≥55% 通过；低于 AI 停止；其余继续）', () => {
  const ai = ES.EVAL1.ai.balanced;
  for (const [k, r] of Object.entries(ES.EVAL1.rules)) {
    const v = r.balanced >= ai + 0.05 && r.balanced >= 0.55 ? '通过' : r.balanced < ai ? '停止' : '继续';
    assert.equal(r.verdict, v, '规则 ' + k);
  }
  const b = ES.EVAL1.basis;
  assert.ok(b.yesno >= 40 && b.pos >= 10 && b.neg >= 10, '第一次评估点须已到');
});

test('同题对比：只算规则出票且有 AI 结论的题；AI 按应验程度算对错', () => {
  const CB = require('../core/casebook.js');
  const mk = (id, vote, happened, verdict) => ({ id, createdAt: '2026-12-02T00:00:00Z', rulesVersion: '2.3.0', question: 'q' + id, ai: { answer: 'x' },
    votes: [{ rule: 1, applicable: true, vote }], feedback: { archived: true, note: 'n' + id, verdict, labels: { type: 'yesno', want: 'hope', happened } } });
  const recs = [mk(1, 1, 'yes', 'happened'), mk(2, 1, 'no', 'happened'), mk(3, -1, 'no', 'not_happened'), mk(4, 0, 'yes', 'happened')];
  const v = CB.stats(recs, { rulesVersion: '2.3.0' }).rules[1].vsAi;
  assert.deepEqual(v, { n: 3, rule: 2, ai: 2 });   // 应验＝AI 对：第 1、2 题 AI 对，第 3 题未应验
});
