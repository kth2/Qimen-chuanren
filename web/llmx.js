/* 穿壬各处共用的 AI 调用（kt 2026-12-23）：解读、六壬断、判读、复盘、六壬「问」都走这里。
 *
 * llm.js 每个模型繁忙时默认重试 3 次才换备用，主选一忙就要白等几轮。这里：
 *  · 有备用时只重试 1 次就换；十分钟内碰过繁忙的，不重试，直接换。先后次序仍照用户所设（主选在前）。
 *  · 没有备用时照用户所设的次数。
 *  · opts.short（判读这种一两句的短活）：45 秒没有动静就换下一个，不等满 90 秒。
 * llm.js 是奇门 app 共用的，不改它：只在它读设置的那一刻换上这几个值，随即还原
 *（chat 一开头就同步读完设置，中间没有 await，别处读不到临时值；用户存的设置不变）。 */
(function () {
  'use strict';
  const KEY = 'qm_llm_cfg', BUSY_MS = 600000, SHORT_IDLE = 45000;
  let busyAt = 0;
  function hasFallback(cfg) {
    const p = cfg.provider || 'gemini', fb = cfg.fallbackProvider;
    return !!((p === 'gemini' && cfg.geminiFallbackModel) || (p === 'custom' && cfg.customFallbackModel)
      || (fb && fb !== p && fb !== 'none' && (fb === 'gemini' ? cfg.geminiKey : fb === 'custom' ? cfg.customUrl : true)));
  }
  function chat(system, user, onToken, onStatus, opts) {
    const cfg = LLM.getCfg ? LLM.getCfg() : null;
    const say = (t) => { if (/过载|受限|改用备用/.test(t)) busyAt = Date.now(); if (onStatus) onStatus(t); };
    const patch = {};
    if (cfg && hasFallback(cfg)) {
      const own = cfg.maxRetries === '' || cfg.maxRetries == null ? 3 : Number(cfg.maxRetries);
      patch.maxRetries = Math.min(own, Date.now() - busyAt < BUSY_MS ? 0 : 1);
      if (opts && opts.short) patch.idleTimeoutMs = Math.min(Number(cfg.idleTimeoutMs) || 90000, SHORT_IDLE);
    }
    if (!Object.keys(patch).length || !LLM.saveCfg) return LLM.chat(system, user, onToken, say);
    const old = localStorage.getItem(KEY);
    try {
      LLM.saveCfg(Object.assign({}, cfg, patch));
      return LLM.chat(system, user, onToken, say);
    } finally { if (old == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old); }
  }
  window.ChuanRenLLM = { chat, used: () => { const u = (LLM.lastUsed && LLM.lastUsed()) || LLM.info(); return u ? `${u.provider}/${u.model}` : ''; } };
})();
