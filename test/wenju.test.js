'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const WJ = require('../core/wenju.js');
const shape = (q) => WJ.split(q).parts.map((p) => [p.kind, p.options.length]);

test('分问＋选项：眼镜一例（一①②、二、三六选一），去掉选项后不再有「书」「办公桌」', () => {
  const w = WJ.split('昨天要用眼镜，找不到了【阴盘】\n起盘测之:\n\n一①找不到？②能找到？\n\n二如果能找到，在什么时候找到？\n\n三在什么位置能找到？【六选一】\n①客厅 ②书房③卧室④包里面 ⑤衣服口袋⑥楼上办公桌');
  assert.deepEqual(w.parts.map((p) => [p.no, p.kind, p.options.length]), [['一', 'yes', 2], ['二', 'when', 0], ['三', 'where', 6]]);
  assert.equal(w.parts[2].options[5].text, '楼上办公桌');
  assert.doesNotMatch(w.bare, /书房|办公桌/);
  assert.match(w.bare, /眼镜/);
  assert.match(WJ.toPrompt(w), /共 3 问/);
});

test('各种写法：数字、圈号当分问、同段选项从头再来、没有编号', () => {
  assert.deepEqual(shape('1.能否谈下来？\n2.成败与否何时有消息？'), [['yes', 0], ['when', 0]]);
  assert.deepEqual(shape('某男问：\n1能否找到？\n2哪里找到？\n3什么时间找到？'), [['yes', 0], ['where', 0], ['when', 0]]);
  assert.deepEqual(shape('问：\n①会不会来我们村？\n②如果来的话，什么时候来？'), [['yes', 0], ['when', 0]]);
  assert.deepEqual(shape('眼镜在哪里？\nA:卫生间\nB:厨房\n什么时间找到的？\nA:当时\nB:当日戌时'), [['where', 2], ['when', 2]]);
  assert.deepEqual(shape('这次投资能赚钱吗'), [['yes', 0]]);
  assert.deepEqual(shape(''), []);
});

test('日期、金额、备注不误当编号；没拆出时原句不丢', () => {
  const q = '哥哥于春节前1月12日下午在水库打鱼，过去2天了，何时能找到？';
  const w = WJ.split(q);
  assert.equal(w.parts.length, 1);
  assert.equal(w.bare, q);
  assert.equal(WJ.split('1，耳机还能找到吗？\n2，什么地方找到？\nA家里，B单位\n备注：几天前家里来人了。').parts.length, 2);
});
