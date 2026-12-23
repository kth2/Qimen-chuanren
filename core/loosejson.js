/* 宽松读 JSON：模型回的 JSON 常有小毛病——代码块、尾逗号、字串里真换行、后面还跟着话。
 * 只修这几样不改内容的；写到一半断掉的不补，报「没写完」，由调用处重问——不猜值。纯函数，UMD。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChuanRenLooseJson = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function parse(text) {
    const raw = String(text || ''), s = raw.indexOf('{'), e = raw.lastIndexOf('}');
    if (s < 0) return { ok: false, error: '未找到 JSON' };
    if (e > s) { try { return { ok: true, value: JSON.parse(raw.slice(s, e + 1)) }; } catch (err) { /* 往下修 */ } }
    const r = clean(raw.slice(s));
    if (r == null) return { ok: false, error: '回答没写完' };
    try { return { ok: true, value: JSON.parse(r) }; } catch (err) { return { ok: false, error: 'JSON 解析失败' }; }
  }
  /** 逐字走一遍：字串里的真换行、制表转义，去尾逗号，最外层括号闭合就停；到头没闭合回 null */
  function clean(t) {
    let out = '', str = false, esc = false, depth = 0;
    for (const ch of t) {
      if (str) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') str = false;
        out += ch === '\n' ? '\\n' : ch === '\r' ? '' : ch === '\t' ? '\\t' : ch;
        continue;
      }
      if (ch === '"') str = true;
      else if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') { out = out.replace(/,\s*$/, '') + ch; if (!--depth) return out; continue; }
      out += ch;
    }
    return null;
  }
  return { parse };
});
