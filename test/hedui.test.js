'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../core/hedui.js');
const pan = { baMen: { 8: '死门', 6: '杜门', 4: '开门' }, jiuXing: { 8: '天蓬', 7: '禽芮' } };

test('说错门、星落宫就报，说对的不报', () => {
  const r = H.check('玄武落东北艮宫且逢杜门，主隐藏。死门落艮八宫。天蓬在艮八宫。天芮落兑七宫。', pan);
  assert.deepEqual(r.map((x) => [x.sign, x.said, x.real]), [['杜门', 8, 6]]);
});
test('生克、罗列、假设、穿壬旁证里的话不查', () => {
  assert.deepEqual(H.check('杜门冲艮八宫。若艮八宫逢杜门则凶。4宫、值使开门。乾六宫，死门。\n## 穿壬旁证\n艮八宫逢杜门', pan), []);
  assert.deepEqual(H.check('艮八宫逢杜门', null), []);
});
