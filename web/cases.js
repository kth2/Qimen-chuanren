/* 奇门穿壬 · 案例本界面
 *
 * 存取：Qimen-pwa 的 CaseStore（导入合并、同 id 取较新者、写满时报错），后端另开一个
 * IndexedDB 库「qimen-chuanren-casebook」，与奇门 app 的案例本分开，互不混入。
 * 只存在本机，不上传；要带走只能自己点导出。
 * 记录怎样组、准确率怎样算：core/casebook.js。
 */
(function () {
  const CB = window.ChuanRenCasebook, CS = window.CaseStore, QM = window.QM, RV = window.ChuanRenReview;
  const TDP = window.LiurenTianDiPan, SC = window.LiurenSanChuan, TL = window.LiurenTuiLi;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => (s == null ? '' : String(s)).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const GONG = { 1: '坎一', 2: '坤二', 3: '震三', 4: '巽四', 5: '中五', 6: '乾六', 7: '兑七', 8: '艮八', 9: '离九' };
  const RULE_NAME = { 1: '用神天将', 2: '五行推理·天盘支', 3: '末传落宫', 4: '空亡互检', 6: '命干', 8: '类神入传（对实况发生）', 9: '贵人互参', 10: '我彼双读' };
  const pct = (x) => (x == null ? '—' : (x * 100).toFixed(1) + '%');

  /** 独立的 IndexedDB 后端（照 CaseStore 的 KV 契约），库名与奇门 app 不同 */
  function idbBackend(name) {
    const idb = window.indexedDB;
    if (!idb) return null;
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = idb.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error || new Error('IndexedDB 打开失败'));
    }));
    const tx = (mode, fn) => open().then((db) => new Promise((res, rej) => {
      const t = db.transaction('kv', mode), out = fn(t.objectStore('kv'));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : true);
      t.onerror = () => rej(t.error || new Error('IndexedDB 事务失败'));
      t.onabort = () => rej(t.error || new Error('IndexedDB 事务中止（可能是存储已满）'));
    }));
    return {
      name: 'indexeddb',
      get: (k) => tx('readonly', (s) => s.get(k)).then((v) => (v === undefined ? null : v)),
      set: (k, v) => tx('readwrite', (s) => { s.put(v, k); return null; }),
      del: (k) => tx('readwrite', (s) => { s.delete(k); return null; }),
      keys: () => tx('readonly', (s) => s.getAllKeys()),
      clear: () => tx('readwrite', (s) => { s.clear(); return null; }),
    };
  }
  let store;
  try { store = CS.create(idbBackend('qimen-chuanren-casebook') || CS.memoryBackend()); }
  catch (e) { store = CS.create(CS.memoryBackend()); }

  let tab = 'open', cache = [], openId = null;   // openId：刷新后保持展开的那一条

  async function refresh() {
    cache = await store.list();
    const open = cache.filter((c) => !(c.feedback && c.feedback.archived)).length;
    $('caseCountTag').textContent = `共 ${cache.length} 条，待回填 ${open}` + (store.persistent ? '' : '　⚠ 本机不能持久保存（隐私模式？），关掉就没了');
    render(); paintJobs();
  }

  /* ---------- 存 ---------- */
  async function saveCurrent() {
    const ctx = window._chuanrenCtx;
    const q = $('aiQuestion').value.trim();
    if (!ctx || !ctx.res) { $('caseSaveTag').textContent = '请先排盘'; return; }
    if (!q) { $('caseSaveTag').textContent = '请先在上面填写占问'; return; }
    const now = new Date().toISOString();
    // 只收这一盘、这一问句的 AI 解读：解读后改过问句或重排过盘，就不把旧解读当成本题的
    const last = window._lastAI;
    const sameCtx = !!(last && last.ctx === ctx), sameQ = !!(last && last.question === q);
    const ai = sameCtx && sameQ ? last : null;
    const why = ai ? '（含 AI 解读）' : !last ? '（未含 AI 解读）' : !sameCtx ? '（盘已重排，未含旧盘的 AI 解读）' : '（问句已改，未含旧问句的 AI 解读）';
    let framing = '';
    try { framing = window.Framing ? window.Framing.detect(q).direction : ''; } catch (e) { framing = ''; }
    // 从案例本载入的盘、问句没改：原案例已在案例本里，不另存一份
    if (ctx.loadedFrom) {
      const src = cache.find((x) => x.id === ctx.loadedFrom);
      if (src && String(src.question || '').trim() === q) { $('caseSaveTag').textContent = '这一盘是从案例本载入的，原案例已在案例本里，不另存。'; return; }
    }
    const rec = CB.makeRecord({ id: store.newId(now), now, ctx, question: q, ai, framing });
    try { await store.save(rec); $('caseSaveTag').textContent = '已存 ✓' + why; tab = 'open'; await refresh(); }
    catch (e) { $('caseSaveTag').textContent = e.message; }
  }

  /* ---------- 回填 ---------- */
  function dayZhiOf(dateStr) {
    if (!dateStr) return '';
    try { return QM.qimen.calculate(new Date(dateStr + 'T12:00'), { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' }).siZhu.day.charAt(1); }
    catch (e) { return ''; }
  }
  /* 回填（同奇门 app）：用户只填 ① 实况描述、② 应验程度，日期与方位选填。
   * 是非题、盼怕、是否发生由 AI 标注员只看「问句＋实况」代标（看不到盘与断语），标错可手改。 */
  const VERDICT_BTNS = [['happened', '完全应验'], ['partial', '部分应验'], ['not_happened', '未应验'], ['opposite', '结果相反']];
  const WANT_L = { hope: '盼它发生', fear: '怕它发生', '?': '盼怕看不出' };
  const HAP_L = { yes: '发生了', no: '没发生', partial: '部分发生', '?': '实况没说清' };
  /** 某天的日柱、月柱（AI 代填应期时对日历用） */
  function pillarsOf(iso) {
    const s = QM.qimen.calculate(new Date(iso + 'T12:00'), { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' }).siZhu;
    return { day: s.day, month: s.month };
  }
  function askDayOf(c) { const m = String((c.input || {}).date || '').match(/^\d{4}-\d{2}-\d{2}/); return m ? m[0] : ''; }
  function labelLine(c) {
    const f = c.feedback || {}, l = CB.labels(c);
    if (!f.archived) return '';
    const o = CB.outcome(c);
    const head = !l ? '<span class="muted">还没判读：这条暂不进规则计分。</span>'
      : l.type !== 'yesno' ? '非是非题（不进是非计分）'
        : `是非题 · ${esc(WANT_L[l.want] || '—')} · ${esc(HAP_L[l.happened] || '—')}`
          + (o == null ? '' : ` → <b>${o ? '如愿' : '不如愿'}</b>`);
    const by = !l ? '' : l.by === 'manual' ? '（你改过）' : l.by === 'legacy' ? '（旧版手填）' : '（AI 只看问句与实况代标）';
    const tm = CB.timedOf(c), tmSrc = f.timedSet ? '（你改过）' : f.aiFill ? '（AI 判）' : '';
    const tmTxt = tm === false ? `<div>题目与时间无关 <span class="muted">${tmSrc}</span>：${f.actualDate ? '<b>这题填的实际应期不进应期账本</b>' : '应期不计'}</div>`
      : tm === true ? `<div class="muted">问以后才见分晓之事 ${tmSrc}：实际应期计入应期账本</div>` : '';
    const sel = (k, opts, cur) => `<select data-lab="${k}">${opts.map(([v, t]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    return `<div class="lab">自动判读：${head} <span class="muted">${by}</span>${tmTxt}
      <div class="muted" data-job="label:${esc(c.id)}">${esc(jobText('label:' + c.id))}</div>
      <details class="lab-edit"><summary class="muted">判读不对？改一下</summary>
        ${sel('type', [['yesno', '是非题'], ['other', '非是非题']], l ? l.type : 'yesno')}
        ${sel('want', [['hope', '盼它发生'], ['fear', '怕它发生'], ['?', '看不出']], l ? l.want : (c.framing === 'adverse' ? 'fear' : 'hope'))}
        ${sel('happened', [['yes', '发生了'], ['no', '没发生'], ['partial', '部分发生'], ['?', '不清楚']], l ? l.happened : '?')}
        ${sel('timed', [['', '与时间有无关系：照 AI'], ['yes', '问以后的事（应期计入）'], ['no', '与时间无关（应期不计）']], f.timedSet || '')}
        <button class="btn" data-act="label-save" style="padding:2px 8px;font-size:12px;">保存判读</button>
        <button class="btn" data-act="relabel" style="padding:2px 8px;font-size:12px;background:#666;">请 AI 重新判读</button>
        <div class="muted" style="font-size:11px;">前三项只用来给规则计分：规则的 +1 说的是「如愿」，所以要知道你是盼还是怕、事情发生没有。第四项定这题的实际应期进不进应期账本：射覆、问现状之类与时间无关的题不进。</div>
      </details></div>`;
  }
  /** 影子 v2 的 S8-A：失物、行人另标三项／两项。物在不等于找回，人归不等于平安，分开问 */
  const S8_Q = {
    lost_item: [['wuZai', '东西还在吗（没被拿走、没毁掉）'], ['zhaoHui', '最后找回了吗']],
    traveler: [['renGui', '人回来了吗'], ['pingAn', '最后平安吗']],
  };
  function s8Fields(c) {
    const dom = window.LiurenShadow2 ? window.LiurenShadow2.domainOf(c) : (c.input || {}).domain;
    const qs = S8_Q[dom];
    if (!qs) return '';
    const v = ((c.feedback || {}).s8) || {}, a = ((c.feedback || {}).aiFill) || {};
    const YN = { yes: '是', no: '否', '?': '不知道' };
    const hint = (k) => (!v[k] && a[k] ? ` <span class="muted ai-fill">AI 代填：${esc(YN[a[k]] || a[k])}</span>` : '');
    const sel = (k) => `<select data-s8="${k}">${[['', a[k] ? '照 AI' : '未填'], ['yes', '是'], ['no', '否'], ['?', '不知道']].map(([x, t]) => `<option value="${x}"${v[k] === x ? ' selected' : ''}>${t}</option>`).join('')}</select>${hint(k)}`;
    const loc = dom === 'lost_item' ? `<div>东西在哪里（选填） <input data-s8="weiZhi" value="${esc(v.weiZhi || '')}" placeholder="${esc(a.weiZhi ? 'AI 代填：' + a.weiZhi : '')}" style="width:60%;"></div>` : '';
    return `<div class="s8" style="margin:6px 0;padding:6px;border:1px dashed #bbb;border-radius:6px;">
      <div class="muted" style="font-size:11px;">影子追踪 v2 用（${dom === 'lost_item' ? '失物' : '行人'}）：几项分开填，不知道就选不知道。空着的由 AI 只看实况代填，不对再改。</div>
      ${qs.map(([k, t]) => `<div>${t} ${sel(k)}</div>`).join('')}${loc}</div>`;
  }
  /** 实际应期旁的 AI 代填提示：手填空着时显示代填值；手填了又与实况所写不同时提醒 */
  function aiDateHint(c) {
    const f = c.feedback || {}, a = f.aiFill || {};
    if (!a.date) return '';
    const label = `${esc(a.date)}（${esc(a.dayZhi || '')}日）`;
    if (!f.actualDate) return ` <span class="muted ai-fill">AI 从实况代填：${label}</span>`;
    if (a.date !== f.actualDate) return ` <span class="ai-fill">⚠ 实况里写的是 ${label}，与这里填的不同；以这里为准，不对请改</span>`;
    return '';
  }
  function feedbackForm(c) {
    const f = c.feedback || {};
    const day = askDayOf(c);
    return `<div class="fb" data-id="${c.id}">
      <div class="muted">① 实际发生了什么？（用你自己的话写，越具体越好——判读与复盘全靠这段）</div>
      <textarea data-k="note" rows="2" style="width:100%;box-sizing:border-box;" placeholder="例：最后没借到钱；周三下午对方才回电话">${esc(f.note || '')}</textarea>
      <div>② ${c.ai ? '当时的 AI 解读' : '这一卦'}：${VERDICT_BTNS.map(([v, t]) => `<label><input type="radio" name="vd-${c.id}" value="${v}" ${f.verdict === v ? 'checked' : ''}> ${t}</label>`).join(' ')}</div>
      <details class="fb-more"${f.actualDate || f.actualGong || CB.dateConflict(c) ? ' open' : ''}><summary class="muted">选填：实际应期、实际方位（核对应期、方位规则用）</summary>
        实际应期 <input type="date" data-k="date" value="${esc(f.actualDate || '')}">
        ${day ? `<button class="btn" type="button" data-day="0" style="padding:1px 6px;font-size:12px;background:#666;">占问当天</button>
        <button class="btn" type="button" data-day="1" style="padding:1px 6px;font-size:12px;background:#666;">次日</button>` : ''}
        ${aiDateHint(c)}
        <div class="muted" style="font-size:11px;">实际应期＝事情发生的那一天，不是今天回填的日子；问题与时间无关（射覆、是什么病……）就留空。规则 7 的应期命中靠它计。</div>
        ${s8Fields(c)}
        实际方位 <select data-k="gong"><option value="">${f.aiFill && f.aiFill.gong ? '照 AI' : '不适用'}</option>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => `<option value="${g}" ${String(f.actualGong) === String(g) ? 'selected' : ''}>${GONG[g]}</option>`).join('')}</select>${!f.actualGong && f.aiFill && f.aiFill.gong ? ` <span class="muted ai-fill">AI 从实况代填：${esc(f.aiFill.dir)}（${GONG[f.aiFill.gong]}）</span>` : ''}
      </details>
      <button class="btn" data-act="archive" style="padding:4px 12px;font-size:13px;">${f.archived ? '更新' : '回填并归档'}</button>
      <button class="btn" data-act="del" style="padding:4px 12px;font-size:13px;background:#a94442;">删除</button>
      <span class="muted" data-k="fbtag"></span>
      ${labelLine(c)}
      ${reviewHtml(c)}
    </div>`;
  }
  function readS8(box, old) {
    const els = box.querySelectorAll('[data-s8]');
    if (!els.length) return old || null;
    const o = {};
    els.forEach((el) => { const v = el.value.trim(); if (v) o[el.dataset.s8] = v; });
    return Object.keys(o).length ? o : null;
  }
  function readForm(box, old) {
    const id = box.dataset.id, vd = box.querySelector(`input[name="vd-${id}"]:checked`);
    const date = box.querySelector('[data-k="date"]').value;
    const note = box.querySelector('[data-k="note"]').value.trim();
    const o = old || {};
    // 实况改了，旧判读与 AI 代填就作废（手改过的判读也一样——依据变了），归档后重新判读
    const keepLabels = String(o.note || '').trim() === note;
    return Object.assign({}, o, { verdict: vd ? vd.value : '', note,
      actualGong: box.querySelector('[data-k="gong"]').value, actualDate: date, actualDayZhi: dayZhiOf(date),
      labels: keepLabels ? o.labels : null, aiFill: keepLabels ? (o.aiFill || null) : null, timedSet: keepLabels ? (o.timedSet || '') : '', archived: true, s8: readS8(box, o.s8) });
  }

  /* ---------- 后台 AI ----------
   * 归档只管存，马上回来；判读与复盘排在后台做，做完只换那张卡片上的判读／复盘栏，不重画整页（免得冲掉正在写的字）。
   * 写回时一律重读存档再改，并逐笔排队，两件同时做完也不会互相盖掉。 */
  const jobs = new Map();   // 'label:id'／'review:id' → { state: wait｜run｜fail, msg, n, t0 }
  const jobText = (k) => { const j = jobs.get(k); if (!j) return ''; return j.state === 'run' ? `${j.msg}${j.n ? `（已收 ${j.n} 字）` : ''} ${Math.round((Date.now() - j.t0) / 1000)} 秒` : j.msg; };
  const cardOf = (id) => [...document.querySelectorAll('.case-card')].find((e) => e.dataset.id === String(id));
  function paintJobs() {
    for (const el of document.querySelectorAll('[data-job]')) { const t = jobText(el.dataset.job); if (el.textContent !== t) el.textContent = t; }
    const live = [...jobs].filter(([k, j]) => k.startsWith('label:') && j.state !== 'fail').length;
    const e = $('caseJobTag'); if (e) e.textContent = live ? `　AI 判读中，还有 ${live} 条（可继续回填别的）` : '';
  }
  let ticking = 0;
  function setJob(k, o) {
    if (o) jobs.set(k, Object.assign({ state: 'run', msg: '', n: 0, t0: Date.now() }, jobs.get(k), o)); else jobs.delete(k);
    const on = [...jobs.values()].some((j) => j.state === 'run');
    if (on && !ticking) ticking = setInterval(paintJobs, 1000);
    if (!on && ticking) { clearInterval(ticking); ticking = 0; }
    paintJobs();
  }
  /** 调一次 AI 并解析；格式不对自动重问一次，说明上次错在哪 */
  async function askJson(key, pr, parse, short) {
    let p, user = pr.user;
    for (let k = 0; k < 2; k++) {
      const out = await window.ChuanRenLLM.chat(pr.system, user, (t) => { const j = jobs.get(key); if (j) j.n = String(t || '').length; }, (m) => setJob(key, { msg: m, n: 0 }), { short });
      const model = window.ChuanRenLLM.used();
      p = Object.assign(parse(out), { model });
      if (p.ok) return p;
      user = pr.user + `\n\n（上一次的回答不能用：${p.error}。请只输出一个完整、合法的 JSON，字串里的引号写成「」。）`;
      if (!k) setJob(key, { msg: `回答格式不对（${p.error}），自动重问一次…`, n: 0 });
    }
    return p;
  }
  let writing = Promise.resolve();
  /** 重读 → 改 → 存；fn 回 null 就不存。回存下的案例，没存回 null */
  function mutate(id, fn) {
    const run = writing.then(async () => {
      const cur = await store.get(id); if (!cur) return null;
      const next = fn(cur); if (!next) return null;
      await store.save(next);
      const i = cache.findIndex((x) => x.id === id); if (i >= 0) cache[i] = next;
      return next;
    });
    writing = run.catch(() => {});
    return run;
  }
  /** 存档变了：换掉那张卡片。表单有没存的字就只换判读栏与复盘栏 */
  function patchCard(c) {
    const card = cardOf(c.id); if (!card) return;
    const f = c.feedback || {}, q = (k) => card.querySelector(k), note = q('[data-k="note"]'), date = q('[data-k="date"]');
    const clean = !card.contains(document.activeElement) && note && note.value.trim() === String(f.note || '').trim() && date.value === (f.actualDate || '');
    const t = document.createElement('div');
    t.innerHTML = caseCard(c);
    const fresh = t.firstElementChild;
    if (clean) { fresh.open = card.open; card.replaceWith(fresh); }
    else for (const k of ['.lab', '.rv']) { const a = q(k), b = fresh.querySelector(k); if (a && b) a.replaceWith(b); }
    paintJobs();
  }

  /** AI 标注员：只看问句与实况，判是非题、盼怕、是否发生，并判题目与时间有无关系、代填实况里明说的方位与失物行人几项。
   *  失败不影响已归档的实况，只是这条暂不计分。mode＝'extra'：三项已有（可能是你手改的），只补题型与代填，不动三项 */
  async function autoLabel(c, mode) {
    const key = 'label:' + c.id, note = String(c.feedback.note || '').trim(), was = JSON.stringify(c.feedback.labels || null);
    const fail = (t) => { setJob(key, { state: 'fail', msg: t }); return false; };
    if (typeof LLM === 'undefined') return fail('AI 未设置，判读请在「判读不对？改一下」里手填');
    setJob(key, { state: 'run', msg: 'AI 判读中（只看问句与实况）…', n: 0, t0: Date.now() });
    try {
      const dom = window.LiurenShadow2 ? window.LiurenShadow2.domainOf(c) : (c.input || {}).domain;
      const pr = CB.labelPrompt(c.question, note, { domain: dom, askDate: (c.input || {}).date });
      const p = await askJson(key, pr, (t) => CB.parseLabel(t, { domain: dom }), true);
      if (!p.ok) return fail('判读失败：' + p.error + '，可按「请 AI 重新判读」或手填');
      const stamp = { by: 'ai', model: p.model, at: new Date().toISOString() };
      // 应期：AI 读到的日期要对得上日历与实况原文才收（CB.resolveDate）；对不上的只记原样与缘由
      const yq = CB.resolveDate(p.fill.yqRaw, note, (c.input || {}).date, pillarsOf);
      if (yq && yq.date) Object.assign(p.fill, { date: yq.date, dayZhi: yq.dayZhi, dateHow: yq.how });
      else if (yq && yq.reject) p.fill.dateReject = yq.reject;
      const saved = await mutate(c.id, (cur) => {
        // 等 AI 时实况又改了：这份判读作废（改实况时会另排一次）
        if (!cur.feedback || String(cur.feedback.note || '').trim() !== note) return null;
        // 等 AI 时你手改了三项：以你的为准，只收代填
        if (mode !== 'extra' && JSON.stringify(cur.feedback.labels || null) === was) cur.feedback.labels = Object.assign(p.labels, stamp);
        cur.feedback.aiFill = Object.assign(p.fill, { v: CB.FILL_V }, stamp);
        return cur;
      });
      setJob(key, null);
      if (saved) patchCard(saved);
      return !!saved;
    } catch (e) { return fail('判读失败：' + (e.message || e) + '；实况已存好，可稍后按「请 AI 重新判读」'); }
  }
  /** 归档后的判读一条一条排队，不抢同一个额度；同一条再归档，用最新的实况重排 */
  const queue = []; let pumping = false;
  function queueLabel(id, mode) {
    const old = queue.findIndex((x) => x.id === id); if (old >= 0) queue.splice(old, 1);
    queue.push({ id, mode });
    const j = jobs.get('label:' + id);
    if (!j || j.state !== 'run') setJob('label:' + id, { state: 'wait', msg: '排队等 AI 判读…', n: 0 });
    pump();
  }
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length) {
        const { id, mode } = queue.shift(), c = await store.get(id);
        const need = c && (mode || CB.needsLabel(c));
        if (need) await autoLabel(c, need); else setJob('label:' + id, null);
        if (queue.some((x) => x.id === id)) setJob('label:' + id, { state: 'wait', msg: '排队等 AI 判读…', n: 0 });
      }
    } finally { pumping = false; }
    if (tab === 'stats' && !fillRun) render();
  }

  /** 旧案例补判：补上缺的判读（缺三项的全判；三项已有的只补题型与代填，不动你改过的三项）。同时做两条 */
  let fillRun = null, fillMsg = '';
  async function backfill(btn) {
    const out = () => document.getElementById('fillOut'), say = (t) => { fillMsg = t; if (out()) out().textContent = t; };
    if (fillRun) { fillRun.stop = true; btn.textContent = '停止中…'; return; }
    const todo = cache.filter((c) => CB.needsLabel(c) && !['wait', 'run'].includes((jobs.get('label:' + c.id) || {}).state));
    if (!todo.length) { say('都已判读，或正在后台判读'); return; }
    fillRun = { stop: false };
    btn.textContent = '停止';
    let ok = 0, bad = 0, row = 0, i = 0;
    const t0 = Date.now(), total = todo.length;
    const show = () => { const n = ok + bad, left = n >= 2 ? Math.ceil((Date.now() - t0) / n * (total - n) / 60000) : 0; say(`补判 ${n}／${total}${bad ? `，失败 ${bad}` : ''}${left ? `，约还要 ${left} 分钟` : ''}…`); };
    show();
    const lane = async () => {
      while (i < total && !fillRun.stop) {
        const c = todo[i++];
        if (await autoLabel(c, CB.needsLabel(c) === 'all' ? 'all' : 'extra')) { ok++; row = 0; } else { bad++; row++; }
        if (row >= 3) fillRun.stop = 'bad';   // 连败三条，多半是 AI 没设好或超额，先停，别白等
        show();
      }
    };
    await Promise.all([lane(), lane()]);
    const why = fillRun.stop;
    fillRun = null;
    fillMsg = `补判完：成功 ${ok}，失败 ${bad}${why === 'bad' ? '（连败三条，先停了）' : why ? '（已停）' : ''}${bad ? '。失败的多半是 AI 一时没回或超额，稍后再按一次即可' : ''}`;
    if (tab === 'stats') await refresh(); else cache = await store.list();
  }

  /* ---------- AI 复盘 ----------
   * 照奇门 app 的「AI 代标·断错分析」与「复盘反推」，合成一次调用（core/review.js）：
   * 断错分析（照抄当时解读原句）＋当时该怎么断（只许用盘上已有条目，断不出就说断不出）＋偏差所在＋单案心得。
   * 规则对错按实况确定性地算，不交给模型。复盘只存进本案例的 review 一栏，不动实况与计分。 */
  const VERDICT_LABEL = { derivable: '按当时盘面可以断出', partly_derivable: '部分可断出', not_derivable: '按当时盘面断不出此结果' };
  const HOW_LABEL = { overrated: '当时高估了', underrated: '当时低估了', missed: '当时漏看了' };

  /** 按存档重排当时那一盘；四柱与存档不一致（如当时自定义过别的东西）就不给盘面，免得拿错盘复盘 */
  function rebuild(rec) {
    try {
      const m = String(rec.input.date || '').match(/(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
      if (!m) return null;
      const dt = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
      const fp = rec.input.school === 'feipan', ui = rec.input.ui || '综合';
      const opts = fp ? { method: '时家', purpose: ui } : { type: '四柱', method: '时家', purpose: ui, location: '默认位置' };
      const cj = String(rec.chart.juShu || '').match(/(阴|阳)遁(\d)局（自定义）/);
      if (cj) opts.juShu = { type: cj[1] === '阴' ? 'yin' : 'yang', number: cj[2], yuan: '', fullName: rec.chart.juShu, formatCode: '' };
      const pan = fp ? QM.feipanQimen.calculate(dt, opts) : QM.qimen.calculate(dt, opts);
      const a = pan.siZhu || {}, b = rec.chart.siZhu || {};
      if (['year', 'month', 'day', 'time'].some((k) => a[k] !== b[k])) return null;
      const builder = fp ? QM.feipanPredict : QM.zhuanpanPredict;
      const text = builder.serializeChart(pan);
      // 六壬层：月将与三传取存档，四课与天将按存档的月将重算（纯函数，与当时同一算法）
      const riGan = b.day[0], riZhi = b.day[1], shiZhi = b.time[1], yj = rec.liuren.yueJiang;
      const ln = TDP.build({ riGan, yueJiang: yj, shiZhi });
      const sc = SC.compute({ riGan, riZhi, yueJiang: yj, shiZhi });
      const kong = new Set(rec.liuren.xunKong || []);
      const lr = [
        { id: 'ke', text: '四课：' + sc.ke.map((k) => `第${'一二三四'[k.n - 1]}课 ${k.xia}上${k.shang}·${ln.jiangOf(k.shang)}`).join('；') },
        { id: 'sc', text: `三传（${rec.liuren.keTi}）：` + (rec.liuren.sanChuan || []).map((z, i) => `${'初中末'[i]} ${z}·${ln.jiangOf(z)}${kong.has(z) ? '（旬空）' : ''}`).join('，') },
        { id: 'gui', text: `贵人（${ln.zhouYe}）${ln.guiRen} 加地盘 ${ln.guiRenOverDi}，${ln.shun ? '顺' : '逆'}行；月将 ${yj}` },
        { id: 'xk', text: '六壬日旬空 ' + (rec.liuren.xunKong || []).join('') },
      ];
      // 六壬推理（与当时提示词同一算法）：每要素一条，合看一条
      if (TL) {
        try {
          const tl = TL.analyze({ sc, riZhu: b.day, yueZhi: String(b.month || '')[1], taiSui: String(b.year || '')[1], xunKong: rec.liuren.xunKong || [], nianMing: rec.input.nianMing || '', xingNian: rec.input.xingNian || '', domain: rec.input.domain || '' });
          const tag = (it) => (it.own ? '〔本 app 取法〕' : it.src ? `〔${it.src}〕` : '');
          tl.steps.forEach((st) => lr.push({ id: 'tl-' + st.key, text: `六壬推理·${st.title}：` + st.items.map((it) => it.text + tag(it)).join(' ') }));
          lr.push({ id: 'tl-he', text: '六壬推理·合看：' + tl.heKan.map((it) => it.text + tag(it)).join(' ') });
        } catch (e) { /* 推理段算不出不挡复盘 */ }
      }
      return { text, lr, pan };
    } catch (e) { console.warn('[复盘] 重排盘失败：', e.message); return null; }
  }

  function reviewHtml(c) {
    const f = c.feedback || {};
    if (!f.archived || !RV) return '';
    const rc = RV.ruleCheck(c).filter((r) => r.result !== '—');
    const rcLine = rc.length ? rc.map((r) => `<span class="${r.result === '对' ? 'ok' : r.result === '错' ? 'bad' : 'mid'}-txt">${esc(r.label)} ${r.result}</span>`).join('　') : '<span class="muted">（实况未定如愿／发生，或各条都弃权）</span>';
    const rv = c.review;
    let body = '';
    if (rv) {
      const stale = rv.basedOnActual != null && String(rv.basedOnActual).trim() !== String(f.note || '').trim();
      body = `<div class="rv-box ${rv.verdict === 'not_derivable' ? 'rv-no' : ''}">
        ${stale ? '<div class="rv-warn">⚠ 这份复盘依据的是改动前的实况，可再按一次「AI 复盘」。</div>' : ''}
        ${(rv.misreads || []).length ? `<div><b>断错分析</b>${rv.closer ? `<div class="muted">两份断语：<b>${esc(RV.CLOSER_LABEL[rv.closer] || rv.closer)}</b></div>` : ''}${rv.misreads.map((m) => `<div class="rv-item">· ${m.side === 'liuren' ? '<span class="muted">〔六壬断〕</span>' : ''}断言：「${esc(m.claim)}」<br>　实际：${esc(m.actual || '—')}${m.why ? `<br>　读偏在：${esc(m.why)}` : ''}${m.basedOn ? `<br>　<span class="muted">依据：${esc(RV.category(m.basedOn))}（${esc(m.basedOn)}）</span>` : ''}</div>`).join('')}</div>` : ''}
        ${(rv.wrong || []).length ? `<div class="rv-warn">⚠ 解读当时看错盘：${rv.wrong.map((x) => `说${esc(x.sign)}在${esc(x.saidName)}宫，盘上在${esc(x.realName)}宫`).join('；')}（程序核对，非 AI）</div>` : ''}
        ${(rv.asks || []).length ? `<div style="margin-top:4px;"><b>逐问对错</b>${rv.asks.map((a) => `<div class="rv-item">· ${esc(a.no)}、${esc(a.ask)}<br>　奇门 ${esc(RV.MARK_LABEL[a.qimen])}${c.aiLr ? `，六壬 ${esc(RV.MARK_LABEL[a.liuren])}` : ''}${a.actual ? `；实际：${esc(a.actual)}` : ''}</div>`).join('')}</div>` : ''}
        <div style="margin-top:4px;"><b>当时该怎么断</b> <span class="muted">（${esc(VERDICT_LABEL[rv.verdict] || rv.verdict)}）</span>
          <div class="rv-item" style="white-space:pre-wrap;">${rv.verdict === 'not_derivable' ? esc(rv.whyNotDerivable || '') + '<br><span class="muted">—— 这是允许且重要的答案：强行圆说比承认断不出更有害。</span>' : esc(rv.correction || '')}</div></div>
        ${(rv.misweighted || []).length ? `<div style="margin-top:4px;"><b>偏差所在</b>${rv.misweighted.map((m) => `<div class="rv-item">· ${esc(RV.category(m.itemId))}（${esc(m.itemId)}）${esc(HOW_LABEL[m.how] || m.how)}——${esc(m.why)}</div>`).join('')}</div>` : ''}
        ${rv.lesson ? `<div style="margin-top:4px;">💡 下次留意：${esc(rv.lesson)} <span class="muted">（单案心得，未经多案验证）</span></div>` : ''}
        ${(rv.observations || []).length ? `<div class="muted" style="margin-top:4px;">观察（供参考，非结论）：${rv.observations.map((o) => '<br>· ' + esc(o)).join('')}</div>` : ''}
        <div class="muted" style="font-size:11px;margin-top:4px;">${esc(String(rv.at || '').slice(0, 16).replace('T', ' '))}${rv.model ? ' · ' + esc(rv.model) : ''}${rv.noChart ? ' · 未能重排当时的盘，只据解读与规则票复盘' : ''}${rv.dropped ? ' · 丢弃无效项 ' + rv.dropped + ' 条' : ''}</div>
      </div>`;
    }
    return `<div class="rv">
      <div><b>规则对错</b>（按实况算，非 AI）：${rcLine}</div>
      <button class="btn" data-act="review"${(jobs.get('review:' + c.id) || {}).state === 'run' ? ' disabled' : ''} style="padding:4px 12px;font-size:13px;background:#8a6d3b;margin-top:4px;">🤖 AI 复盘：哪里断错、当时该怎么断</button>
      <span class="muted" data-k="rvtag" data-job="review:${esc(c.id)}">${esc(jobText('review:' + c.id))}</span>
      <div class="muted" style="font-size:11px;">要先写好 ① 实际发生了什么并归档。只许用当时盘上已有的条目；断不出就如实说断不出。结果存进本案例，不动计分。</div>
      ${body}</div>`;
  }

  async function runReview(c) {
    const key = 'review:' + c.id, fail = (t) => { setJob(key, { state: 'fail', msg: t }); };
    if ((jobs.get(key) || {}).state === 'run') return;
    if (!c.feedback || !c.feedback.archived) { fail('请先回填并归档'); return; }
    const note = c.feedback.note;
    if (!String(note || '').trim()) { fail('请先写好 ① 实际发生了什么，按「更新」后再复盘——复盘全靠这段'); return; }
    if (typeof LLM === 'undefined') { fail('AI 模块未载入'); return; }
    setJob(key, { state: 'run', msg: '复盘中…', n: 0, t0: Date.now() });
    const btn = () => { const e = cardOf(c.id); return e && e.querySelector('button[data-act="review"]'); };
    if (btn()) btn().disabled = true;
    try {
      const rb = rebuild(c);
      const list = RV.items(c, rb ? rb.text : '', rb ? rb.lr : []);
      // 问了几件的逐件比对；解读把门、星落宫说错的由程序查出，不靠 AI 去找
      const parts = window.ChuanRenWenJu ? window.ChuanRenWenJu.split(c.question).parts : [];
      const wrong = rb && window.ChuanRenHeDui && c.ai ? window.ChuanRenHeDui.check(c.ai.answer, rb.pan) : [];
      const opts = { parts: parts.length > 1 ? parts : [], wrong };
      const p = await askJson(key, RV.prompt(c, list, opts), (t) => RV.parse(t, c, list, opts), false);
      if (!p.ok) { fail('AI 两次都没答成可用的格式：' + p.error + '，可稍后再试'); return; }
      const saved = await mutate(c.id, (cur) => RV.apply(cur, p, { at: new Date().toISOString(), model: p.model, basedOnActual: note, noChart: !rb, dropped: p.dropped.length, wrong }));
      setJob(key, null);
      if (saved) patchCard(saved);
    } catch (e) { fail('复盘失败：' + (e.message || e)); }
    finally { if (btn()) btn().disabled = false; }
  }

  function reviewSummaryHtml() {
    if (!RV) return '';
    const sm = RV.summarize(cache);
    if (!sm.n) return '<h4 style="margin:12px 0 4px;">复盘汇总</h4><p class="muted">还没有做过 AI 复盘的案例。归档时写好实况描述，再在案例里按「AI 复盘」。</p>';
    const list = (rows) => rows.length ? rows.map(([k, n]) => `<div>· ${esc(k)}：${n}</div>`).join('') : '<div class="muted">（无）</div>';
    return `<h4 style="margin:12px 0 4px;">复盘汇总（${sm.n} 例）</h4>
      <p>当时盘面：可断出 ${sm.verdict.derivable}、部分可断 ${sm.verdict.partly_derivable}、<b>断不出 ${sm.verdict.not_derivable}</b>
        <span class="muted">（断不出多，说明是盘本身没给信息，不是读错）</span></p>
      ${sm.asks.qimen.n ? `<p>一题多问的，逐问对错：奇门 ${sm.asks.qimen.n} 问对 ${sm.asks.qimen.right}、半对 ${sm.asks.qimen.half}${sm.asks.liuren.n ? `；六壬 ${sm.asks.liuren.n} 问对 ${sm.asks.liuren.right}、半对 ${sm.asks.liuren.half}` : ''} <span class="muted">（AI 比对，只作参考，不进计分）</span></p>` : ''}
      <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:13px;">
        <div><b>断错最常挂在</b>${list(sm.misreadBy)}</div>
        <div><b>最常读偏的条目</b>${list(sm.misweighted)}</div>
      </div>
      ${sm.lessons.length ? `<div style="margin-top:6px;font-size:13px;"><b>近期单案心得</b>${sm.lessons.map((l) => `<div>· ${esc(l.lesson)} <span class="muted">——${esc(l.q)}</span></div>`).join('')}</div>` : ''}
      <p class="muted">这些是 AI 逐案指出的，只作找规律的线索：同一类偏差反复出现，才值得写成候选规则，再按规矩检验。</p>`;
  }

  /* ---------- 列表 ---------- */
  function voteLine(c) {
    return (c.votes || []).map((v) => `${v.rule}:${v.rule === 5 ? (v.applicable ? '向' + (v.secondGongs || []).join('') : '—')
      : v.rule === 7 ? (v.picks && v.picks.length ? '期' + v.picks.join('') : '—')
      : v.verdict === '混' ? '混' : !v.applicable ? '弃' : v.vote > 0 ? '+' : '−'}`).join(' ');
  }
  function caseCard(c) {
    const f = c.feedback, o = CB.outcome(c);
    return `<details class="case-card" data-id="${esc(c.id)}"${openId === c.id ? ' open' : ''}><summary><b>${esc(c.question)}</b>
      <span class="muted">${esc(c.input.date)} · ${c.input.school === 'feipan' ? '飞盘' : '转盘'} · ${esc(c.input.ui)} · ${esc(c.liuren.keTi)} ${esc(c.liuren.sanChuan.join(''))}</span>
      ${f && f.archived ? `<span class="tag ${f.verdict === 'happened' ? 'ok' : (f.verdict === 'not_happened' || f.verdict === 'opposite') ? 'bad' : ''}">${esc(CB.VERDICT_LABEL[f.verdict] || '已归档')}</span>`
        + (o == null ? '' : `<span class="tag">${o ? '如愿' : '不如愿'}</span>`) : '<span class="tag">待回填</span>'}</summary>
      <div class="muted" style="margin:4px 0;">四柱 ${esc(Object.values(c.chart.siZhu || {}).join(' '))}　${esc(c.chart.juShu || '')}　规则票 ${voteLine(c)}　五行v1 ${c.wuxing ? esc(c.wuxing.verdict) : '—'}</div>
      <button type="button" class="btn case-load" data-load="${esc(c.id)}" title="照当时的起盘时间重排这一盘，并显示存档的 AI 解读">📂 载入盘局${c.ai ? '与 AI 解读' : ''}</button>
      ${c.ai ? `<details><summary class="muted">AI 解读（${esc(c.ai.model)}）</summary><div class="case-ai">${esc(c.ai.answer)}</div></details>` : ''}
      ${c.aiLr ? `<details><summary class="muted">六壬断（${esc(c.aiLr.model)}）</summary><div class="case-ai">${esc(c.aiLr.answer)}</div></details>` : ''}
      ${feedbackForm(c)}</details>`;
  }

  /** 影子追踪 v4（docs/SHADOW-v4.md）：同类事底率、时干宫八神 */
  function shadow4Html() {
    const D = window.ChuanRenDiLv; if (!D) return '';
    const s = D.stats(cache, CB), a = s.D1, b = s.D2, v = (x) => (x.verdict ? `<b>${x.verdict}</b>` : '<span class="muted">未到评估点</span>');
    return `<h4 style="margin:14px 0 6px;">影子追踪 v4 <span class="muted" style="font-weight:normal;">（${esc(s.spec.frozenAt)} 定；次日起录入的案例；只记账，不投票、不改 AI 解读）</span></h4>
      <div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>判法</th><th>检验集</th><th>判定</th></tr></thead><tbody>
      <tr><td>D1 同类事底率<br><span class="muted">失物、担心小事记如愿；重病问吉凶、求复合记不如愿（与盘无关）</span></td>
        <td>有 AI 结论 ${a.n} 题：底率对 ${a.right}，AI 对 ${a.ai}<br><span class="muted">${a.next ? `离${a.next.label}：${a.n}／${a.next.n}` : '两次评估都已到'}</span></td><td>${v(a)}</td></tr>
      <tr><td>D2 时干宫八神<br><span class="muted">乘吉神记不如愿，乘凶神记如愿（与书上相反，由旧案筛出，可能是碰巧）</span></td>
        <td>${b.n} 题，平衡准确率 ${pct(b.balanced)}；同批 AI ${pct(b.ai.balanced)}<br><span class="muted">${b.next ? `离${b.next.label}：${b.n}／${b.next.n} 题，如愿 ${b.pos}／${b.next.each}，不如愿 ${b.neg}／${b.next.each}` : '两次评估都已到'}</span></td><td>${v(b)}</td></tr>
      </tbody></table></div>`;
  }

  /** 影子追踪 v3（docs/SHADOW-v3.md）：奇门两条，比的是同批触发题上 AI 的对错 */
  function shadow3Html() {
    const S3 = window.ChuanRenShadow3;
    if (!S3) return '';
    const all = S3.stats(cache, CB), t = all.test;
    const v = (x) => (x.verdict ? `<b>${x.verdict}</b>` : '<span class="muted">未到评估点</span>');
    const row = (name, why, x, good) => `<tr><td>${name}<br><span class="muted">${why}</span></td>
      <td>触发且有 AI 结论 ${x.n} 题：这条对 ${x.ruleRight}，AI 对 ${x.aiRight}<br><span class="muted">${x.next ? `离${x.next.label}：${x.n}／${x.next.fired}` : '两次评估都已到'}；共 ${x.total} 题，有标注 ${x.labeled}，触发 ${x.fired}</span></td>
      <td>${v(x)}</td><td class="muted">${good}：触发 ${pct(x.goodRateFired)}，未触发 ${pct(x.goodRateRest)}</td></tr>`;
    return `<h4 style="margin:14px 0 6px;">影子追踪 v3 <span class="muted" style="font-weight:normal;">（${esc(all.spec.frozenAt)} 冻结；此日起录入的案例；只记账，不投票、不改 AI 解读）</span></h4>
      <div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>判法</th><th>检验集</th><th>判定</th><th>另记（不判定）</th></tr></thead><tbody>
      ${row('Q1 失物：空亡、伏吟不作找不到', '用神宫奇门空亡，或星伏吟、门伏吟 → 记找得到', t.Q1, '找到')}
      ${row('Q2 健康：芮乘白虎、用神宫门迫击刑凶格、初传蛇虎官鬼', '任一成立 → 记不如愿（病重、不好）', t.Q2, '如愿')}
      </tbody></table></div>
      <p class="muted">两条只在触发时出票。比的是同一批触发题上这条与 AI 解读谁对得多：这条比 AI 多对 ${Math.round(S3.MARGIN * 100)} 个百分点以上为通过，不比 AI 多对为停止，其余第一次继续、第二次停止。只用转盘。</p>`;
  }

  /** 影子追踪 v2（docs/SHADOW-liuren-v2.md）：只记账，不投票、不进规则票、不改 AI 解读 */
  function shadow2Html() {
    const S2 = window.LiurenShadow2;
    if (!S2) return '';
    const all = S2.stats(cache, CB, window.LiurenShadow), t = all.test, lb = all.lookback;
    const v = (x) => (x.verdict ? `<b>${x.verdict}</b>` : '<span class="muted">未到评估点</span>');
    const c2 = (x) => (x == null ? '—' : x.toFixed(2));
    const nx = (x, f) => (x.next ? `<span class="muted">离${x.next.label}：${f(x.next)}</span>` : '<span class="muted">两次评估都已到</span>');
    const ab = (o) => Object.entries(o || {}).map(([k, n]) => `${esc(k)} ${n}`).join('；') || '无';
    const hs = (h) => `${h.hit}／${h.n} 题，瞎猜 ${h.expect}，${h.ratio == null ? '—' : h.ratio + ' 倍'}${h.p == null ? '' : '，p＝' + h.p}`;
    let h = `<h4 style="margin:14px 0 6px;">影子追踪 v2 <span class="muted" style="font-weight:normal;">（${esc(all.spec.frozenAt)} 冻结；检验集为此日起录入的案例；只记账，不投票、不进规则票、不改 AI 解读）</span></h4>`;
    // N1
    const n1 = t.N1;
    h += `<p><b>N1 天干融合</b>〔探原 64 × 奇门落宫〕：符合条件 ${n1.eligible} 题，出票 ${n1.n} 题，平衡准确率 ${pct(n1.balanced)}；同批 AI 结论 ${pct(n1.ai.balanced)}　判定：${v(n1)}<br>
      ${nx(n1, (e) => `出票 ${n1.n}／${e.n} 题，如愿 ${n1.pos}／${e.each}，不如愿 ${n1.neg}／${e.each}`)}<br><span class="muted">弃权：${ab(n1.abstain)}</span></p>
      <div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>N1 各条件单看（描述，不判定）</th><th>题数</th><th>平衡准确率</th></tr></thead><tbody>
      ${n1.factors.map((f) => `<tr><td>${esc(f.name)}</td><td>${f.n}</td><td>${pct(f.balanced)}</td></tr>`).join('')}</tbody></table></div>`;
    // N3
    const n3 = t.N3, row3 = (k, x) => `<tr><td>${k}</td><td>${x.fast}／${x.slow}／${x.abstain}</td><td>${c2(x.c)}</td><td>${x.medFast == null ? '—' : x.medFast}／${x.medSlow == null ? '—' : x.medSlow}</td></tr>`;
    h += `<p><b>N3 迟速融合</b>〔探原 87 × 纲要应期5〕：有实际应期 ${n3.n} 题；两边一致 ${(n3.relation || {})['一致'] || 0}、相反 ${(n3.relation || {})['相反'] || 0}、一边不定 ${(n3.relation || {})['有一边不定'] || 0}　判定（合看）：${v(n3)}<br>
      ${nx(n3, (e) => `合看判速 ${n3.fused.fast}／${e.each}，判迟 ${n3.fused.slow}／${e.each}`)}</p>
      <div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>迟速</th><th>判速／判迟／不定</th><th>一致性 C（瞎猜 0.50）</th><th>相隔天数中位数（速／迟）</th></tr></thead><tbody>
      ${row3('六壬单看', n3.lr)}${row3('奇门单看', n3.qm)}${row3('两边合看（一致才判）', n3.fused)}</tbody></table></div>`;
    // S7
    const s7 = t.S7, F = s7.F;
    h += `<div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>应期（实际应期日支）</th><th>命中／瞎猜</th><th>判定</th></tr></thead><tbody>
      <tr><td>S7-A 初传合为成期、末传冲为散期〔探原 72〕<br><span class="muted">成期 ${hs(s7.A.cheng)}；散期 ${hs(s7.A.san)}</span></td><td>${hs(s7.A)}<br>${nx(s7.A, (e) => `${s7.A.n}／${e.n} 题`)}</td><td>${v(s7.A)}</td></tr>
      <tr><td>S7-B 末传合（现行规则 7 所用）</td><td>${hs(s7.B)}<br>${nx(s7.B, (e) => `${s7.B.n}／${e.n} 题`)}</td><td>${v(s7.B)}</td></tr>
      <tr><td>现行规则 7</td><td>${hs(s7.combos.r7)}</td><td class="muted">对照</td></tr>
      <tr><td>规则 7 ＋ S7-A</td><td>${hs(s7.combos.r7A)}</td><td class="muted">组合</td></tr>
      <tr><td>规则 7 ＋ S7-B</td><td>${hs(s7.combos.r7B)}</td><td class="muted">组合</td></tr>
      <tr><td>规则 7 ＋ S7-A ＋ S7-B</td><td>${hs(s7.combos.all)}</td><td class="muted">组合</td></tr>
      </tbody></table></div>
      <p class="muted">起盘当天就应验的除外（描述，不判定）：S7-A ${hs(s7.notSameDay.A)}；S7-B ${hs(s7.notSameDay.B)}；规则 7 ${hs(s7.notSameDay.r7)}。</p>
      <p class="muted">S7-F 首从发用（只记录，不判定）：本日 ${F.日.hit}／${F.日.n}，当时（当天）${F.时.hit}／${F.时.n}，日枝推 ${F.日枝推.hit}／${F.日枝推.n}，旬首（本旬内）${F.旬.hit}／${F.旬.n}；其余（年、月、月将）${F.其余} 题未核，此法不取 ${F.不取} 题。</p>`;
    // S8-A
    const s8row = (name, x, k1, k2) => `<tr><td>${name}</td><td>逢墓 ${x.fired} 题${k1} ${pct(x.firedRate)}；不逢墓 ${x.rest} 题${k1} ${pct(x.restRate)}<br>${nx(x, (e) => `逢墓 ${x.fired}／${e.fired}，不逢墓 ${x.rest}／${e.rest}`)}</td><td>${v(x)}</td>
      <td class="muted">${k2}：逢墓 ${pct(x.secondary.firedRate)}，不逢墓 ${pct(x.secondary.restRate)}（${x.secondary.n} 题）；同批规则 8 对「发生」${x.rule8.n} 题，平衡 ${pct(x.rule8.balanced)}</td></tr>`;
    h += `<div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>S8-A 发用逢墓〔探原 63〕</th><th>检验集</th><th>判定</th><th>另记（不判定）</th></tr></thead><tbody>
      ${s8row('失物：物在', t.S8A.lost_item, '东西还在', '最后找回')}${s8row('行人：人归', t.S8A.traveler, '人回来了', '最后平安')}</tbody></table></div>`;
    // 组合与重复证据
    const cb = t.combo;
    h += `<div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>组合实验（如愿题 ${cb.n} 题，同一批）</th><th>出票率</th><th>出票题平衡准确率</th><th>全集正确率（弃权算半对）</th></tr></thead><tbody>
      ${cb.rows.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${pct(x.coverage)}</td><td>${pct(x.balanced)}（${x.n} 题）</td><td>${pct(x.adjusted)}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">重复证据：${cb.pairs.map((p) => `${p.a}×${p.b} 同题出票 ${p.both}，同向 ${pct(p.same)}`).join('；')}。N1 与 S2（初传旬空）同题出票 ${cb.n1s2} 题——初传空则无遁干，两条结构上互斥。</p>
      <p class="muted">回看（冻结前录入，不计入判定）：N1 出票 ${lb.N1.n}；N3 有应期 ${lb.N3.n}；S7-A ${hs(lb.S7.A)}；S7-B ${hs(lb.S7.B)}。N1、N3 要起盘时存下的奇门盘，冻结前的案例没有，故为 0。</p>`;
    return h;
  }

  /** 六壬判法影子追踪 v1（docs/SHADOW-liuren-v1.md）：只记账，不投票 */
  function shadowHtml() {
    const SH = window.LiurenShadow;
    if (!SH) return '';
    const s = SH.stats(cache, CB), a = s.S1, b = s.S2;
    const v = (x) => (x.verdict ? `<b>${x.verdict}</b>` : '<span class="muted">未到评估点</span>');
    const n1 = a.next ? `离${a.next.label}还差 ${Math.max(0, a.next.n - a.test.n)} 题（且如愿、不如愿各 ≥${a.next.each}，现 ${a.test.pos}／${a.test.neg}）` : '两次评估都已到';
    const c3 = s.S3;
    const n3 = c3.next ? `离${c3.next.label}还差 ${Math.max(0, c3.next.n - c3.test.n)} 题（且如愿、不如愿各 ≥${c3.next.each}，现 ${c3.test.pos}／${c3.test.neg}）` : '两次评估都已到';
    const n2 = b.next ? `离${b.next.label}：触发 ${b.test.fired}／${b.next.fired}，未触发 ${b.test.rest}／${b.next.rest}` : '两次评估都已到';
    return `<h4 style="margin:14px 0 6px;">六壬判法影子追踪 v1 <span class="muted" style="font-weight:normal;">（${esc(s.spec.frozenAt)} 冻结；只记账，不投票、不进规则票）</span></h4>
      <div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>判法</th><th>检验集（${esc(s.spec.frozenAt)} 起录入）</th><th>判定</th><th>回看（此前录入，不计入判定）</th></tr></thead><tbody>
      <tr><td>S1 干上神生克日干〔探原 61〕<br><span class="muted">生干记如愿，克干记不如愿，其余不投票</span></td>
        <td>${a.test.n} 题，平衡准确率 ${pct(a.test.balanced)}；同批 AI 结论 ${pct(a.test.ai.balanced)}<br><span class="muted">${n1}</span></td><td>${v(a)}</td>
        <td class="muted">${a.lookback.n} 题，平衡准确率 ${pct(a.lookback.balanced)}</td></tr>
      <tr><td>S2 初传落旬空〔探原 63〕<br><span class="muted">初传旬空记「事不发生」，不空不投票</span></td>
        <td>触发 ${b.test.fired} 题，事发生 ${pct(b.test.firedRate)}；未触发 ${b.test.rest} 题，事发生 ${pct(b.test.restRate)}<br><span class="muted">${n2}</span></td><td>${v(b)}</td>
        <td class="muted">触发 ${b.lookback.fired} 题发生 ${pct(b.lookback.firedRate)}；未触发 ${b.lookback.rest} 题发生 ${pct(b.lookback.restRate)}</td></tr>
      <tr><td>S3 类神九处〔探原 66、75〕<br><span class="muted">类神现于课传年命、旺相不空、与日辰生合记如愿；不见、休囚、空亡、刑克记不如愿</span></td>
        <td>${c3.test.n} 题，平衡准确率 ${pct(c3.test.balanced)}；同批 AI 结论 ${pct(c3.test.ai.balanced)}<br><span class="muted">${n3}</span></td><td>${v(c3)}</td>
        <td class="muted">${c3.lookback.n} 题，平衡准确率 ${pct(c3.lookback.balanced)}</td></tr>
      </tbody></table></div>
      <p class="muted">S1、S3 判定同各规则。S2 是单向判法：到评估点时，未触发组的发生率比触发组高 ${Math.round(SH.S2_MARGIN * 100)} 个百分点以上为通过，不高于触发组为停止，其余第一次继续、第二次停止。回看一栏的案例在定规格前已看过，只供参考。</p>`;
  }

  /** 规则 7 检验集（v2.3 定案后录入，2026-11-05 起）：口径 kt 2026-12-10 定 */
  function r7Html(t, pending) {
    if (!t) return '';
    // 口径写明「补判后」才判：还有没补判的，判定先不显示（与时间无关的题尚未剔除）
    if (pending && t.verdict) t = Object.assign({}, t, { verdict: '', held: true });
    const nx = t.next ? `离${t.next.label}：${t.n}／${t.next.n} 题` : '两次评估都已到';
    return `<b>规则 7 检验集</b>（2026-11-05 起录入）：${t.n} 题命中 ${t.hit}，瞎猜期望 ${t.expect}${t.ratio == null ? '' : `，${t.ratio} 倍`}${t.p == null ? '' : `，p＝${t.p}`}　判定：${t.verdict ? `<b>${t.verdict}</b>` : t.held ? '<span class="muted">先补判（上方按钮），补完才判</span>' : '<span class="muted">未到评估点</span>'}<br>
      ${ES && ES.EVAL_R7 ? `<span class="muted">定案：${ES.EVAL_R7.at} 第一次评估判<b>${ES.EVAL_R7.verdict}</b>（${ES.EVAL_R7.test.n} 题命中 ${ES.EVAL_R7.test.hit}，瞎猜 ${ES.EVAL_R7.test.expect}），已不送进 AI 解读；第二次评估在 ≥100 题时。</span><br>` : ''}
      <span class="muted">${nx}。口径：≥1.5 倍且 p＜0.05 通过；命中不多于瞎猜期望停止；其余第一次继续、第二次停止。上面一行含定规格前的案例，只作参照。</span>`;
  }
  const ES = window.ChuanRenEvalStatus;   // 第一次评估的定案（core/evalStatus.js）
  function statsHtml() {
    const s = CB.stats(cache, { rulesVersion: window.ChuanRenRules && window.ChuanRenRules.VERSION }), st = s.stage;
    const nextTxt = st.next ? `离${st.next.label}：还差 ${Math.max(0, st.next.n - s.yesno)} 题（且如愿、不如愿各 ≥${st.next.each}，现 ${s.pos}／${s.neg}）` : '两次评估都已到';
    const hc = s.aiHit.counts;
    let h = `<p>AI 解读应验：${s.aiHit.n} 条，完全应验 ${hc.happened}、部分 ${hc.partial}、未应验 ${hc.not_happened}、相反 ${hc.opposite}；
      应验分 <b>${s.aiHit.avg == null ? '—' : (s.aiHit.avg * 100).toFixed(1) + '%'}</b> <span class="muted">（完全 1、部分 0.5，同奇门 app）</span></p>`;
    h += `<p>已归档 ${s.archived} 条（去重后），其中可计分的是非题 ${s.yesno} 题：如愿 ${s.pos}、不如愿 ${s.neg}。${s.unlabeled ? `<br><span class="muted">还有 ${s.unlabeled} 条没判读（AI 未设置或判读失败），暂不进规则计分。</span>` : ''}<br>${nextTxt}。</p>`;
    if (s.pending) h += `<p class="fill-box">有 ${s.pending} 条旧案例还没让 AI 判「题目与时间有无关系」、代填应期日期、方位与失物行人几项（AI 只看问句与实况；你手填过的不动）。
      <button class="btn" id="fillBtn" style="padding:2px 10px;font-size:12px;">${fillRun ? '停止' : `补判这 ${s.pending} 条`}</button> <span class="muted" id="fillOut">${esc(fillMsg)}</span></p>`;
    else if (fillMsg) h += `<p class="fill-box muted" id="fillOut">${esc(fillMsg)}</p>`;
    if (s.conflicts) h += `<p class="fill-box">有 ${s.conflicts} 条手填的实际应期与实况里写的日期不同（多半是把回填那天当成了应期）。在「已归档」里找标 ⚠ 的几条核一下。</p>`;
    h += `<div class="tbl-wrap"><table class="rule-table acc-table"><thead><tr><th>判断</th><th>题数</th><th>平衡准确率</th><th>准确率</th><th>同题对比<br><span class="muted" style="font-weight:normal;">规则对／AI 对</span></th><th>判定</th></tr></thead><tbody>`;
    h += `<tr><td>AI 结论（奇门为主，基准；方向由应验程度推出）</td><td>${s.ai.n}</td><td>${pct(s.ai.balanced)}</td><td>${pct(s.ai.acc)}</td><td class="muted">—</td><td class="muted">—</td></tr>`;
    if (s.duan) {
      const d = s.duan;
      h += `<tr><td>奇门断（结论行，2026-12-20 起）</td><td>${d.qm.n}</td><td>${pct(d.qm.balanced)}</td><td>${pct(d.qm.acc)}</td><td>${d.both.n ? `${d.both.qm}／<span class="muted">六壬</span> ${d.both.lr}<span class="muted">（${d.both.n} 题）</span>` : '—'}</td><td class="muted">只报数</td></tr>`;
      h += `<tr><td>六壬断（另一份，只看六壬）</td><td>${d.lr.n}</td><td>${pct(d.lr.balanced)}</td><td>${pct(d.lr.acc)}</td><td>${d.both.n ? `<span class="muted">两份同断 ${d.both.agree} 题，同断而对 ${d.both.agreeRight}</span>` : '—'}</td><td class="muted">只报数</td></tr>`;
    }
    h += `<tr><td>五行推理 v1</td><td>${s.wuxing.n}</td><td>${pct(s.wuxing.balanced)}</td><td>${pct(s.wuxing.acc)}</td><td class="muted">—</td><td class="muted">参照</td></tr>`;
    for (const k of [1, 2, 3, 4, 6, 8, 9, 10]) {
      const r = s.rules[k];
      h += `<tr><td>规则 ${k} ${RULE_NAME[k]}</td><td>${r.n}</td><td>${pct(r.balanced)}</td><td>${pct(r.acc)}</td><td>${r.vsAi && r.vsAi.n ? `${r.vsAi.rule}／${r.vsAi.ai}<span class="muted">（${r.vsAi.n} 题）</span>` : '—'}</td><td>${r.verdict ? `<b>${r.verdict}</b>` : '<span class="muted">未到评估点</span>'}${ES && ES.statusOf(k) ? `<div class="muted">定案（${ES.evalAt(k)}）：${ES.statusOf(k)}</div>` : ''}</td></tr>`;
    }
    h += `</tbody></table></div>`;
    h += `<p style="margin-top:8px;">规则 5 方位（只计第二方位与奇门方位不同的方位题）：${s.rule5.n} 题${s.rule5.byAi ? `（其中 ${s.rule5.byAi} 题由 AI 从实况代填）` : ''}，第二方位命中 ${s.rule5.second}，奇门方位命中 ${s.rule5.qimen}。<br>
      规则 4 应期候选（末传支日）：${s.rule4YingQi.n} 题有实际应期，命中 ${s.rule4YingQi.hit}。<br>
      规则 7 应期融合·穿壬：${s.rule7.n} 题有实际应期${s.rule7.byAi ? `（其中 ${s.rule7.byAi} 题由 AI 从实况代填）` : ''}，命中 ${s.rule7.hit}（瞎猜期望 ${s.rule7.expect}）${s.rule7.untimed ? `；另有 ${s.rule7.untimed} 题判为与时间无关，应期不计` : ''}。<br>
      其中 v2.3 贵人冲空（单看贵人之支）：${s.rule7.gui.n} 题，命中 ${s.rule7.gui.hit}（瞎猜期望 ${s.rule7.gui.expect}）。<br>
      ${r7Html(s.rule7.test, s.pending)}</p>
      <p class="muted">规则账本按版本分开：只计本版（v${esc(String((window.ChuanRenRules || {}).VERSION || '').split('.')[0])}）录入的案例；AI 与五行 v1 全计。</p>`;
    h += shadowHtml();
    h += shadow2Html();
    h += shadow3Html();
    h += shadow4Html();
    h += `<p class="muted">同题对比：规则出了票、又有 AI 结论的同一批题上，规则与 AI 各判对几题（规则 8 对「发生」）。只作参照，不进判定。<br>
      口径照冻结规格：平衡准确率＝如愿题判对率与不如愿题判对率的平均，瞎猜为 50%；弃权不计。
      判定只在到达评估点时给出：比 AI 结论高 5 个百分点以上且本身 ≥55% 为通过；低于 AI 结论为停止；其余第一次评估继续、第二次停止。<br>
      奇门断、六壬断：照两份解读末行的结论行（会发生／不会发生），对照盲标的盼怕换成如愿与否记对错；「不定」不计${s.duan && s.duan.undecided ? `（六壬断「不定」${s.duan.undecided} 题）` : ''}。两行同一把尺，同题对比只算两份都有结论的题。不是规则，不设判定，只报数。</p>`;
    return h;
  }

  function render() {
    [...$('caseTabSeg').children].forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const box = $('caseBody');
    if (tab === 'stats') { box.innerHTML = statsHtml() + reviewSummaryHtml(); return; }
    const rows = cache.filter((c) => (tab === 'open') !== !!(c.feedback && c.feedback.archived));
    box.innerHTML = rows.length ? rows.map(caseCard).join('') : `<p class="muted">${tab === 'open' ? '没有待回填的案例。排盘、填好占问后按「存为案例」。' : '还没有归档的案例。'}</p>`;
  }

  /* ---------- 导出／导入 ---------- */
  async function exportCases() {
    const data = await store.exportAll(new Date().toISOString());
    data.format = CB.FORMAT; data.app = 'qimen-chuanren';   // 与奇门 app 的导出区分，免得互相导入
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `qimen-chuanren-cases-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function importCases(file) {
    try {
      const data = JSON.parse(await file.text());
      // 更正文件：只改所列案例的「实际应期」一栏（空串＝清空，日支随之重算），
      // 和／或换上「补判」代填（aiFill；只在案例的实况与文件里所记的一字不差时才换，实况改过的跳过）；别的栏一概不动
      if (data.format === 'qimen-chuanren-yingqi-patch') {
        let done = 0, same = 0, miss = 0, fill = 0, stale = 0, lab = 0;
        for (const p of data.patches || []) {
          const c = await store.get(p.id);
          if (!c || !c.feedback) { miss++; continue; }
          let changed = false;
          if ('actualDate' in p) {
            if ((c.feedback.actualDate || '') === (p.actualDate || '')) same++;
            else { c.feedback.actualDate = p.actualDate || ''; c.feedback.actualDayZhi = dayZhiOf(c.feedback.actualDate); done++; changed = true; }
          }
          if (p.aiFill) {
            if (String(c.feedback.note || '').trim() === String(p.note || '').trim()) { c.feedback.aiFill = p.aiFill; fill++; changed = true; }
            else stale++;
          }
          // 判读更正（是非题、盼怕、发生）：同样要实况一字不差；你手改过的不动
          if (p.labels) {
            if (String(c.feedback.note || '').trim() !== String(p.note || '').trim()) stale++;
            else if (!(c.feedback.labels && c.feedback.labels.by === 'manual')) { c.feedback.labels = p.labels; lab++; changed = true; }
          }
          if (changed) await store.save(c);
        }
        $('caseSaveTag').textContent = `应期更正：改了 ${done} 例，原已相同 ${same} 例，找不到 ${miss} 例` +
          (lab ? `；判读更正 ${lab} 例` : '') +
          (fill || stale ? `；补判代填换上 ${fill} 例${stale ? `，实况已改过而跳过 ${stale} 例` : ''}` : '');
        await refresh();
        return;
      }
      if (data.format !== CB.FORMAT) throw new Error('这不是穿壬的案例导出（奇门 app 的案例本请在奇门 app 里导入）');
      const r = await store.importAll(data);
      $('caseSaveTag').textContent = `导入：新增 ${r.added}，更新 ${r.updated}，跳过 ${r.skipped}`;
      await refresh();
    } catch (e) { $('caseSaveTag').textContent = '导入失败：' + e.message; }
  }

  /* ---------- 事件 ---------- */
  $('caseSaveBtn').addEventListener('click', saveCurrent);
  $('caseTabSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { tab = b.dataset.tab; render(); } });
  $('caseExportBtn').addEventListener('click', exportCases);
  $('caseImportInput').addEventListener('change', (e) => { if (e.target.files[0]) importCases(e.target.files[0]); e.target.value = ''; });
  $('caseBody').addEventListener('click', async (e) => {
    const fb0 = e.target.closest('#fillBtn');
    if (fb0) { await backfill(fb0); return; }
    const ld = e.target.closest('button[data-load]');
    if (ld) {
      const c = cache.find((x) => x.id === ld.dataset.load);
      const r = c && window.ChuanRenApp && window.ChuanRenApp.loadCase ? window.ChuanRenApp.loadCase(c) : { ok: false, why: '载入失败' };
      if (!r.ok) alert(r.why || '载入失败');
      return;
    }
    const dayBtn = e.target.closest('button[data-day]');
    if (dayBtn) {
      const box = dayBtn.closest('.fb'), c = cache.find((x) => x.id === box.dataset.id), d0 = c && askDayOf(c);
      if (d0) { const d = new Date(d0 + 'T12:00:00'); d.setDate(d.getDate() + Number(dayBtn.dataset.day)); const p2 = (n) => String(n).padStart(2, '0');
        box.querySelector('[data-k="date"]').value = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
      return;
    }
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    const box = btn.closest('.fb'), c = cache.find((x) => x.id === box.dataset.id); if (!c) return;
    if (btn.dataset.act === 'del') { if (confirm('删除这条案例？')) { await store.remove(c.id); await refresh(); } return; }
    if (btn.dataset.act === 'review') { await runReview(c); return; }
    const tag = (t) => { const e = box.querySelector('[data-k="fbtag"]'); if (e) e.textContent = t; };
    openId = c.id;
    if (btn.dataset.act === 'label-save') {
      const v = (k) => box.querySelector(`[data-lab="${k}"]`).value;
      c.feedback.labels = { type: v('type'), want: v('want'), happened: v('happened'), by: 'manual', at: new Date().toISOString() };
      c.feedback.timedSet = v('timed');
      if ((jobs.get('label:' + c.id) || {}).state === 'fail') setJob('label:' + c.id, null);
      c.updatedAt = new Date().toISOString();
      try { await store.save(c); await refresh(); } catch (err) { alert(err.message); }
      return;
    }
    if (btn.dataset.act === 'relabel') { queueLabel(c.id, 'all'); return; }
    // 归档／更新
    const fb = readForm(box, c.feedback);
    if (!fb.note) { tag('请先写 ① 实际发生了什么'); return; }
    if (!fb.verdict) { tag('请选 ② 应验程度'); return; }
    // 起局已过三天以上，实际应期却填成今天：多半是把回填日当成了应期。提醒一次，再按一次才存
    const today = (() => { const d = new Date(), p2 = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; })();
    const ask = askDayOf(c);
    if (fb.actualDate && fb.actualDate === today && ask && (Date.parse(today) - Date.parse(ask)) / 864e5 >= 3
      && fb.actualDate !== (c.feedback || {}).actualDate && box.dataset.dateWarned !== today) {
      box.dataset.dateWarned = today;
      tag('⚠ 实际应期填的是今天，而起局在 ' + ask + '。事情真是今天发生的吗？是就再按一次；若只是今天回填，请改成事情发生那天，或留空。');
      return;
    }
    c.feedback = fb; c.updatedAt = new Date().toISOString();
    try { await store.save(c); } catch (err) { alert(err.message); return; }
    await refresh();
    if (CB.needsLabel(c)) queueLabel(c.id, '');
  });

  /** 从别处（复盘心得）打开某一例：切到所在分页、展开、滚过去 */
  async function openCase(id) {
    if (!cache.length) cache = await store.list();
    const c = cache.find((x) => x.id === id);
    if (!c) return false;
    tab = c.feedback && c.feedback.archived ? 'done' : 'open';
    openId = id;
    render();
    const el = document.querySelector('.case-card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }
  window.ChuanRenCases = { store, refresh, openCase, list: () => store.list(), stats: () => CB.stats(cache) };
  refresh();
})();
