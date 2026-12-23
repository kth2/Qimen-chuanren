/* 奇门穿壬 · AI 解读
 *
 * 与 Qimen-pwa 共用：
 *   · LLM（vendor/qimen-pwa/llm.js）：Gemini / Ollama / OpenAI 兼容端点，流式、重试、备用链都照旧。
 *     设置存在同一个 localStorage 键（qm_llm_cfg）。两个 app 都在 kth2.github.io 下，同源，
 *     所以在任一边填过的 key 与模型，另一边直接可用。
 *   · 奇门提示词：引擎 zhuanpanPredict / feipanPredict.buildPrompt，载入各派自己的解断纲要
 *     （vendor/qimen-pwa/assets/*-method.md），两派零串味照旧。
 *   · 旺衰四害、应期：Qimen-pwa 的 WangShuai / YingQi 模块原样调用。五行推理 v1 自 2026-12-01 起不给 AI 看（证据包以 omit 略去）。
 *   · 问句方向（怕发生之事）：Qimen-pwa 的 Framing 模块原样调用；纪律第 11 条照奇门 app E30 改写成穿壬用语。
 * 本文件只新增：「穿壬·六壬层」一段（事实与规则票），以及约束模型怎样用它的几条纪律。
 *
 *   · 结构化证据包（象义判读、应期时间线、类象用神、力量校验、证据合流、吟局、八十一格、时格、取数）：
 *     Qimen-pwa core/reading.js 的 evidenceFor 原样调用，与奇门 app 同一份编排、同一份知识库。
 *     未带的一项：奇门 app 案例本的经验附注与本机修订集（那是奇门 app 自己的案例本，穿壬不读）。
 *     证据包排不出时（知识库没载到等），退回旺衰、应期两段。
 */
