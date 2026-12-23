/* 问句分解：把「背景＋几问＋选项」拆开（kt 2026-12-23）。纯函数，UMD。
 *
 * 用处：① 选项里的字不是所问之物——「②书房」「⑥楼上办公桌」不该让证据包以为在问「书」「房」；
 *       ② 两份断语照同一张分问清单逐问作答，对照表逐问对照；③ 「本盘拆解」逐问指出该看盘上哪一处。
 * 只认写明的编号，拆不出就当一问，原句不丢。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenWenJu = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CN = '一二三四五六七八九十', CIRC = '①②③④⑤⑥⑦⑧⑨⑩', AZ = 'ABCDEFGH';
  const ASK = /[?？]|吗|么|何|谁|哪|几|多少|能否|能不能|会不会|是不是|是否|有没有|怎么|怎样|什么|吉凶/;
  /** 以某套编号（seq）在文中找从首号起依次递增的标记：[{i, end, k}] */
  function run(t, re, idx) {
    const all = []; let m;
    const r = new RegExp(re.source, 'g');
    while ((m = r.exec(t))) { all.push({ i: m.index + (m[1] != null ? m[1] : m[3]).length, end: m.index + m[0].length, k: idx(m[2] || m[4]) }); r.lastIndex = m.index + Math.max(1, m[0].length); }
    let best = [];
    all.forEach((s, a) => {
      if (s.k !== 0) return;
      const got = [s];
      for (let b = a + 1; b < all.length; b++) if (all[b].k === got.length) got.push(all[b]);
      if (got.length > best.length) best = got;
    });
    return best.length >= 2 ? best : [];
  }
  const RE_CN = /(^|[\n。？?；;：:\s])[（(]?([一二三四五六七八九十])(?:[)）]\s*[、：:，,.．]?|[、：:，,.．]\s*|\s+|(?=[①Aa]|如|在|能|会|什|何|哪|几|是|谁|多|怎|为|有))/;
  const RE_NUM = /(^|[\n。？?；;：:\s]|问题)[（(]?([1-9])(?:[)）]\s*[、：:，,.．]?|[、：:，,．]\s*|[.](?!\d)\s*|问[：:]?\s*|(?=问))|(^|\n)\s*([1-9])(?=[\u4e00-\u9fff])(?![年月日号点时分个岁万千百元])/;
  const RE_CIRC = /()([①②③④⑤⑥⑦⑧⑨⑩])\s*[、.．:：]?\s*/;
  const RE_AZ = /(^|[^A-Za-z])([A-Ha-h])(?:[、.．:：，,]\s*|\s+|(?=[\u4e00-\u9fff\d]))/;

  const clean = (s) => String(s || '').replace(/\n\s*(?:答|理)\s*[：:][^\n]*/g, '\n').replace(/[ \t\u3000]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  const tidyAsk = (s) => clean(s).replace(/\n/g, ' ').replace(/^[、：:，,.．\s]+|[\s：:]+$/g, '');

  /** 从一段里取选项；同一段里编号从头再来的，拆成下一组 */
  function groups(t) {
    const circ = /[①②]/.test(t) ? run(t, RE_CIRC, (x) => CIRC.indexOf(x)) : [];
    const az = run(t, RE_AZ, (x) => AZ.indexOf(x.toUpperCase()));
    let marks = null, kind = '';
    if (circ.length && (!az.length || circ[0].i <= az[0].i)) { marks = allOf(t, RE_CIRC, (x) => CIRC.indexOf(x)); kind = CIRC; }
    else if (az.length) { marks = allOf(t, RE_AZ, (x) => AZ.indexOf(x.toUpperCase())); kind = AZ; }
    if (!marks) return [{ ask: tidyAsk(t), options: [] }];
    // 依次分组：0,1,2… 连续的为一组，回到 0 起新组
    const gs = []; let g = null;
    for (const m of marks) {
      if (m.k === 0) { g = [m]; gs.push(g); } else if (g && m.k === g.length) g.push(m);
    }
    const ok = gs.filter((x) => x.length >= 2);
    if (!ok.length) return [{ ask: tidyAsk(t), options: [] }];
    const out = []; let from = 0;
    ok.forEach((x, n) => {
      const nextStart = n + 1 < ok.length ? ok[n + 1][0].i : t.length;
      const opts = x.map((m, j) => {
        const stop = j + 1 < x.length ? x[j + 1].i : nextStart;
        let s = t.slice(m.end, stop), end = stop;
        if (j + 1 === x.length) { const nl = s.search(/\S[^\n]*(\n)/); if (nl >= 0) { const e = s.indexOf('\n', nl); s = s.slice(0, e); end = m.end + e; } }
        return { no: kind[m.k], text: tidyAsk(s).replace(/[；;，,。、]$/, ''), end };
      });
      out.push({ ask: tidyAsk(t.slice(from, x[0].i)), options: opts.map(({ no, text }) => ({ no, text })) });
      from = opts[opts.length - 1].end;
    });
    const tail = tidyAsk(t.slice(from));
    if (tail && ASK.test(tail) && tail.length > 2 && !/^[（(【]?(?:备注|背景|提示|注|说明|如果找不到|如果没|每项)/.test(tail)) out.push({ ask: tail, options: [] });
    else if (tail && out.length) out[out.length - 1].note = tail;
    return out;
  }
  function allOf(t, re, idx) {
    const r = new RegExp(re.source, 'g'), all = []; let m;
    while ((m = r.exec(t))) { all.push({ i: m.index + (m[1] != null ? m[1] : m[3]).length, end: m.index + m[0].length, k: idx(m[2] || m[4]) }); r.lastIndex = m.index + Math.max(1, m[0].length); }
    return all;
  }

  /** @returns { stem, parts:[{no, ask, options:[{no,text}], kind}], bare } */
  function split(q) {
    const t = String(q || '').replace(/\r/g, '').trim();
    if (!t) return { stem: '', parts: [], bare: '' };
    let marks = run(t, RE_CN, (x) => CN.indexOf(x)), style = 'cn';
    const nums = run(t, RE_NUM, (x) => +x - 1);
    if (nums.length > marks.length) { marks = nums; style = 'num'; }
    let stem = '', segs = [];
    if (marks.length) {
      stem = clean(t.slice(0, marks[0].i));
      segs = marks.map((m, j) => t.slice(m.end, j + 1 < marks.length ? marks[j + 1].i : t.length));
    } else {
      // 没有分问编号：圈号各条自己就是问句（①吉凶？②能否找到？）→ 当分问；否则当选项
      const c = run(t, RE_CIRC, (x) => CIRC.indexOf(x));
      const items = c.map((m, j) => t.slice(m.end, j + 1 < c.length ? c[j + 1].i : t.length));
      const lead = c.length ? tidyAsk(t.slice(0, c[0].i)) : '';
      if (c.length >= 2 && !/[?？]\s*$/.test(lead) && items.filter((x) => /[?？]|吗|能否|何时|哪/.test(x)).length * 2 > items.length) {
        style = 'circ'; stem = clean(t.slice(0, c[0].i)); segs = items;
      } else segs = [t];
    }
    let parts = [];
    segs.forEach((s, j) => groups(s).forEach((g, n) => {
      if (!g.ask && !g.options.length) return;
      parts.push({ base: j, ask: g.ask, options: g.options, note: g.note || '' });
    }));
    // 单段里分出几组（没有分问编号）：第一组的题干兼背景
    parts = parts.map((p, i) => ({ no: CN[i] || String(i + 1), ask: p.ask, options: p.options, note: p.note }));
    if (!parts.length) parts = [{ no: '一', ask: tidyAsk(t), options: [], note: '' }];
    parts.forEach((p) => { p.kind = kindOf(p); });
    // 去掉选项的问句：题干为空的（一①找不到？②能找到？）选项就是问句本身，保留
    const bare = [stem].concat(parts.map((p) => p.ask || p.options.map((o) => o.text).join(' '))).filter(Boolean).join('\n');
    return { stem, parts, bare };
  }

  /** 这一问问的是哪一类：决定该看盘上哪一处 */
  function kindOf(p) {
    const a = p.ask, o = p.options.map((x) => x.text).join(' ');
    if (/何时|什么时候|啥时候|什么时间|几时|几号|哪天|哪一天|何日|几月|哪月|哪个月|哪年|哪一年|日期|多久|应期|几点/.test(a)) return 'when';
    if (/哪里|哪儿|何处|何地|什么位置|什么地方|什么方位|哪个方位|哪个方向|方位|方向|丢到哪|放哪|哪找到|缺点在哪/.test(a)) return 'where';
    if (/多少|几箱|几个|几万|价格|多大|几人|几岁|几等|第几|几个?箱/.test(a)) return 'amount';
    if (/谁|什么人|哪位|哪个人/.test(a)) return 'who';
    if (/为什么|为啥|什么原因|因为什么|怎么回事|什么事|啥事|什么病/.test(a)) return 'what';
    if (/^[\s\S]{0,12}吉凶[?？]?$|是吉[?？]?是凶/.test(a)) return 'jixiong';
    if (/能否|能不能|会不会|是否|能.{0,12}吗|会.{0,12}吗|可以.{0,8}吗|成不成|能成|有没有|可否|是不是|吗[?？]?$|[不没否][?？]$|了没有[?？]?/.test(a)) return 'yes';
    if (/找不到|能找到|能成|不能|成功|会|不会/.test(o) && p.options.length === 2) return 'yes';
    if (/选哪|哪个|哪只|怎么选/.test(a)) return 'pick';
    return p.options.length ? 'pick' : 'other';
  }

  /** 给模型看的分问清单 */
  function toPrompt(w) {
    if (!w || !w.parts.length) return '';
    const L = ['【问句分解】共 ' + w.parts.length + ' 问（由程序按编号拆出；与原句有出入时以原句为准。选项只是备选，不是已发生的事，也不是另问之物）：'];
    for (const p of w.parts) L.push(`  ${p.no}、${p.ask || '（选项即所问）'}${p.options.length ? '　选项：' + p.options.map((o) => o.no + o.text).join('　') : ''}`);
    return L.join('\n');
  }
  return { split, kindOf, toPrompt };
});
