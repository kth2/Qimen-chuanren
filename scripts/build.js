/**
 * 产出 dist/：可直接部署的 PWA。
 *   · web/ 下的页面、控制器、manifest、图标、service worker
 *   · core/ 下的穿壬引擎
 *   · tyme4ts 打包成浏览器版 lib/tyme4ts.js
 *   · 从 vendor/qimen-pwa 只取页面用到的几个文件，路径不变
 * 用法：npm run build
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const COPY = [
  ['web/index.html', 'index.html'],
  ['web/app.js', 'app.js'],
  ['web/llmx.js', 'llmx.js'],
  ['web/ai.js', 'ai.js'],
  ['web/cases.js', 'cases.js'],
  ['vendor/qimen-pwa/calendar-ui.js', 'vendor/qimen-pwa/calendar-ui.js'],
  ['vendor/qimen-pwa/core/calendar.js', 'vendor/qimen-pwa/core/calendar.js'],
  ['core/casebook.js', 'core/casebook.js'],
  ['core/review.js', 'core/review.js'],
  ['vendor/qimen-pwa/core/casestore.js', 'vendor/qimen-pwa/core/casestore.js'],
  ['web/manifest.json', 'manifest.json'],
  ['web/icon.svg', 'icon.svg'],
  ['web/icon-192.png', 'icon-192.png'],
  ['web/icon-512.png', 'icon-512.png'],
  ['web/icon-maskable-512.png', 'icon-maskable-512.png'],
  ['core/rules.js', 'core/rules.js'],
  ['core/evalStatus.js', 'core/evalStatus.js'],
  ['core/loosejson.js', 'core/loosejson.js'],
  ['core/wenju.js', 'core/wenju.js'],
  ['core/chaijie.js', 'core/chaijie.js'],
  ['core/hedui.js', 'core/hedui.js'],
  ['core/liuren/tiandipan.js', 'core/liuren/tiandipan.js'],
  ['core/liuren/yuejiang.js', 'core/liuren/yuejiang.js'],
  ['core/liuren/sanchuan.js', 'core/liuren/sanchuan.js'],
  ['core/liuren/xiangyi.js', 'core/liuren/xiangyi.js'],
  ['core/liuren/casematch.js', 'core/liuren/casematch.js'],
  ['core/liuren/tuili.js', 'core/liuren/tuili.js'],
  ['core/liuren/cidian.js', 'core/liuren/cidian.js'],
  ['core/liuren/xinde.js', 'core/liuren/xinde.js'],
  ['core/liuren/shadow.js', 'core/liuren/shadow.js'],
  ['core/liuren/shadow2.js', 'core/liuren/shadow2.js'],
  ['core/shadow3.js', 'core/shadow3.js'],
  ['core/dilv.js', 'core/dilv.js'],
  ['knowledge/liuren-cases.json', 'knowledge/liuren-cases.json'],
  ['vendor/qimen-pwa/style.css', 'vendor/qimen-pwa/style.css'],
  ['vendor/qimen-pwa/engine.bundle.js', 'vendor/qimen-pwa/engine.bundle.js'],
  ['vendor/qimen-pwa/core/wangshuai.js', 'vendor/qimen-pwa/core/wangshuai.js'],
  ['vendor/qimen-pwa/core/wuxing.js', 'vendor/qimen-pwa/core/wuxing.js'],
  ['vendor/qimen-pwa/core/yongshen.js', 'vendor/qimen-pwa/core/yongshen.js'],
  ['vendor/qimen-pwa/core/framing.js', 'vendor/qimen-pwa/core/framing.js'],
  ['vendor/qimen-pwa/core/yingqi.js', 'vendor/qimen-pwa/core/yingqi.js'],
  ['vendor/qimen-pwa/core/mdlite.js', 'vendor/qimen-pwa/core/mdlite.js'],
  ['vendor/qimen-pwa/llm.js', 'vendor/qimen-pwa/llm.js'],
  ['vendor/qimen-pwa/assets/zhuanpan-method.md', 'vendor/qimen-pwa/assets/zhuanpan-method.md'],
  ['vendor/qimen-pwa/assets/feipan-method.md', 'vendor/qimen-pwa/assets/feipan-method.md'],
  ['vendor/qimen-pwa/knowledge/domains.json', 'vendor/qimen-pwa/knowledge/domains.json'],
  // 结构化证据包（与奇门 app 同一份编排 core/reading.js 及其各层、各知识库）
  ['vendor/qimen-pwa/core/xiangyi.js', 'vendor/qimen-pwa/core/xiangyi.js'],
  ['vendor/qimen-pwa/core/timing.js', 'vendor/qimen-pwa/core/timing.js'],
  ['vendor/qimen-pwa/core/leixiang.js', 'vendor/qimen-pwa/core/leixiang.js'],
  ['vendor/qimen-pwa/core/severity.js', 'vendor/qimen-pwa/core/severity.js'],
  ['vendor/qimen-pwa/core/converge.js', 'vendor/qimen-pwa/core/converge.js'],
  ['vendor/qimen-pwa/core/yinju.js', 'vendor/qimen-pwa/core/yinju.js'],
  ['vendor/qimen-pwa/core/geju.js', 'vendor/qimen-pwa/core/geju.js'],
  ['vendor/qimen-pwa/core/shige.js', 'vendor/qimen-pwa/core/shige.js'],
  ['vendor/qimen-pwa/core/qushu.js', 'vendor/qimen-pwa/core/qushu.js'],
  ['vendor/qimen-pwa/core/evidence.js', 'vendor/qimen-pwa/core/evidence.js'],
  ['vendor/qimen-pwa/core/reading.js', 'vendor/qimen-pwa/core/reading.js'],
  ['vendor/qimen-pwa/knowledge/symbols.json', 'vendor/qimen-pwa/knowledge/symbols.json'],
  ['vendor/qimen-pwa/knowledge/domain-rules.json', 'vendor/qimen-pwa/knowledge/domain-rules.json'],
  ['vendor/qimen-pwa/knowledge/timing-rules.json', 'vendor/qimen-pwa/knowledge/timing-rules.json'],
  ['vendor/qimen-pwa/knowledge/leixiang.json', 'vendor/qimen-pwa/knowledge/leixiang.json'],
  ['vendor/qimen-pwa/knowledge/severity-rules.json', 'vendor/qimen-pwa/knowledge/severity-rules.json'],
  ['vendor/qimen-pwa/knowledge/dimensions.json', 'vendor/qimen-pwa/knowledge/dimensions.json'],
  ['vendor/qimen-pwa/knowledge/yinju-rules.json', 'vendor/qimen-pwa/knowledge/yinju-rules.json'],
  ['vendor/qimen-pwa/knowledge/geju-81.json', 'vendor/qimen-pwa/knowledge/geju-81.json'],
  ['vendor/qimen-pwa/knowledge/shige-rules.json', 'vendor/qimen-pwa/knowledge/shige-rules.json'],
  ['vendor/qimen-pwa/knowledge/qushu-rules.json', 'vendor/qimen-pwa/knowledge/qushu-rules.json'],
];

fs.rmSync(DIST, { recursive: true, force: true });
for (const [from, to] of COPY) {
  const src = path.join(ROOT, from);
  if (!fs.existsSync(src)) throw new Error('缺文件：' + from + '（submodule 拉了吗？git submodule update --init）');
  fs.mkdirSync(path.dirname(path.join(DIST, to)), { recursive: true });
  fs.copyFileSync(src, path.join(DIST, to));
}

esbuild.buildSync({
  entryPoints: [path.join(ROOT, 'node_modules/tyme4ts/dist/lib/index.mjs')],
  bundle: true, format: 'iife', globalName: 'tyme4ts', minify: true,
  outfile: path.join(DIST, 'lib/tyme4ts.js'), logLevel: 'warning',
});

// service worker：资产清单 + 内容哈希
const assets = ['./', ...COPY.map(([, to]) => './' + to), './lib/tyme4ts.js'];
const hash = crypto.createHash('sha256');
for (const a of assets.slice(1)) hash.update(fs.readFileSync(path.join(DIST, a)));
const build = hash.digest('hex').slice(0, 10);
const sw = fs.readFileSync(path.join(ROOT, 'web/sw.js'), 'utf8')
  .replace('__BUILD__', build)
  .replace('__ASSETS__', JSON.stringify(assets, null, 2));
fs.writeFileSync(path.join(DIST, 'sw.js'), sw);
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');

console.log(`dist/ 已产出：${assets.length} 个资产，缓存版本 ${build}`);