(function () {
  const QM = window.QM, MD = window.MdLite, TDP = window.LiurenTianDiPan, FR = window.Framing, TL = window.LiurenTuiLi;
  const ES = window.ChuanRenEvalStatus;   // 规则评估判定（core/evalStatus.js）：判停止的不送进 AI
  const R7_STOPPED = !!(ES && ES.stopped(7));   // 规则 7 应期 2026-12-10 评估判停止：AI 应期只走奇门一路
  const $ = (id) => document.getElementById(id);
  const esc = (s) => (s == null ? '' : String(s)).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const GONG_NAME = { 1: '坎一', 2: '坤二', 3: '震三', 4: '巽四', 5: '中五', 6: '乾六', 7: '兑七', 8: '艮八', 9: '离九' };
  const ZHI_GONG = TDP.ZHI_GONG;

  /* ---------- 设置（字段与 Qimen-pwa 一一对应，存同一个键） ---------- */
  function showProvFields() {
    const p = $('cfgProvider').value;
    document.querySelectorAll('.prov').forEach((el) => { el.style.display = el.classList.contains('prov-' + p) ? '' : 'none'; });
  }
  function updateProviderTag() { const i = LLM.info(); $('aiProviderTag').textContent = `${i.provider}/${i.model}`; }
  function loadCfgForm() {
    const c = LLM.getCfg();
    $('cfgProvider').value = c.provider || 'gemini';
    $('cfgGeminiKey').value = c.geminiKey || ''; $('cfgGeminiModel').value = c.geminiModel || '';
    $('cfgOllamaUrl').value = c.ollamaUrl || ''; $('cfgOllamaModel').value = c.ollamaModel || '';
    $('cfgCustomUrl').value = c.customUrl || ''; $('cfgCustomKey').value = c.customKey || ''; $('cfgCustomModel').value = c.customModel || '';
    $('cfgGeminiFallbackModel').value = c.geminiFallbackModel || '';
    $('cfgGeminiThinkingBudget').value = (c.geminiThinkingBudget === 0 || c.geminiThinkingBudget) ? c.geminiThinkingBudget : '';
    $('cfgCustomFallbackModel').value = c.customFallbackModel || '';
    const sec = (ms) => (ms ? String(Math.round(ms / 1000)) : '');
    $('cfgIdleTimeout').value = sec(c.idleTimeoutMs);
    $('cfgTotalTimeout').value = sec(c.totalTimeoutMs);
    $('cfgMaxRetries').value = (c.maxRetries === 0 || c.maxRetries) ? String(c.maxRetries) : '';
    $('cfgMaxTokens').value = c.maxTokens ? String(c.maxTokens) : '';
    $('cfgFallbackProvider').value = c.fallbackProvider || 'none';
    showProvFields(); updateProviderTag();
  }
  function formCfg() {
    // 先取已存配置再覆盖，Qimen-pwa 日后若多存了字段，这里保存时不会把它抹掉
    return Object.assign({}, LLM.getCfg(), {
      provider: $('cfgProvider').value,
      geminiKey: $('cfgGeminiKey').value.trim(), geminiModel: $('cfgGeminiModel').value.trim() || 'gemini-3.5-flash',
      ollamaUrl: $('cfgOllamaUrl').value.trim() || 'http://localhost:11434', ollamaModel: $('cfgOllamaModel').value.trim() || 'qwen3:latest',
      customUrl: $('cfgCustomUrl').value.trim(), customKey: $('cfgCustomKey').value.trim(), customModel: $('cfgCustomModel').value.trim() || 'gpt-3.5-turbo',
      geminiFallbackModel: $('cfgGeminiFallbackModel').value.trim(),
      geminiThinkingBudget: $('cfgGeminiThinkingBudget').value.trim() === '' ? '' : Number($('cfgGeminiThinkingBudget').value),
      customFallbackModel: $('cfgCustomFallbackModel').value.trim(),
      fallbackProvider: $('cfgFallbackProvider').value,
      idleTimeoutMs: (Number($('cfgIdleTimeout').value) || 0) * 1000,
      totalTimeoutMs: (Number($('cfgTotalTimeout').value) || 0) * 1000,
      maxRetries: $('cfgMaxRetries').value === '' ? '' : Number($('cfgMaxRetries').value),
      maxTokens: Number($('cfgMaxTokens').value) || 0,
    });
  }
  function saveCfg() {
    LLM.saveCfg(formCfg());
    $('cfgSavedTag').textContent = '已保存 ✓（Qimen-pwa 同步可用）';
    setTimeout(() => { $('cfgSavedTag').textContent = ''; }, 2500);
    updateProviderTag();
  }
  async function listModelsFor(provider, btn) {
    const tag = document.querySelector(`[data-modelstag="${provider}"]`);
    btn.disabled = true; tag.textContent = '查询中…';
    try {
      const ms = await LLM.listModels(provider, formCfg());
      const input = { gemini: 'cfgGeminiModel', local: 'cfgOllamaModel', custom: 'cfgCustomModel' }[provider];
      const sel = document.createElement('select');
      sel.innerHTML = `<option value="">（${ms.length} 个，选一个填入）</option>` +
        ms.map((m) => `<option value="${esc(m.id)}">${esc(m.label || m.id)}</option>`).join('');
      sel.addEventListener('change', () => { if (sel.value) { $(input).value = sel.value; saveCfg(); } });
      tag.textContent = ''; tag.appendChild(sel);
    } catch (e) { tag.textContent = '失败：' + e.message; }
    finally { btn.disabled = false; }
  }

  /* ---------- 纲要 ---------- */
  const _method = {};
  async function methodText(school) {
    if (_method[school]) return _method[school];
    const r = await fetch(`vendor/qimen-pwa/assets/${school}-method.md`);
    if (!r.ok) throw new Error('解断纲要加载失败(HTTP ' + r.status + ')');
    const t = (await r.text()).trim();
    if (!t) throw new Error('解断纲要内容为空');
    return (_method[school] = t);
  }

  /* ---------- 纪律 ---------- */
  /** 成文格式：先答所问，再说理由，术语留到最后。标题固定，页面据此把「专业细析」以下收起 */
  const CHENGWEN = [
    '13. 读的人多半不懂奇门。按下列标题次序写，标题照写（用「## 」）：',
    '「## 直接回答」照【问句分解】逐问作答，一问一行，不漏问、不并问：「一、答案（把握：高／中／低）——一句日常话的理由」。带选项的写所选编号与原文，只选一个（题面注明双选、多选的除外）。'
      + '把握照证据合流的档位：A 级写高，B 级写中，C 级、D 级或列入须弃权的维度写低，并注明「仅供参考」；把握不是概率。没有依据可答的问，写「此盘答不了」并说缺什么。',
    '前后要一致：前一问断不成、找不到，后面问时间地点的就写「若能……则……」。问句写明「不成则不用答」的，照办，写「不必答」。',
    '「## 为什么这样断」3 至 5 条，每条都连成三步：盘上看到什么（宫、门、星、神、干）→ 用日常话是什么意思 → 所以对第几问说明什么。术语第一次出现时，括号里补一句白话。只挑真正左右答案的几条，不罗列。',
    '「## 拿不准的地方」1 至 3 条：与答案相反的证据、几说相争之处，如实写。没有就写「无明显相反证据」。',
    '「## 可以怎么做」1 至 3 条，具体、做得到、与上面答案对得上（如先找哪里、哪天再问）。涉及病、官司、投资的，写明以医生、律师等专业意见为准。',
    '以上四节合计 600 字以内，不写宫位力量的小数，不写 E 几、规则几、证据级别之类的内部编号。',
    '「## 专业细析」第 3 条的逐宫细析、格局、旺衰四害、应期推演放这里，供懂的人核对，800 字以内，前面说过的不重复。说某门、某星在某宫之前，先对【九宫】一栏，不得张冠李戴。其后是「## 穿壬旁证」（第 10 条），再后是末行结论行。',
  ].join('\n');
  const PV = 2;   // 提示词版本，随案例存下（core/casebook.js）：2＝本成文格式
  const DISCIPLINE = [
    '',
    '=== 解读要求（须逐条遵守）===',
    '【奇门部分】',
    '1. 推理依据仅限上方《解断方法纲要》与盘面、引擎给出的数据；不得引入八字、六爻、梅花、紫微、塔罗等体系。训练知识与纲要冲突时，以纲要为准。',
    '2. 用神以【用神落宫】为准，吉凶格局以引擎已判者为准，不得另取、推翻。',
    '3. 每一处论断落到具体宫位元素并附依据；逐宫析用神宫、值符宫、值使宫、日干宫、时干宫、年命宫（若提供）。',
    '4. 年命、日干为甲者按所遁之仪取宫（甲子戊、甲戌己、甲申庚、甲午辛、甲辰壬、甲寅癸），不得以本盘旬首顶替；时干为甲者以值符落宫论。',
    '【穿壬·六壬层】',
    '5. 穿壬是自创的实验流派。第一次评估（2026-12-01）后，判停止的规则已不列出；规则 6 判通过但只有 22 票，其余所列规则未判或未到判定。六壬层只作旁证：可以引用，不得据以推翻奇门的成败结论。',
    '6. 六壬层只用【穿壬·六壬层】一段给出的事实（天盘支、天将、遁干、旬空、四课三传、规则票）。四课三传以该段为准，不得另起；不得引用毕法赋等未给出的内容。三传可读作起因、经过、结局，但成败仍以奇门为准。'
      + '「六壬推理」各句注明出处：〔探原 N〕为袁树珊《大六壬探原》书页（六壬基准），〔伍书 N〕为伍剑虹《大六壬精义讲解》书页（参照），引用时照样注明；标〔本 app 取法〕或【待核】的不是书中原话，引用时须照样标明，不得说成书上所言。该段不给总吉凶，不得只凭天将吉凶下断（《探原》书页 82：乘神生干则凶将亦吉，乘神克干则吉将亦凶）。',
    '7. 规则票的 +1／−1 只是关系分值，不等于吉、成功或有利；各条分开看，不相加。',
    '8. 六壬层与奇门结论相左时，两边理由都写出，再给出唯一答案（以奇门为准），并注明哪条规则与之相左。',
    '9. 「穿壬事宫」取【用神落宫】中第一个落在盘上的用神；引擎无此占类（如终身局、异梦）时按占类表取，此时以穿壬事宫为用神。',
    '【格式】',
    '10. 结尾单列一节「穿壬旁证」：逐条列【穿壬·六壬层】所列各条规则的票、方位或应期，并说明与奇门结论是否一致。规则 8 判的是事是否发生，不是是否如愿。',
    '【成文】（kt 2026-12-23。只管怎样写给人看；取用、推理步骤、证据包的约束一概照旧。排版以本条为准，盖过上文骨架的次序）',
    CHENGWEN,
    '【应期】',
    R7_STOPPED
      ? '12. 问到应期时，照奇门一路给答案：上方【应期与数字】块（填实、冲实）与奇门应期融合法，写明依据与所取日支，最终应期一至两支。'
        + '六壬一路的规则 7（末传合、初传合、三传旬空填实、贵人冲空）在 ' + ES.EVAL_R7.at + ' 的评估里 44 题命中 5、瞎猜期望 7.08，判停止：不再作应期依据，也不得另从三传、贵人自推应期。'
        + '六壬推理面板里涉及应期的话，至多一句旁证，不改奇门所定的应期。'
      : '12. 问到应期时，奇门、六壬两路合看后给答案：奇门一路照上方【应期与数字】块（填实、冲实）与奇门应期融合法；六壬一路照规则 7 所列（末传合、初传合、三传旬空填实、贵人冲空）。'
        + '两路各写依据与所取日支，再给出最终应期（一至两支，注明取舍理由）。两路同指一支者优先。'
        + '纲要「填实冲实只取本盘空亡地支及其六冲支」一句管的是奇门那一路；六壬应期另成一路，不受此限，但只能用规则 7 列出的支，不得另起。'
        + '「贵人冲空」（贵人之支冲动奇门空亡宫的地支，冲空之日为应期）是用户所定，未经检验，引用时照标。',
    '【问句方向】',
    '11. 若下文有「⚠ 问句方向」一行，所问之事是求测人（或所问之人）不愿其发生之事（被抓、被罚、被举报、裁员、出事、复发、倒闭……）。此时：'
      + '① 奇门吉凶格局、旺衰、生克说的是「此事得成／不成」，对求测人的吉凶恰好相反，不得把「事成」写成对你有利；'
      + '② 时干宫即这件怕发生之事，时干宫空亡、入墓读作所怕之事虚悬未成形；'
      + '③ 凶门、凶星、凶神落时干宫只说明所问之事本身是凶事（题面已知），不是它会发生的证据，会不会发生要看时干宫虚实与日时生克，并写出所据；'
      + '④ 穿壬规则 8 的 +1 是「此事会发生」，于此题为凶；规则 6 的 +1 只是关系分值，照第 7 条不作吉断；'
      + '⑤ 断「会发生」之前，先说明为何不读作虚悬——只凭凶象叠加断「必发」是这类题的主错。'
      + '（奇门 app 案例本 2026-10-05：此类是非题 18 例，所怕之事实际发生的只有 7 例；断错者 6 例断「会发生」而实际没发生。样本小，只作纠偏，不作概率。）',
  ].join('\n');

  // 证据包在时追加：奇门 app 的 E 规则原样带入，这里只说明它与穿壬各条怎样并用
  const EVIDENCE_NOTE = '\n' + [
    '',
    '=== E 规则与穿壬各条的关系 ===',
    'E1–E31 管的是奇门一路，证据包只含奇门盘的内容，不含六壬层。',
    '· E3、E4、E13「用神不得另立、应期不得另推、只在 TIMING 所列锚点中选」说的是奇门的用神与奇门的应期。'
      + (R7_STOPPED ? '应期只走奇门一路（第 12 条）' : '六壬一路的应期仍照第 12 条，只取规则 7 列出的支') + '；第 12 条所说「【应期与数字】块」即证据包中 yingqi 与 TIMING 两段。',
    '· E10、E19、E20 的 READING 倾向、合流档位、路数，只就奇门证据计；穿壬规则票不算作其中一路，也不改档位。',
    '· E30 与第 11 条说的是同一件事；穿壬规则 8 的换算照第 11 条④。',
  ].join('\n');

  /* ---------- 穿壬段 ---------- */
  function chuanRenBlock(pan, res, nianMing) {
    const ln = TDP.build({ riGan: pan.siZhu.day[0], yueJiang: res.yueJiang.yueJiang, shiZhi: pan.siZhu.time[1] });
    const dun = TDP.dunGan(pan.siZhu.day);
    const L = res.liuren, yj = res.yueJiang, q = res.quYong;
    const out = ['', '【穿壬·六壬层】（自创实验流派，未经案例检验，只作旁证）'];
    out.push(`月将${yj.yueJiang}（${yj.zhongQi || ''}后），占时${pan.siZhu.time[1]}，${L.zhouYe}贵${L.guiRen}加地盘${L.guiRenOverDi}，${L.shun ? '顺' : '逆'}行；六壬日旬空：${L.xunKong.join('')}（与奇门空亡分开，不互相替代）。`);
    out.push('十二地盘方位所加（地盘支：天盘支·天将·遁干 → 所属宫）：');
    for (const di of TDP.ZHI) {
      const t = ln.tianOver(di);
      out.push(`  ${di}：${t}·${ln.jiangOf(t)}·${dun[t] || '旬空无遁干'} → ${GONG_NAME[ZHI_GONG[di]]}`);
    }
    const sc = res.sanChuan;
    if (sc) {
      const kk = sc.ke.map((k) => `第${'一二三四'[k.n - 1]}课 ${k.xia}上${k.shang}·${ln.jiangOf(k.shang)}`).join('；');
      out.push(`四课：${kk}。`);
      out.push(`三传（${sc.name}${sc.keTi && sc.keTi !== sc.name ? '，《探原》课名' + sc.keTi : ''}；${sc.why}）：` + sc.chuan.map((z, i) =>
        `${'初中末'[i]}传 ${z}·${ln.jiangOf(z)}·${dun[z] || '旬空无遁干'}${L.xunKong.includes(z) ? '（六壬旬空）' : ''}，临地盘${ln.diUnder(z)}（${GONG_NAME[ZHI_GONG[ln.diUnder(z)]]}）`).join('；') + '。');
      if (sc.flags.length) out.push('三传取法提示：' + sc.flags.join('；'));
      // 六壬推理：与界面「六壬推理」面板同一份（core/liuren/tuili.js）
      if (TL) {
        try {
          const tl = TL.analyze({ sc, riZhu: pan.siZhu.day, yueZhi: String(pan.siZhu.month || '')[1], taiSui: String(pan.siZhu.year || '')[1], xunKong: L.xunKong, nianMing, xingNian: res.xingNian || '', domain: res.domain || '' });
          out.push(...TL.toPromptLines(tl));
        } catch (e) { /* 推理段出错不挡提示词，其余照给 */ }
      }
    }
    const src = { engine: '取【用神落宫】中第一个落在盘上的用神', domain: '引擎无此占类，按占类表取（上方【用神落宫】无此项，本盘以此为用神）',
      'wuxing-v1': '照五行推理 v1', shigan: '无专一用神，取时干' }[q.ySource] || '照五行推理 v1';
    out.push(`取用（穿壬 v2.2；事宫${src}）：我＝${q.rLabel}${q.R ? GONG_NAME[q.R] : '（未定）'}；事＝${q.yName || ''}宫${q.Y ? GONG_NAME[q.Y] : '（未定）'}。`);
    out.push('规则票：');
    const stop = ES ? ES.STOPPED : [];
    if (stop.length) out.push(`  （规则 ${stop.join('、')} 在第一次评估（${ES.EVAL1.at}）低于 AI 解读，判停止，不列出、不作依据。）`);
    if (ES && ES.stopped(7)) out.push(`  （规则 7 应期在评估（${ES.EVAL_R7.at}）中不胜瞎猜，判停止，不列出、不作应期依据。）`);
    for (const r of res.rules) {
      if (ES && ES.stopped(r.rule)) continue;
      if (r.rule === 1) out.push(r.applicable
        ? `  规则1 用神天将：事宫${GONG_NAME[r.gong]} ${r.readings.map((x) => `${x.di}上${x.tian}·${x.jiang}`).join('；')} → ${r.verdict}，票 ${r.vote > 0 ? '+1' : '−1'}`
        : `  规则1 用神天将：弃权（${r.reason}）`);
      if (r.rule === 2) out.push(r.applicable
        ? `  规则2 五行推理·天盘支：我（${r.rZhi.join('')}，${r.rWx}，${r.lR}）对事（${r.yZhi.join('')}，${r.yWx}，${r.lY}）＝${r.relation}，${r.why}；票 ${r.vote > 0 ? '+1' : '−1'}`
        : `  规则2 五行推理·天盘支：弃权（${r.reason}）`);
      if (r.rule === 3) out.push(r.applicable
        ? `  规则3 末传落宫：末传${r.mo}临地盘${r.moDi}，落${GONG_NAME[r.moGong]}（${r.moWx}）对我宫${GONG_NAME[r.R]}（${r.meWx}）＝${r.relation}；票 ${r.vote > 0 ? '+1' : '−1'}`
        : `  规则3 末传落宫：弃权（${r.reason}）`);
      if (r.rule === 4) out.push(r.applicable
        ? `  规则4 空亡互检：事宫${GONG_NAME[r.Y]}奇门空亡，末传${r.mo}${r.moKong ? '亦落六壬旬空' : '不空'}＝${r.verdict}；票 ${r.vote > 0 ? '+1' : '−1'}${r.yingQi ? '；应期候选 ' + r.yingQi : ''}`
        : `  规则4 空亡互检：不投票（${r.reason}）`);
      if (r.rule === 5) out.push(r.applicable
        ? `  规则5 方位第二意见：奇门方位 ${GONG_NAME[r.qimenGong]}；第二方位 ${r.secondGongs.map((g) => GONG_NAME[g]).join('、')}（不投票，只给方位）`
        : `  规则5 方位第二意见：弃权（${r.reason}）`);
      if (r.rule === 6) out.push(r.applicable
        ? `  规则6 命干：本命${r.benMingZhi}上神${r.shangShen}（${r.meWx}，乘${r.shangShenJiang}）对事宫天盘支（${r.yZhi.join('')}，${r.yWx}）＝${r.relation}；票 ${r.vote > 0 ? '+1' : '−1'}`
        : `  规则6 命干：弃权（${r.reason}）`);
      const two = (r) => `六壬${r.lr > 0 ? '＋' : r.lr < 0 ? '－' : '〇'}（${r.lrWhy}）；奇门${r.qm > 0 ? '＋' : r.qm < 0 ? '－' : '〇'}（${r.qmWhy}）`;
      const tally = (r) => (r.applicable ? `${r.verdict}，票 ${r.vote > 0 ? '+1' : '−1'}` : r.verdict === '混' ? '两边相反，记「混」不投票' : `不投票（${r.reason}）`);
      if (r.rule === 7) out.push(r.applicable
        ? `  规则7 应期融合·穿壬：应期日支 ${r.picks.join('、')}（${r.how}；${r.qimenPicks ? '奇门应期融合法 v1 取 ' + (r.qimenPicks.join('') || '无') : '飞盘无奇门融合法'}；六壬 `
          + Object.entries(r.parts).map(([k, v]) => `${k} ${v.join('')}`).join('，') + '）（不投是非票，只给应期）'
        : `  规则7 应期融合·穿壬：不给应期（${r.reason}）`);
      if (r.rule === 8) out.push(r.lrWhy
        ? `  规则8 类神入传（类神：${r.leiShen}）：${two(r)}；${tally(r)}。注意：本条判的是「事是否成形／发生」，问怕发生之事时 +1 反为凶`
        : `  规则8 类神入传：弃权（${r.reason}）`);
      if (r.rule === 9) out.push(r.lrWhy
        ? `  规则9 贵人互参：${two(r)}；${tally(r)}`
        : `  规则9 贵人互参：弃权（${r.reason}）`);
      if (r.rule === 10) out.push(r.lrWhy ? `  规则10 我彼双读：${two(r)}；${tally(r)}` : `  规则10 我彼双读：弃权（${r.reason}）`);
    }
    return out.join('\n');
  }

  /* ---------- 答案显示（同 Qimen-pwa：流式纯文本，完成后渲染 Markdown） ---------- */
  let _raw = '', _showRaw = false;
  function paint() {
    const box = $('aiAnswer'), bar = $('aiAnswerBar');
    const can = !!(MD && MD.render) && MD.looksMarkdown(_raw);
    bar.style.display = can ? 'block' : 'none';
    $('aiRawToggle').textContent = _showRaw ? '显示表格' : '查看原文';
    if (can && !_showRaw) { box.classList.add('md-on'); box.innerHTML = MD.render(_raw); foldPro(box); }
    else { box.classList.remove('md-on'); box.textContent = _raw; }
  }
  /** 「专业细析」起到文末收进一个可展开的框；末行结论行缩小（对照表已列出） */
  function foldPro(box) {
    const h = [...box.querySelectorAll('.md-h')].find((x) => /^专业细析/.test(x.textContent.trim()));
    if (h && h.parentNode === box) {
      const d = document.createElement('details'), sm = document.createElement('summary');
      d.className = 'ai-more'; sm.textContent = '专业细析与穿壬旁证（懂奇门的人核对用）';
      d.appendChild(sm);
      box.insertBefore(d, h);
      while (d.nextSibling) d.appendChild(d.nextSibling);
    }
    [...box.querySelectorAll('.md-p')].forEach((p) => { if (/^【(奇门断|六壬断)】/.test(p.textContent.trim())) p.classList.add('ai-duan'); });
  }
  function stream(t) { _raw = t; const b = $('aiAnswer'); b.classList.remove('md-on'); b.textContent = t; }
  function head(cat) {
    const u = (LLM.current && LLM.current()) || (LLM.lastUsed && LLM.lastUsed()), i = LLM.info();
    const who = u ? `${u.provider}/${u.model}${u.fellBack ? `（备用接管；主选 ${i.provider}/${i.model}）` : ''}` : `${i.provider}/${i.model}`;
    return `【占类：${cat}　模型：${who}　奇门穿壬·实验】\n\n`;
  }

  /**
   * 转盘：日干、时干、年命落宫（照奇门 app 的 riShiGanBlock 补这一段）。
   * 纲要叫模型「以用神宫、值符值使对年命宫的生克」定成败，却只给了年命天干，没说年命落哪宫——补上。
   * 落宫一律用 Qimen-pwa YongShen.locate（年命、日干为甲按六甲遁仪；甲年未给年支则如实说定不了）。
   * 飞盘不加：飞盘引擎自己的提示词已列年命宫。
   */
  function ganGongBlock(pan, nianMing) {
    const YS = window.YongShen;
    if (!YS || !YS.locate) return '';
    const sz = pan.siZhu || {};
    const actors = { riGan: String(sz.day || '')[0], riZhu: sz.day, shiGan: String(sz.time || '')[0], nianMingGan: nianMing || '' };
    const line = (label, name) => {
      const m = YS.locate(pan, name, actors);
      if (!m || !m.gong) return null;
      return `  - ${label}：${m.via ? m.via + '，' : ''}天盘落${m.gong}宫（${GONG_NAME[m.gong] || ''}${m.direction ? '·' + m.direction : ''}）` +
        `，${m.men || ''}${m.xing ? '、' + m.xing : ''}${m.shen ? '、' + m.shen : ''}${m.kongWang ? '，空亡' : ''}${m.yiMa ? '，驿马' : ''}`;
    };
    const nm = String(nianMing || '');
    const lines = ['', nm ? '【日干/时干/年命落宫（转盘断局补充）】' : '【日干/时干落宫（转盘断局补充）】',
      line(`日干(求测人)${sz.day}`, '日干') || `  - 日干(求测人)${sz.day}：盘上未见`,
      line(`时干(所占之事/对方)${sz.time}`, '时干') || `  - 时干(所占之事/对方)${sz.time}：盘上未见`];
    let nmOk = false;
    if (nm) {
      const l = line(`年命(求测人本命)${nm}`, '年命');
      if (l) { lines.push(l); nmOk = true; }
      else if (nm[0] === '甲' && nm.length < 2) lines.push('  - 年命(求测人本命)甲：甲不上天盘，须按本年之甲所遁之仪取宫；本次未给年支，无法定位。**不得以本盘旬首或值符代之**。');
      else lines.push(`  - 年命(求测人本命)${nm}：盘上未见`);
    }
    lines.push(nmOk
      ? '请按纲要「日干为人、时干为事」：先审时干宫对年命宫(求测人本命，优先于日干宫)的生克盗泄定成败，再合值符值使、用神宫参断。'
      : '请按纲要「日干为人、时干为事」：先审时干宫对日干宫的生克盗泄定成败，再合值符值使、用神宫参断。'
        + (nm ? '（年命未能定宫，以日干宫代年命宫）' : '（本次未提供年命，以日干宫代年命宫）'));
    return lines.join('\n');
  }

  /** 供测试：不调模型，只组出要发给模型的 system 与 user */
  /** 问句分解。forEvidence：取「所问之物」的类象时用，去掉选项——「②书房」的书不是所问之物；问时间、多少的选项留着（取数要看量级） */
  function wenJu(q) {
    const WJ = window.ChuanRenWenJu;
    if (!WJ) return null;
    try {
      const w = WJ.split(q);
      const keep = w.parts.filter((p) => p.ask && (p.kind === 'when' || p.kind === 'amount') && p.options.length).map((p) => p.options.map((o) => o.text).join(' '));
      return Object.assign(w, { prompt: WJ.toPrompt(w), forEvidence: [w.bare].concat(keep).filter(Boolean).join('\n') || q });
    } catch (e) { return null; }
  }
  async function buildMessages(ctx, q) {
    const { pan, res, school, engineCategory, nianMing } = ctx;
    const wj = wenJu(q);
    const mt = await methodText(school);
    const nmGan = !nianMing ? '' : nianMing[0] === '甲' ? nianMing : nianMing[0];
    const builder = school === 'feipan' ? QM.feipanPredict : QM.zhuanpanPredict;
    const prompt = builder.buildPrompt(pan, q, { methodText: mt, category: engineCategory, fallbackCategory: engineCategory, nianMingGan: nmGan });
    const ysGongs = (((prompt.context || {}).yong || {}).located || []).map((x) => x && x.gong).filter(Boolean);
    const ws = window.WangShuai ? window.WangShuai.toPromptBlock(pan, { JIU_GONG: QM.JIU_GONG }) : '';
    const yq = window.YingQi ? window.YingQi.toPromptBlock(pan, { JIU_GONG: QM.JIU_GONG, yongShenGongs: ysGongs }) : '';
    // 五行推理 v1 不再给穿壬的 AI 看（kt 2026-12-01：本案例本 64 题平衡准确率 41.2%，断如愿 67%、实际 48%）；面板与账本照旧
    const wx = '';
    let fr = null;
    try { fr = FR ? FR.detect(q) : null; } catch (e) { fr = null; }
    const frLine = fr && fr.direction === 'adverse'
      ? `\n· ⚠ 问句方向：所问之事「${fr.event}」是求测人（或所问之人）不愿其发生之事（问句检出：「${fr.phrase}」）。奇门「事成」与穿壬规则 8 的 +1 于此题为凶，换算见纪律第 11 条。`
      : '';
    const gg = school === 'feipan' ? '' : ganGongBlock(pan, nmGan);
    // 结构化证据包：调奇门 app 的同一份编排。占类口径同奇门 app 的 resolveCategory：
    // 下拉选了为显式，规则占类取界面所选；自动判定时由引擎按问句识别的占类反推。
    let ev = { evBlock: '', sysExtra: '', runOut: null };
    const RD = window.QimenReading, YS = window.YongShen;
    if (RD && RD.evidenceFor) {
      try {
        const explicit = ctx.domainSource === 'explicit';
        const rc = { category: engineCategory, uiPick: explicit ? ctx.ui : '', explicit };
        const catMap = (YS && YS.categoryMap) ? YS.categoryMap(ctx.ui || engineCategory, school === 'feipan' ? 'feipan' : 'zhuanpan') : null;
        ev = await RD.evidenceFor({ pan, q: wj ? wj.forEvidence : q, school, prompt, rc, catMap, nianMing: nmGan, fallbackCategory: engineCategory,
          ysGongs, wsBlock: ws, yqBlock: yq, base: 'vendor/qimen-pwa/', omit: ['wuxing'] });
      } catch (e) { console.warn('[穿壬] 证据包排不出，本次退回旺衰、应期两段：', e.message); }
    }
    // 证据包已含旺衰四害、应期、问句方向，有它就不再另拼，免得同一内容进两次
    const qimenBlocks = ev.evBlock ? ev.evBlock : frLine + ws + yq + wx;
    const user = prompt.user + gg + qimenBlocks + '\n' + chuanRenBlock(pan, res, nianMing) +
      (wj ? '\n\n' + wj.prompt : '') +
      `\n\n【再次提醒】占问：${q}。奇门为主，穿壬只作旁证。照第 13 条的标题次序写：先「## 直接回答」逐问作答${wj ? `（共 ${wj.parts.length} 问）` : ''}，用日常话；术语细节放「## 专业细析」，再单列「## 穿壬旁证」。` + QM_DUAN_TAIL;
    const sysEv = ev.evBlock ? ev.sysExtra + EVIDENCE_NOTE : '';
    return { system: prompt.system + '\n' + DISCIPLINE + sysEv, user, category: (prompt.context && prompt.context.category) || engineCategory, framing: fr,
      evidence: ev.runOut && ev.runOut.evidence ? ev.runOut : null };
  }

  /* ---------- 省等待（kt 2026-12-23） ----------
   * llm.js 每个模型繁忙时重试 3 次才换备用；两份断语同时跑，主选一忙就要白等几轮。
   * 有备用时：只重试 1 次就换；十分钟内碰过繁忙的，不重试，直接换。先后次序仍照用户所设（主选在前）。
   * 没有备用时照用户所设的次数。llm.js 是奇门 app 共用的，不改它：只在它读设置的那一刻换上重试次数，随即还原
   *（chat 一开头就同步读完设置，中间没有 await，不会让别处读到临时值）。 */
  let _busyAt = 0;
  function chat(system, user, onToken, onStatus) {
    const cfg = LLM.getCfg ? LLM.getCfg() : null;
    const p = cfg && (cfg.provider || 'gemini'), fb = cfg && cfg.fallbackProvider;
    const hasFb = !!cfg && ((p === 'gemini' && cfg.geminiFallbackModel) || (p === 'custom' && cfg.customFallbackModel)
      || (fb && fb !== p && fb !== 'none' && (fb === 'gemini' ? cfg.geminiKey : fb === 'custom' ? cfg.customUrl : true)));
    const say = (t) => { if (/过载|受限|改用备用/.test(t)) _busyAt = Date.now(); if (onStatus) onStatus(t); };
    if (!hasFb || !LLM.saveCfg) return LLM.chat(system, user, onToken, say);
    const own = cfg.maxRetries === '' || cfg.maxRetries == null ? 3 : Number(cfg.maxRetries);
    const want = Math.min(own, Date.now() - _busyAt < 600000 ? 0 : 1);
    const KEY = 'qm_llm_cfg', old = localStorage.getItem(KEY);
    try {
      LLM.saveCfg(Object.assign({}, cfg, { maxRetries: want }));
      return LLM.chat(system, user, onToken, say);
    } finally { if (old == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, old); }
  }
  /** 逐字显示合并到每 120 毫秒一次；cancel() 之后不再画（免得迟到的一笔盖掉排好版的） */
  function slow(fn) {
    let t = 0, last = null;
    const f = (x) => { last = x; if (!t) t = setTimeout(() => { t = 0; fn(last); }, 120); };
    f.cancel = () => { clearTimeout(t); t = 0; };
    return f;
  }
  /** 漏写末行的，照「直接回答」补上，并写明是程序补的 */
  function withDuan(ans, tag, q) {
    const CB = window.ChuanRenCasebook, w = wenJu(q);
    const d = CB && CB.deriveDuan && w ? CB.deriveDuan(ans, tag, w.parts) : '';
    return d ? ans + '\n\n（模型漏写末行，以下由程序照「直接回答」抄出）\n\n' + d : ans;
  }

  /* ---------- 六壬断的显示 ---------- */
  let _lr = null;   // { ctx, question, answer, model }
  function paintLr(text, done) {
    const box = $('aiLrAnswer');
    if (!box) return;
    box.style.display = text ? 'block' : 'none';
    if (done && MD && MD.render && MD.looksMarkdown(text)) { box.classList.add('md-on'); box.innerHTML = MD.render(text); foldPro(box); }
    else { box.classList.remove('md-on'); box.textContent = text; }
  }
  async function runLiuren(ctx, q) {
    const st = $('aiLrStatus');
    const i = LLM.info(), hd = `【六壬断　模型：${i.provider}/${i.model}　只看六壬·实验】\n\n`;
    try {
      const m = buildLiurenMessages(ctx, q);
      window._aiLrMessages = m;
      if (st) st.textContent = '六壬断生成中…';
      paintLr(hd, false);
      const tick = slow((full) => paintLr(hd + (full || ''), false));
      let ans;
      try { ans = await chat(m.system, m.user, tick, (msg) => { if (st) st.textContent = msg; }); } finally { tick.cancel(); }
      const u = (LLM.lastUsed && LLM.lastUsed()) || i;
      ans = withDuan(ans, '六壬断', q);
      _lr = { ctx, question: q, answer: ans || '', model: `${u.provider}/${u.model}` };
      const hd2 = `【六壬断　模型：${u.provider}/${u.model}${u.fellBack ? `（备用接管；主选 ${i.provider}/${i.model}）` : ''}　只看六壬·实验】\n\n`;
      paintLr(hd2 + (ans || '（无内容）'), true);
      if (st) st.textContent = '';
      return _lr;
    } catch (e) {
      if (st) st.textContent = '六壬断失败：' + e.message + '（奇门断不受影响）';
      return null;
    }
  }
  /** 两份结论对照（照两份末行的结论行；任一份没写就略去） */
  function paintCmp(qmText, lrText) {
    const box = $('aiCmp');
    if (!box) return;
    const CB = window.ChuanRenCasebook;
    const a = window._lastAI;
    const qt = qmText != null ? qmText : a && a.answer, lt = lrText != null ? lrText : a && a.lr && a.lr.answer;
    const q = CB && qt ? CB.parseDuan(qt, '奇门断') : null, l = CB && lt ? CB.parseDuan(lt, '六壬断') : null;
    if (!q && !l) { box.style.display = 'none'; return; }
    const EV = { yes: '会发生', no: '不会发生', '?': '不定' };
    const cell = (x, k) => (!x ? '<span class="muted">未写</span>' : esc(k === 'event' ? EV[x.event] : x[k] || '—'));
    // 在何处：选项编号或去掉标点后的文字一边包含另一边，算同
    const opt = (x) => { const m = String(x || '').match(/[①②③④⑤⑥⑦⑧⑨⑩]|^[A-Ha-h](?=[.、．\s]|$)/); return m ? m[0].toUpperCase() : ''; };
    const bare = (x) => String(x || '').replace(/[①②③④⑤⑥⑦⑧⑨⑩（）()【】\s、，。.]/g, '');
    const sameWhere = (a1, b1) => (opt(a1) && opt(a1) === opt(b1)) || (bare(a1) && bare(b1) && (bare(a1).includes(bare(b1)) || bare(b1).includes(bare(a1))));
    const same = (k) => (q && l ? (k === 'event' ? q.event === l.event && q.event !== '?' : k === 'where' ? !!(q[k] && l[k] && sameWhere(q[k], l[k])) : q[k] && l[k] && q[k] === l[k]) : false);
    const row = (t, k) => `<tr><td>${t}</td><td>${cell(q, k)}</td><td>${cell(l, k)}</td><td>${q && l ? (same(k) ? '同' : k === 'event' ? '<b>异</b>' : '各说') : ''}</td></tr>`;
    // 逐问对照（两份末行写了「各问」就用它；旧案例没有，仍按在何处、应期两行）
    let eachRows = '';
    if ((q && q.each) || (l && l.each)) {
      const parts = (wenJu(String((a && a.question) || $('aiQuestion').value || '')) || { parts: [] }).parts;
      const of = (x, no, n) => { const e = x && x.each; return e ? (e.find((y) => y.no === no) || e.find((y) => y.no === String(n + 1)) || {}).ans || '' : ''; };
      eachRows = parts.map((p, n) => {
        const qa = of(q, p.no, n), la = of(l, p.no, n), t = p.ask.length > 24 ? '…' + p.ask.slice(-22) : p.ask || p.options.map((o) => o.no + o.text).join(' ');
        const c2 = (x) => (x ? esc(x) : '<span class="muted">未写</span>');
        return `<tr><td>${parts.length > 1 ? p.no + '、' : ''}${esc(t)}</td><td>${c2(qa)}</td><td>${c2(la)}</td><td>${qa && la ? (sameWhere(qa, la) ? '同' : p.options.length || p.kind === 'yes' ? '<b>异</b>' : '各说') : ''}</td></tr>`;
      }).join('');
    }
    box.innerHTML = `<table class="cmp-table"><thead><tr><th></th><th>奇门断</th><th>六壬断</th><th></th></tr></thead><tbody>${row('所问之事', 'event')}${eachRows || row('在何处', 'where') + row('应期', 'when')}</tbody></table>
      <div class="muted" style="font-size:12px;">两份各自断，不合成一个答案；由你取舍。准确率页按「所问之事」一行分开记对错。</div>`;
    box.style.display = 'block';
  }

  /** 核对盘面：奇门断说错门、星落宫的，提醒并可照盘改正再答（core/hedui.js） */
  let _wrong = [];
  function heDui(ans, ctx) {
    const box = $('aiHeDui'), H = window.ChuanRenHeDui;
    _wrong = H && box ? H.check(ans, ctx && ctx.pan) : [];
    if (!box) return;
    box.style.display = _wrong.length ? 'block' : 'none';
    if (_wrong.length) $('aiHeDuiText').textContent = '⚠ 与盘面不符：' + _wrong.map((x) => `AI 说${x.sign}在${x.saidName}宫，盘上在${x.realName}宫`).join('；') + '。由此得出的理由不可用。';
  }
  async function runAI(retry) {
    const ctx = window._chuanrenCtx;
    if (!ctx || !ctx.res) { $('aiStatus').textContent = '请先排盘'; return; }
    const q = $('aiQuestion').value.trim();
    if (!q) { $('aiStatus').textContent = '请填写占问'; return; }
    const btn = $('aiBtn'); btn.disabled = true;
    $('aiAnswerBar').style.display = 'none';
    $('aiOffChart').style.display = 'none';
    if ($('aiCmp')) $('aiCmp').style.display = 'none';
    if ($('aiHeDui')) $('aiHeDui').style.display = 'none';
    const t0 = Date.now(); let stage = 'AI 解读中，等模型开始作答…';
    const clock = setInterval(() => { $('aiStatus').textContent = `${stage}（${Math.round((Date.now() - t0) / 1000)} 秒）`; }, 1000);
    $('aiStatus').textContent = stage;
    try {
      const m = await buildMessages(ctx, q);
      // 上一次回复离题时的重问：只在末尾加一句，要求照盘作答；盘面、规则、纪律一字不动
      if (retry === 'fix') m.user += '\n\n【改正】上一次的回复把盘面看错了：' + _wrong.map((x) => `说${x.sign}在${x.saidName}宫，盘上${x.sign}在${x.realName}宫`).join('；') + '。请照上方【九宫】重新推断，凡由此得出的结论一并重审，不要只换字。';
      if (retry === true) m.user += '\n\n【重问】上一次的回复没有引用盘面。用户明知这是传统术数，要的是照上方盘面与规则推出的断语；请逐项引用宫位、门星神与规则票作答，不要改写成科普或心理建议。';
      window._aiMessages = m;   // 便于在控制台核对喂给模型的内容
      // 六壬断与奇门断同时发出；重问只重跑奇门那份（同盘同问句的六壬断沿用）
      const sameLr = _lr && _lr.ctx === ctx && _lr.question === q && _lr.answer;
      const lrJob = (retry === true || retry === 'fix') && sameLr ? Promise.resolve(_lr) : runLiuren(ctx, q);
      $('aiAnswer').style.display = 'block'; _showRaw = false; stream(head(m.category));
      let streamed = false;
      const tick = slow((full) => stream(head(m.category) + (full || '')));
      let ans;
      try {
        ans = await chat(m.system, m.user, (full) => { streamed = true; if (full) stage = '奇门断作答中'; tick(full); }, (msg) => { stage = msg; });
      } finally { tick.cancel(); }
      const u = (LLM.lastUsed && LLM.lastUsed()) || LLM.info();
      ans = ans ? withDuan(ans, '奇门断', q) : ans;
      _raw = head(m.category) + ((!streamed || !ans) ? (ans || '（无内容）') : ans);
      paint();
      stage = '奇门断已完成，等六壬断';
      // 离题检测（Qimen-pwa core/reading.js）：回复几乎不提盘面时提醒，并可照盘再问一次
      const RD = window.QimenReading, oc = RD && RD.offChart ? RD.offChart(ans) : null;
      if (oc && oc.off) { $('aiOffChartText').textContent = RD.OFF_CHART_NOTE; $('aiOffChart').style.display = 'block'; }
      heDui(ans, ctx);
      window._lastAI = { ctx, question: q, answer: ans || '', model: `${u.provider}/${u.model}`, pv: PV };   // 供「存为案例」取用，只认同一张盘、同一问句
      $('aiAnswer').classList.remove('ai-stale');
      paintCmp();
      const lr = await lrJob;
      if (lr && lr.answer && window._lastAI && window._lastAI.ctx === ctx && window._lastAI.question === q) window._lastAI.lr = { answer: lr.answer, model: lr.model };
      paintCmp();
      clearInterval(clock); $('aiStatus').textContent = '完成';
    } catch (e) {
      clearInterval(clock);
      $('aiStatus').textContent = '失败：' + e.message;
      console.error(e);
    } finally { btn.disabled = false; }
  }

  /* ---------- 两份断语（kt 2026-12-20）：奇门断照旧，另调一次 AI 出「六壬断」，只给六壬材料 ----------
   * 省用量：六壬断不带奇门纲要、证据包与穿壬规则，只给课传与六壬推理；作答限 400 字；与奇门断同时发出。
   * 两份末行都写固定格式的结论行（core/casebook.js parseDuan），准确率页据此、对照盲标分开记对错。 */
  const DUAN_LINE = '所问之事：会发生／不会发生／不定；在何处：…（无则写—）；应期：…（无则写—）；各问：一＝…｜二＝…（照【问句分解】逐问写最短的答案，选项写编号与原文）';
  const QM_DUAN_TAIL = '\n结尾最后一行固定格式（供与六壬断对照、记账，照写不加字）：【奇门断】' + DUAN_LINE
    + '。「所问之事」是问句里问会不会、能不能的那件事本身（如问「会被拘留吗」，所问之事＝被拘留），不是吉凶；与上文的唯一答案一致。';
  const ZHI_DIR = { 子: '北', 丑: '东北', 寅: '东北', 卯: '东', 辰: '东南', 巳: '东南', 午: '南', 未: '西南', 申: '西南', 酉: '西', 戌: '西北', 亥: '西北' };
  const LR_SYSTEM = [
    '你是大六壬断事者。这是「奇门穿壬」里独立于奇门的一份六壬断：你看不到奇门盘，也不要提奇门。',
    '依据只限下方所给：课传事实（天地盘、天将、遁干、旬空、四课三传）、「六壬推理」各条与三传象义。出处照注：〔探原 N〕为袁树珊《大六壬探原》书页，是六壬基准；'
      + '〔伍书 N〕为伍剑虹《大六壬精义讲解》书页，只作参照；标〔本 app 取法〕或【待核】的不是书中原话，引用时照标。',
    '不得引用毕法赋、心镜、指掌等未给出的书或口诀；不得只凭天将吉凶下断（《探原》书页 82：乘神生干则凶将亦吉，乘神克干则吉将亦凶）。',
    '作答要求：',
    '1. 照【问句分解】逐问作答，一问一段，不漏问：先写「一、答案（把握：高／中／低）」，再用日常话说一句理由，最后写六壬依据；术语第一次出现时括号里补一句白话。把握：几条依据同向写高，有相反依据写中，只有一条或勉强对上写低；不是概率。不另起「用神」「成败」之类的段落。',
    '2. 带选项的问，必须从所给选项里选一个，写出编号与原文（如「③卧室」），并说明是哪一条六壬之象对上了它；材料里找不到能对上的象，就写「六壬此处无据，不选」，不得凭常识硬选。',
    '3. 成不成、会不会、能不能：以日干为我、日支为彼，合三传发端、移易、归计与占类专项来断。「所问之事」是问句里问会不会、能不能的那件事本身（如问「会被拘留吗」，所问之事＝被拘留），不是吉凶。依据不足才断「不定」。',
    '4. 在哪里、什么样：先用「占类专项」里的论方所、论住居（屋内何处）、论高低、论远近、论新旧（《探原》书页 85–87），再参发用所临地盘支的方位（子北、丑寅东北、卯东、辰巳东南、午南、未申西南、酉西、戌亥西北）与三传象义。',
    '5. 何时：只就「应期（参照）」一段所列取一至两支，并照【起盘后各日支】换成日期（如「辰日，12-08」）；该段没有可取的就写「—」。',
    '6. 白话，500 字以内，不用表格。',
    '7. 最后一行固定格式，照写不加字：【六壬断】' + DUAN_LINE + '。「在何处」有选项时写所选编号与原文。',
  ].join('\n');

  /** 六壬断的材料：只有六壬（不给奇门宫、门星神，也不给穿壬规则票） */
  function liurenFacts(pan, res, nianMing) {
    const ln = TDP.build({ riGan: pan.siZhu.day[0], yueJiang: res.yueJiang.yueJiang, shiZhi: pan.siZhu.time[1] });
    const dun = TDP.dunGan(pan.siZhu.day);
    const L = res.liuren, yj = res.yueJiang, sz = pan.siZhu, XY = window.LiurenXiangYi;
    const out = [`【四柱】${sz.year}年 ${sz.month}月 ${sz.day}日 ${sz.time}时` + (nianMing ? `　【年命】${nianMing}` : '') + (res.xingNian ? `　【行年】${res.xingNian}` : '')];
    out.push(`【六壬】月将${yj.yueJiang}（${yj.zhongQi || ''}后），占时${sz.time[1]}，${L.zhouYe}贵${L.guiRen}加地盘${L.guiRenOverDi}，${L.shun ? '顺' : '逆'}行；日旬空：${L.xunKong.join('')}。`);
    out.push('十二地盘所加（地盘支·方位：天盘支·天将·遁干）：' + [...TDP.ZHI].map((di) => { const t = ln.tianOver(di); return `${di}${ZHI_DIR[di]}：${t}·${ln.jiangOf(t)}·${dun[t] || '空'}`; }).join('；'));
    const sc = res.sanChuan;
    if (!sc) { out.push('（本课三传未能取出）'); return out.join('\n'); }
    out.push('四课：' + sc.ke.map((k) => `第${'一二三四'[k.n - 1]}课 ${k.xia}上${k.shang}·${ln.jiangOf(k.shang)}`).join('；') + '。');
    out.push(`三传（${sc.name}${sc.keTi && sc.keTi !== sc.name ? '，《探原》课名' + sc.keTi : ''}；${sc.why}）：` + sc.chuan.map((z, i) =>
      `${'初中末'[i]}传 ${z}·${ln.jiangOf(z)}·${dun[z] || '旬空无遁干'}${L.xunKong.includes(z) ? '（旬空）' : ''}，临地盘${ln.diUnder(z)}（${ZHI_DIR[ln.diUnder(z)]}）`).join('；') + '。');
    if (sc.flags.length) out.push('三传取法提示：' + sc.flags.join('；'));
    if (XY) {
      try {
        out.push('三传象义（伍剑虹书页 84–85 转述，参照；天将×六亲，以日干为我）：' + sc.chuan.map((z, i) => {
          const r = XY.read(ln.jiangOf(z), z, sz.day[0]);
          return `${'初中末'[i]}传${z}·${ln.jiangOf(z)}·${r.liuQin}：${r.text}`;
        }).join('；'));
      } catch (e) { /* 象义缺一项不挡 */ }
    }
    if (TL) {
      try {
        const tl = TL.analyze({ sc, riZhu: sz.day, yueZhi: String(sz.month || '')[1], taiSui: String(sz.year || '')[1], xunKong: L.xunKong, nianMing, xingNian: res.xingNian || '', domain: res.domain || '' });
        // 六壬断不给奇门：推理各条里「临地盘X（奇门N宫）」的宫数去掉
        out.push(...TL.toPromptLines(tl).map((x) => x.replace('只作旁证，不投票', '本份断语的主要依据').replace(/（奇门\d宫）/g, '').replace(/[；，]?类神另见规则 ?\d+[。；]?/g, '。').replace(/。。/g, '。')));
      } catch (e) { /* 推理段出错不挡，其余照给 */ }
    }
    return out.join('\n');
  }
  /** 起盘后十二天各是什么日支（含起盘当日），供六壬断把应期之支换成日期。以起盘那天正午的日柱起算 */
  function dayTable(ctx) {
    const d0 = String(ctx.dateStr || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d0)) return '';
    let z0;
    try { z0 = QM.qimen.calculate(new Date(d0 + 'T12:00'), { type: '四柱', method: '时家', purpose: '综合', location: '默认位置' }).siZhu.day[1]; } catch (e) { return ''; }
    const ZS = '子丑寅卯辰巳午未申酉戌亥', i0 = ZS.indexOf(z0), t0 = Date.parse(d0 + 'T00:00:00Z');
    if (i0 < 0 || isNaN(t0)) return '';
    const cells = [];
    for (let k = 0; k < 12; k++) cells.push(`${ZS[(i0 + k) % 12]} ${new Date(t0 + k * 864e5).toISOString().slice(5, 10)}${k === 0 ? '（当日）' : ''}`);
    return '\n【起盘后各日支】' + cells.join('，');
  }
  /** 供测试：六壬断要发给模型的 system 与 user */
  function buildLiurenMessages(ctx, q) {
    const { pan, res, nianMing } = ctx;
    const user = `【占问】${q}\n【占类】${ctx.ui || res.domain || '综合'}\n` + liurenFacts(pan, res, nianMing) + dayTable(ctx) + ((wj) => (wj ? '\n' + wj.prompt : ''))(wenJu(q))
      + `\n\n【再次提醒】照问句逐问作答，带选项的必选其一或写「六壬此处无据，不选」；500 字以内；末行照格式写【六壬断】。占问：${q}`;
    return { system: LR_SYSTEM, user };
  }

  /* ---------- 六壬推理：逐条「问」 ---------- */
  const TUTOR = [
    '你是大六壬老师。学生懂奇门、不懂六壬。请用白话讲解学生点的这一条六壬推理，分三小段，合计 300 字以内，不用表格：',
    '1. 这句话本身是什么意思：逐个解释其中的术语。术语依所给「术语卡」与该句所注书页；不得编造《大六壬探原》或伍剑虹书的原话、书页，书中没写的要说「书中未载」。',
    '2. 放在这张盘、这个问题里意味着什么：只就这一条讲，不下整盘吉凶或成败结论。',
    '3. 奇门盘里可以对照看哪里：这一支所临的奇门宫（盘面已给）、该宫的门星神，说明两边是同向、相反还是无关。',
    '该句若标〔本 app 取法〕或「伍剑虹参照」「只作参照」，照样说明它不是《探原》原文。六壬在本 app 只作旁证。',
  ].join('\n');
  const _explained = new Map();
  /** 讲解一条：返回全文；onChunk 收流式片段 */
  async function explainLine(ctx, line, onChunk) {
    const q = ($('aiQuestion').value || '').trim() || '（未填问句）';
    const key = (ctx.dateStr || '') + '|' + q + '|' + line;
    if (_explained.has(key)) { const t = _explained.get(key); if (onChunk) onChunk(t); return t; }
    const m = await buildMessages(ctx, q);
    const CD = window.LiurenCiDian;
    const cards = CD ? CD.find(line).map((h) => CD.BY_ID[h.id]).map((t) => `· ${t.title}：${t.bai}（原文：「${t.yuan}」${t.src}）`).join('\n') : '';
    const user = `【学生点的这一条】${line}\n【问句】${q}\n` + (cards ? `【术语卡】\n${cards}\n` : '') + '\n【本盘全文（奇门盘面与穿壬段，供对照）】\n' + m.user;
    const ans = await LLM.chat(TUTOR, user, onChunk || null, () => {});
    _explained.set(key, ans || '');
    return ans || '';
  }

  /* ---------- 初始化 ---------- */
  if (typeof LLM === 'undefined') { $('aiStatus').textContent = 'AI 模块未载入'; return; }
  $('cfgProvider').addEventListener('change', showProvFields);
  $('cfgSaveBtn').addEventListener('click', saveCfg);
  $('aiBtn').addEventListener('click', runAI);
  $('aiRetryBtn').addEventListener('click', () => runAI(true));
  if ($('aiFixBtn')) $('aiFixBtn').addEventListener('click', () => runAI('fix'));
  $('aiRawToggle').addEventListener('click', () => { _showRaw = !_showRaw; paint(); });
  $('cfgProbeBtn').addEventListener('click', async () => {
    const b = $('cfgProbeBtn'), out = $('cfgProbeOut');
    b.disabled = true; out.textContent = '自检中…';
    try {
      const rows = await LLM.probe((t) => { out.textContent = t; });
      out.textContent = rows.map((r) => `${r.ok ? (r.warn ? '⚠' : '✅') : '❌'} ${r.step}（${r.mode}）　HTTP ${r.status || '—'}　${r.ms}ms\n    ${r.detail}`).join('\n');
    } catch (e) { out.textContent = '自检本身出错：' + e.message; }
    finally { b.disabled = false; }
  });
  document.querySelectorAll('[data-listmodels]').forEach((b) => b.addEventListener('click', () => listModelsFor(b.dataset.listmodels, b)));
  loadCfgForm();
  /** 载入案例时显示存档的 AI 解读（原文，不重新调用模型） */
  function showSaved(rec) {
    const a = rec && rec.ai;
    $('aiOffChart').style.display = 'none';
    $('aiAnswerBar').style.display = 'none';
    if (!a || !a.answer) {
      heDui('', null);
      _raw = ''; $('aiAnswer').style.display = 'none';
      window._lastAI = null;
      $('aiStatus').textContent = '这一例存档时没有 AI 解读；可按「AI 解读此盘」重新解读。';
      _lr = null; paintLr('', true); if ($('aiCmp')) $('aiCmp').style.display = 'none';
      return;
    }
    heDui(a.answer, window._chuanrenCtx);
    _raw = `【案例存档的 AI 解读　模型：${a.model || '未记'}　录入于 ${String(rec.createdAt || '').slice(0, 10)}】\n\n` + a.answer;
    _showRaw = false;
    $('aiAnswer').style.display = 'block';
    $('aiAnswer').classList.remove('ai-stale');
    paint();
    $('aiStatus').textContent = '这是存档时的 AI 解读（当时的规则与提示词）；要按现在的规则重新解读，按「AI 解读此盘」。';
    window._lastAI = { ctx: window._chuanrenCtx, question: String(rec.question || '').trim(), answer: a.answer, model: a.model || '', fromCase: rec.id };
    const lr = rec.aiLr;
    if (lr && lr.answer) {
      window._lastAI.lr = { answer: lr.answer, model: lr.model || '' };
      _lr = { ctx: window._chuanrenCtx, question: window._lastAI.question, answer: lr.answer, model: lr.model || '' };
      paintLr(`【案例存档的六壬断　模型：${lr.model || '未记'}】\n\n` + lr.answer, true);
    } else { _lr = null; paintLr('', true); if ($('aiLrStatus')) $('aiLrStatus').textContent = '这一例存档时还没有六壬断。'; }
    paintCmp();
  }

  window.ChuanRenAI = { buildMessages, buildLiurenMessages, LR_SYSTEM, DISCIPLINE, explainLine, TUTOR, showSaved };
})();
