'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { LocalizationEngine, translateDynamicPattern } = require('../src/engine');

const ROOT = path.resolve(__dirname, '..');
const dictSc = JSON.parse(fs.readFileSync(path.join(ROOT, 'dicts/dict_sc.json'), 'utf8'));
const dictTwDiff = JSON.parse(fs.readFileSync(path.join(ROOT, 'dicts/dict_tw_diff.json'), 'utf8'));

// Lightweight DOM mock supporting closest/matches/attributes/siblings for zero-dep testing
class MockNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.parentElement = null;
    this.childNodes = [];
    this.isConnected = true;
  }

  get previousElementSibling() {
    if (!this.parentElement) return null;
    const siblings = this.parentElement.childNodes;
    const idx = siblings.indexOf(this);
    for (let i = idx - 1; i >= 0; i--) {
      if (siblings[i].nodeType === 1) return siblings[i];
    }
    return null;
  }
}

class MockText extends MockNode {
  constructor(value) {
    super(3);
    this.nodeValue = value;
  }
}

class MockElement extends MockNode {
  constructor(tagName, attrs = {}) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    this.isContentEditable = attrs.contenteditable === 'true' || attrs.contenteditable === '';
  }

  appendChild(child) {
    child.parentElement = this;
    this.childNodes.push(child);
    return child;
  }

  hasAttribute(name) {
    return this.attrs.has(name);
  }

  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }

  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }

  matchesSingle(sel) {
    const s = sel.trim();
    if (!s) return false;
    if (s.startsWith('.')) {
      const cls = (this.getAttribute('class') || '').split(/\s+/);
      return cls.includes(s.slice(1));
    }
    const attrEq = s.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    if (attrEq) {
      return this.getAttribute(attrEq[1]) === attrEq[2];
    }
    const attrHas = s.match(/^\[([^=\]]+)\]$/);
    if (attrHas) {
      return this.hasAttribute(attrHas[1]);
    }
    return this.tagName === s.toUpperCase();
  }

  matches(selectorList) {
    return selectorList.split(',').some((s) => this.matchesSingle(s));
  }

  closest(selectorList) {
    let cur = this;
    while (cur && cur.nodeType === 1) {
      if (cur.matches(selectorList)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
}

function createDoc() {
  const html = new MockElement('html');
  const body = new MockElement('body');
  html.appendChild(body);
  return { documentElement: html, body };
}

test('manifest.json is valid MV3 and all referenced files exist', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.content_scripts[0].matches.includes('https://antigravity.google.com/*'));

  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(ROOT, iconPath)), `Missing icon: ${iconPath}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, manifest.action.default_popup)));
  for (const jsPath of manifest.content_scripts[0].js) {
    assert.ok(fs.existsSync(path.join(ROOT, jsPath)), `Missing content script: ${jsPath}`);
  }
  for (const resPath of manifest.web_accessible_resources[0].resources) {
    assert.ok(fs.existsSync(path.join(ROOT, resPath)), `Missing resource: ${resPath}`);
  }
});

test('translates UI text and attributes using merged dictionaries', () => {
  const doc = createDoc();
  const btn = new MockElement('button', { title: 'New Conversation', 'aria-label': 'Remote Control' });
  const btnText = new MockText('  New Conversation  ');
  btn.appendChild(btnText);

  const input = new MockElement('input', { placeholder: 'Send a message...' });
  doc.body.appendChild(btn);
  doc.body.appendChild(input);

  const engine = new LocalizationEngine({
    document: doc,
    dictSc,
    dictTwDiff,
    locale: 'zh-CN',
    enabled: true
  });

  engine.translateSubtree(doc.body);

  assert.equal(btnText.nodeValue, '  新建会话  ');
  assert.equal(btn.getAttribute('title'), '新建会话');
  assert.equal(btn.getAttribute('aria-label'), '远程控制');
  assert.equal(input.getAttribute('placeholder'), '输入消息...');
});

test('strictly isolates code blocks, editable inputs, chat prose, and thinking body', () => {
  const doc = createDoc();

  // Code block
  const pre = new MockElement('pre');
  const code = new MockElement('code');
  const codeText = new MockText('New Conversation');
  code.appendChild(codeText);
  pre.appendChild(code);

  // ContentEditable
  const editable = new MockElement('div', { contenteditable: 'true' });
  const editableText = new MockText('New Conversation');
  editable.appendChild(editableText);

  // Chat prose with an embedded UI action button
  const prose = new MockElement('div', { class: 'prose' });
  const p = new MockElement('p');
  const proseText = new MockText('New Conversation');
  p.appendChild(proseText);
  const actionBtn = new MockElement('button');
  const actionBtnText = new MockText('Copy link');
  actionBtn.appendChild(actionBtnText);
  prose.appendChild(p);
  prose.appendChild(actionBtn);

  // Thinking collapsible trigger + thinking body
  const thinkingWrap = new MockElement('div');
  const trigger = new MockElement('button', { 'data-testid': 'thinking-collapsible-trigger' });
  const triggerText = new MockText('Thought for 5s');
  trigger.appendChild(triggerText);
  const thinkingBody = new MockElement('div');
  const thinkingBodyText = new MockText('New Conversation');
  thinkingBody.appendChild(thinkingBodyText);
  thinkingWrap.appendChild(trigger);
  thinkingWrap.appendChild(thinkingBody);

  doc.body.appendChild(pre);
  doc.body.appendChild(editable);
  doc.body.appendChild(prose);
  doc.body.appendChild(thinkingWrap);

  const engine = new LocalizationEngine({
    document: doc,
    dictSc,
    dictTwDiff,
    locale: 'zh-CN'
  });

  engine.translateSubtree(doc.body);

  // Isolated nodes MUST remain untouched
  assert.equal(codeText.nodeValue, 'New Conversation');
  assert.equal(editableText.nodeValue, 'New Conversation');
  assert.equal(proseText.nodeValue, 'New Conversation');
  assert.equal(thinkingBodyText.nodeValue, 'New Conversation');

  // UI controls inside chat & thinking trigger MUST be translated
  assert.equal(actionBtnText.nodeValue, '复制链接');
  assert.equal(triggerText.nodeValue, '已思考 5 秒');
});

test('supports hot-switching between zh-CN, zh-TW, en, and brandTitleMode', () => {
  const doc = createDoc();
  const brand = new MockElement('span');
  const brandText = new MockText('Antigravity');
  brand.appendChild(brandText);

  const label = new MockElement('span');
  const labelText = new MockText('Remote Control');
  label.appendChild(labelText);

  doc.body.appendChild(brand);
  doc.body.appendChild(label);

  const engine = new LocalizationEngine({
    document: doc,
    dictSc,
    dictTwDiff,
    locale: 'zh-CN',
    brandTitleMode: 'english'
  });

  engine.translateSubtree(doc.body);
  assert.equal(brandText.nodeValue, 'Antigravity');
  assert.equal(labelText.nodeValue, '远程控制');

  // Switch to zh-TW
  engine.applyConfig({ locale: 'zh-TW' });
  assert.equal(labelText.nodeValue, '遠端控制');

  // Enable brand title translation
  engine.applyConfig({ brandTitleMode: 'translated' });
  assert.notEqual(brandText.nodeValue, 'Antigravity');

  // Switch to English -> exact original restoration
  engine.applyConfig({ locale: 'en' });
  assert.equal(brandText.nodeValue, 'Antigravity');
  assert.equal(labelText.nodeValue, 'Remote Control');

  // Back to zh-CN + disable toggle
  engine.applyConfig({ locale: 'zh-CN', brandTitleMode: 'english' });
  assert.equal(labelText.nodeValue, '远程控制');
  engine.applyConfig({ enabled: false });
  assert.equal(labelText.nodeValue, 'Remote Control');
});

test('translates dynamic runtime patterns accurately', () => {
  assert.equal(translateDynamicPattern('Thought for 1m 20s', false), '已思考 1 分钟 20 秒');
  assert.equal(translateDynamicPattern('3 files changed', false), '已更改 3 个文件');
  assert.equal(translateDynamicPattern('3 files changed', true), '已變更 3 個檔案');
  assert.equal(translateDynamicPattern('5 minutes ago', false), '5 分钟前');
  assert.equal(translateDynamicPattern('Step 2 of 5', false), '第 2 / 5 步');
  assert.equal(
    translateDynamicPattern('... 42 more lines, truncated for display.', false),
    '... 还有 42 行，已截断显示。'
  );
  // Desktop-parity dynamic patterns
  assert.equal(translateDynamicPattern('Command Output:', false), '命令输出：');
  assert.equal(translateDynamicPattern('5-hour limit', false), '5 小时限额');
  assert.equal(translateDynamicPattern('Resets in 2h 15m', false), '2 小时 15 分钟后刷新');
  assert.equal(translateDynamicPattern('85% left', false), '剩余 85%');
  assert.equal(
    translateDynamicPattern("Yes, save rule for 'npm test' in this conversation", false),
    "是，在本会话中为 'npm test' 保存规则"
  );
  assert.equal(translateDynamicPattern('2 subagents running', false), '2 个子智能体运行中');
  assert.equal(translateDynamicPattern('2 of 5 tasks done', false), '已完成 2 / 5 项任务');
  assert.equal(translateDynamicPattern('Show 3 more results...', false), '显示另外 3 个结果...');
  assert.equal(translateDynamicPattern('Gemini 3.1 Pro (Default)', false), 'Gemini 3.1 Pro（默认）');
  assert.equal(translateDynamicPattern('Send message Enter', false), '发送消息 Enter');
});

test('includes merged community dictionary entries previously missing', () => {
  assert.equal(dictSc['Active Agents'], '活跃智能体');
  assert.equal(dictSc['Settings & Preferences'], '设置与偏好');
  assert.equal(dictSc['Model Selection'], '模型选择');
  assert.equal(dictSc['Docs & API Reference'], '文档与 API 参考');
  assert.ok(Object.keys(dictSc).length > 8000, 'Merged dictionary should exceed 8000 entries');
});
