/* 核对盘面：AI 说「某门／某星在某宫」，与盘上实际对一遍（kt 2026-12-23）。纯函数，UMD。
 * 只查八门、九星，且宫与符号之间只夹「落、临、在、逢、且」这类字的话；宁可漏报，不误报。八神不查（与六壬天将同名）。只提醒，不改 AI 的字。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenHeDui = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const GN = { 1: '坎一', 2: '坤二', 3: '震三', 4: '巽四', 5: '中五', 6: '乾六', 7: '兑七', 8: '艮八', 9: '离九' };
  const GUA = '坎坤震巽中乾兑艮离';
  const SIGN = '[休生伤杜景死惊开]门|天[蓬芮冲辅禽心柱任英]';
  const HERE = '落|临|在|逢|见|遇|居|同宫|带|有|乘|为|是|值使|值符|且|又|并|星|门|的|于|入|之|正|就|凶|吉|东|南|西|北|方|正';
  const GONG = '(?:[坎坤震巽乾兑艮离](?:\\s*[1-9一二三四六七八九]\\s*宫?|宫)|[1-9]\\s*宫)';
  /** 宫……门星，或门星……宫，中间只许夹「落、临、逢、且」这类字；夹了别的一律不查 */
  const RE_A = new RegExp('(' + GONG + ')((?:' + HERE + '){1,6})(' + SIGN + ')', 'g');
  const RE_B = new RegExp('(' + SIGN + ')((?:落|临|在|居|入|于|正|东|南|西|北|方){1,5})(' + GONG + ')', 'g');
  const SKIP = /若|如果|假如|不在|并非|不是|没有|原宫|本位|类象|格局|反吟|伏吟|地盘/;
  const numOf = (x) => { const d = x.match(/[1-9]/); return d ? +d[0] : GUA.indexOf(x[0]) + 1; };

  function check(answer, pan) {
    if (!pan) return [];
    const at = {};
    for (let g = 1; g <= 9; g++) for (const m of [pan.baMen, pan.jiuXing]) {
      const v = String((m || {})[g] || ''); if (!v) continue;
      if (/芮/.test(v)) { at.天芮 = g; if (/禽/.test(v)) at.天禽 = g; } else at[v] = g;
    }
    let t = String(answer || '').replace(/\*/g, '');
    const cut = t.search(/\n#*\s*[（(一二三四五六七八九]*[)）、.\s]*穿壬旁证/); if (cut > 0) t = t.slice(0, cut);
    const out = [], seen = {};
    for (const s of t.split(/[。；;！!\n]/)) {
      if (SKIP.test(s)) continue;
      const hits = []; let m;
      RE_A.lastIndex = 0; while ((m = RE_A.exec(s))) hits.push([m[3], numOf(m[1]), m[0]]);
      RE_B.lastIndex = 0; while ((m = RE_B.exec(s))) hits.push([m[1], numOf(m[3]), m[0]]);
      for (const [k, g, text] of hits) {
        if (!at[k] || at[k] === g || seen[k + g]) continue;
        seen[k + g] = 1;
        out.push({ sign: k, said: g, saidName: GN[g], real: at[k], realName: GN[at[k]], text });
      }
    }
    return out;
  }
  return { check };
});
