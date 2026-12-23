const test = require('node:test');
const assert = require('node:assert/strict');
const LJ = require('../core/loosejson.js');
const CB = require('../core/casebook.js');

test('小毛病照收：代码块、尾逗号、字串里真换行、后面跟着带括号的话', () => {
  assert.deepEqual(LJ.parse('```json\n{"a":1,"b":[1,2,],}\n```').value, { a: 1, b: [1, 2] });
  assert.deepEqual(LJ.parse('{"a":"一\n二","b":"x,}"}').value, { a: '一\n二', b: 'x,}' });
  assert.deepEqual(LJ.parse('{"a":1}\n说明：{略}').value, { a: 1 });
  assert.deepEqual(LJ.parse('{"a":"他说\\"好\\"",}').value, { a: '他说"好"' });
});
test('写到一半断掉的不补、不猜：报没写完', () => {
  for (const t of ['{"a":1,"b":"半', '{"a":[{"x":1},', '{"a":{"b":1}']) assert.deepEqual(LJ.parse(t), { ok: false, error: '回答没写完' });
  assert.equal(LJ.parse('没有').error, '未找到 JSON');
  assert.equal(LJ.parse('{a:1}').error, 'JSON 解析失败');
});
test('判读走宽松读法，不合法的取值仍作废', () => {
  assert.equal(CB.parseLabel('{"isYesNo":true,"want":"hope","happened":"yes",}').ok, true);
  assert.equal(CB.parseLabel('{"isYesNo":true,"want":"hope","happened":"maybe",}').ok, false);
});
