// 第一次评估的判定照冻结规格记录：与 casebook.stats 的算法一致，且不随案例增减而变
const test = require('node:test');
const assert = require('node:assert/strict');
const ES = require('../core/evalStatus.js');

test('第一次评估：停止 1、2、3、4、9、10；通过 6；继续 8', () => {
  assert.deepEqual(ES.STOPPED, [1, 2, 3, 4, 9, 10]);
  assert.equal(ES.statusOf(6), '通过');
  assert.equal(ES.statusOf(8), '继续');
  assert.equal(ES.statusOf(5), '');
  assert.equal(ES.statusOf(7), '');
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
