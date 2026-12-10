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
  assert.equal(CB.needsLabel(fb({ labels: { type: 'other' }, aiFill: { timed: null } })), '');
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
