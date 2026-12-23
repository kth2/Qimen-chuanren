'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const CJ = require('../core/chaijie.js');

test('人事关系五条照纲要：事生我易成、比和顺遂、我克事可成、事克我受阻、我生事难成', () => {
  assert.equal(CJ.relation(9, 4).name, '事生我');   // 木生火
  assert.equal(CJ.relation(3, 4).name, '比和');
  assert.equal(CJ.relation(6, 3).name, '我克事');   // 金克木
  assert.equal(CJ.relation(3, 7).name, '事克我');
  assert.equal(CJ.relation(5, 6).name, '我生事');   // 土生金
  assert.equal(CJ.relation('', 6), null);
});

test('应期支换成起盘后日期，当日算 0 天；力量四档', () => {
  assert.deepEqual(CJ.dates(['午', '辰', '卯'], '2026-12-07', '卯').map((x) => x.zhi + x.date + x.lag), ['卯12-070', '辰12-081', '午12-103']);
  assert.deepEqual([1, 0.5, 0.3, 0.1, 0.03].map(CJ.level), ['有力', '中等', '偏弱', '极弱', '极弱']);
});

test('引擎文字去残句：禽芮补象义，克应空括号补吉凶', () => {
  const t = CJ.tidy({ explain: '坎宫主水。 禽芮入宫，。 天盘癸加地盘丁，为「螣蛇夭矫」()，口舌是非。', keYing: { jiXiong: 'xiong' } });
  assert.match(t, /天芮带天禽/);
  assert.match(t, /」\(凶\)/);
  assert.doesNotMatch(t, /，。|\(\)/);
});

test('逐问指处：问时间给应期候选，问地方给用神宫方位；不下总吉凶', () => {
  const r = CJ.build({ pan: { jiuGongAnalysis: {}, zhiFuGong: '1', zhiShiGong: '2' }, ws: { 4: { power: 0.03 } }, school: 'zhuanpan', R: '9', shi: '4', Y: '4', yName: '玄武',
    parts: [{ no: '一', ask: '何时', kind: 'when', options: [] }, { no: '二', ask: '在哪', kind: 'where', options: [] }], fusion: { picks: ['午'] }, ask: '2026-12-07', dayZhi: '卯' });
  assert.match(r.asks[0].see, /午日（12-10）/);
  assert.match(r.asks[1].see, /玄武在巽四宫（东南）/);
  assert.equal(r.gongs.length, 4);              // 事体与用神同宫，合成一张
  assert.equal(r.gongs[1].roles.length, 2);
  assert.doesNotMatch(JSON.stringify(r.asks), /大吉|大凶|不会发生/);
});

test('飞盘不套用转盘的「日干为人、时干为事」', () => {
  const r = CJ.build({ pan: { jiuGongAnalysis: {}, zhiFuGong: '1', zhiShiGong: '1' }, ws: {}, school: 'feipan', R: '3', shi: '', Y: '4', yName: '伤门',
    parts: [{ no: '一', ask: '能找到吗', kind: 'yes', options: [] }] });
  assert.equal(r.relation, null);
  assert.doesNotMatch(JSON.stringify(r), /日干宫|时干宫/);
});
