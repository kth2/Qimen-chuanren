// 复盘心得提示：只认同盘、同课；单案，不是规则
const test = require('node:test');
const assert = require('node:assert/strict');
const XD = require('../core/liuren/xinde.js');
const SC = require('../core/liuren/sanchuan.js');
global.window = global.window || {};
require('../vendor/qimen-pwa/engine.bundle.js');
const QM = global.window.QM;

const base = { school: 'zhuanpan', juShu: '阴遁8局 (上元)', siZhu: { day: '丁丑', time: '丙午' }, yueJiang: '卯' };
const rec = (id, o = {}) => ({ id, createdAt: o.at || '2026-11-01T00:00:00Z', input: { ui: o.ui || '健康', school: o.school || 'zhuanpan' },
  chart: { juShu: o.ju || '阴遁8局 (中元)', siZhu: { day: o.day || '丁丑', time: o.time || '丙午' } }, liuren: { yueJiang: o.yj || '卯' },
  review: o.lesson === null ? null : { lesson: '心得', misweighted: o.mw || [], misreads: o.mr || [] } });
const ids = (recs, o) => XD.match(base, recs, o).map((h) => h.rec.id);

test('只列同盘、同课；同占类、同局、同日、同时柱各自单独都不算', () => {
  assert.deepEqual(ids([
    rec('ke', { ju: '阴遁2局', time: '丁未', yj: '辰' }),          // 日柱同、位差同
    rec('pan', { day: '甲子', yj: '子' }),                        // 同局同时柱
    rec('both', {}),
    rec('ju', { day: '甲子', time: '甲子' }), rec('time', { ju: '阴遁2局', day: '甲子' }), rec('day', { ju: '阴遁2局', time: '丁未' }),
    rec('fei', { school: 'feipan', day: '甲子' }),                // 飞盘不与转盘比
    rec('norv', { lesson: null }),
  ]), ['both', 'pan', 'ke']);
  assert.deepEqual(ids([rec('both')], { excludeId: 'both' }), []);
});
test('全同与同课分开标；自定义局只看阴阳遁与局数', () => {
  const [a] = XD.match(base, [rec('a', { ju: '阴遁8局（自定义）' })]);
  assert.ok(a.tongPan && a.tongKe && a.quanTong && a.sameDay);
  const [b] = XD.match(base, [rec('b', { ju: '阴遁2局', time: '丁未', yj: '辰' })]);
  assert.ok(!b.tongPan && b.tongKe && !b.quanTong);
});
test('点名的条目分奇门、六壬两边', () => {
  const [h] = XD.match(base, [rec('x', { mw: [{ itemId: 'xk', how: 'missed', why: 'a' }, { itemId: 'g2', how: 'overrated', why: 'b' }], mr: [{ basedOn: 'kw', why: 'c' }, { basedOn: '' }] })]);
  assert.deepEqual(h.notes.map((n) => n.itemId), ['xk']);
  assert.deepEqual(h.qmNotes.map((n) => [n.itemId, n.how]), [['g2', 'overrated'], ['kw', 'misread']]);
});
test('判为同盘的整盘确实全同，判为同课的四课三传确实全同（转盘、飞盘各扫半年）', () => {
  for (const school of ['zhuanpan', 'feipan']) {
    const seen = new Map(); let hit = 0;
    for (let t = new Date(2026, 5, 1, 1, 30).getTime(), i = 0; i < 1100; i++, t += 2 * 3600e3 * (i % 3 + 1)) {
      const dt = new Date(t);
      const p = school === 'feipan' ? QM.feipanQimen.calculate(dt, { method: '时家', purpose: '综合' }) : QM.qimen.calculate(dt, { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' });
      const k = XD.keyOf({ school, juShu: p.juShu.fullName, siZhu: p.siZhu });
      const id = k.ju + k.time;
      const plate = JSON.stringify(Object.entries(p.jiuGongAnalysis).map(([g, a]) => [g, a.men, a.xing, a.shen, a.tianGan, a.diGan]));
      if (seen.has(id)) { hit++; assert.equal(plate, seen.get(id), school + id); } else seen.set(id, plate);
    }
    assert.ok(hit > 20, school + ' 同盘样本不足：' + hit);
  }
  const Z = '子丑寅卯辰巳午未申酉戌亥';
  for (const day of ['丁丑', '甲子', '癸亥', '庚申']) for (let d = 0; d < 12; d++) {
    const out = new Set([...Z].map((s, i) => { const r = SC.compute({ riGan: day[0], riZhi: day[1], yueJiang: Z[(i + d) % 12], shiZhi: s }); return JSON.stringify([r.ke.map((x) => x.xia + x.shang), r.chuan]); }));
    assert.equal(out.size, 1, day + d);
  }
});
