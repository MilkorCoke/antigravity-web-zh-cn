'use strict';

/**
 * Antigravity Web DOM Localization Engine
 *
 * Zero-dependency, MutationObserver-driven translator for antigravity.google.com.
 * Features:
 * - Strict isolation of code blocks, editors, terminals, and user/AI chat prose
 * - O(1) exact & case-insensitive dictionary lookup + dynamic regex patterns
 * - O(translated nodes) instant hot-switching across zh-CN / zh-TW / en
 * - Batched mutation processing for minimal CPU overhead during streaming
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AntigravityWebI18n = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'PRE',
    'CODE',
    'KBD',
    'SAMP',
    'TEXTAREA',
    'SVG',
    'MATH',
    'CANVAS',
    'IFRAME',
    'OBJECT',
    'EMBED'
  ]);

  const HARD_ISOLATION_SELECTOR = [
    'pre',
    'code',
    '.code-block',
    '.hljs',
    '.cm-editor',
    '.monaco-editor',
    '.terminal',
    '.xterm',
    '[data-testid="code-block"]',
    '[data-language]',
    '[data-ag-i18n-ignore="true"]'
  ].join(', ');

  const CHAT_PROSE_SELECTOR = [
    '.prose',
    '.markdown-body',
    '[data-message-content]',
    '[data-testid="message-content"]',
    '[data-testid="user-message"]',
    '[data-testid="assistant-message"]'
  ].join(', ');

  const UI_CONTROL_SELECTOR = [
    'button',
    '[role="button"]',
    '[role="menu"]',
    '[role="menuitem"]',
    '[role="tooltip"]',
    '[role="dialog"]',
    '[role="tab"]',
    '[role="option"]',
    '[data-testid="thinking-collapsible-trigger"]'
  ].join(', ');

  // Ambiguous lowercase words that should only match exact-case entries
  const LOWER_WORDS_EXCLUDE = new Set([
    'on', 'in', 'to', 'at', 'by', 'for', 'with', 'as', 'and', 'or',
    'system', 'review', 'active', 'browser', 'global', 'including',
    'file', 'files', 'help', 'app', 'plan', 'search', 'coordinator',
    'verify', 'applied', 'chosen', 'failed', 'move', 'never', 'resolve',
    'self', 'navigation', 'suggestions', 'recommended', 'days',
    'arguments', 'output', 'result', 'response', 'input', 'parameters',
    'folder', 'drive', 'steps', 'step', 'automation'
  ]);

  const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'];
  const MAX_TRACKED_NODES = 6000;

  function normalizeText(str) {
    return String(str).replace(/\s+/g, ' ').trim();
  }

  function hasAsciiLetter(str) {
    return /[A-Za-z]/.test(str);
  }

  function preservePadding(original, translated) {
    const leadMatch = original.match(/^\s*/);
    const trailMatch = original.match(/\s*$/);
    const lead = leadMatch ? leadMatch[0] : '';
    const trail = trailMatch ? trailMatch[0] : '';
    return lead + translated + trail;
  }

  const TOOL_CALL_SECTION_LABELS = {
    'arguments': ['参数', '參數'],
    'input': ['输入', '輸入'],
    'parameters': ['参数', '參數'],
    'tool output': ['工具输出', '工具輸出'],
    'tool result': ['工具结果', '工具結果'],
    'return value': ['返回值', '傳回值'],
    'tool response': ['工具响应', '工具回應'],
    'command output': ['命令输出', '指令輸出']
  };

  function formatDuration(rawDuration, isTw) {
    const str = String(rawDuration || '').trim();
    if (/^less than a minute$/i.test(str)) {
      return isTw ? '不到 1 分鐘' : '不到 1 分钟';
    }
    if (/^a few seconds$/i.test(str)) {
      return isTw ? '幾秒' : '几秒';
    }
    const parts = [];
    const dMatch = str.match(/(\d+)\s*(?:d(?:ays?)?)\b/i);
    const hMatch = str.match(/(\d+)\s*(?:h(?:ours?|rs?)?)\b/i);
    const mMatch = str.match(/(\d+)\s*(?:m(?:in(?:ute)?s?)?)\b(?!s)/i);
    const sMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:s(?:ec(?:ond)?s?)?)\b/i);
    if (dMatch) parts.push(dMatch[1] + ' 天');
    if (hMatch) parts.push(hMatch[1] + (isTw ? ' 小時' : ' 小时'));
    if (mMatch) parts.push(mMatch[1] + (isTw ? ' 分鐘' : ' 分钟'));
    if (sMatch) parts.push(sMatch[1] + ' 秒');
    return parts.length ? parts.join(' ') : str;
  }

  function formatLimitUnit(unit, isTw) {
    const u = unit.toLowerCase();
    if (u === 'weekly') return isTw ? '每週額度' : '每周额度';
    if (u === 'daily') return isTw ? '每日額度' : '每日额度';
    if (u === 'monthly') return isTw ? '每月額度' : '每月额度';
    const h = u.replace(/-hour$/i, '');
    return isTw ? `${h} 小時額度` : `${h} 小时额度`;
  }

  function translateDynamicPattern(norm, isTw) {
    // 1. Tool-call section labels ("Arguments:", "Tool Output:", "Command Output:")
    const hasColon = norm.endsWith(':');
    const secKey = (hasColon ? norm.slice(0, -1) : norm).trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(TOOL_CALL_SECTION_LABELS, secKey)) {
      return TOOL_CALL_SECTION_LABELS[secKey][isTw ? 1 : 0] + (hasColon ? '：' : '');
    }

    // 2. Thinking & truncated display
    let m = norm.match(/^Thought for\s+(.+?)\.?$/i);
    if (m) return '已思考 ' + formatDuration(m[1], isTw);

    m = norm.match(/^Thinking for\s+(.+?)\.?$/i);
    if (m) return '正在思考 ' + formatDuration(m[1], isTw);

    m = norm.match(/^(\.\.\.\s*)?([\d,]+)\s+more\s+(lines?|characters?|chars?|bytes?|items?),\s*truncated for display\.?$/i);
    if (m) {
      const unitLow = m[3].toLowerCase();
      const unitZh = unitLow.startsWith('line')
        ? '行'
        : unitLow.startsWith('char')
          ? (isTw ? '個字元' : '个字符')
          : unitLow.startsWith('byte')
            ? (isTw ? '個位元組' : '个字节')
            : (isTw ? '項' : '项');
      const prefix = m[1] ? '... ' : '';
      return prefix + (isTw ? `還有 ${m[2]} ${unitZh}，已截斷顯示。` : `还有 ${m[2]} ${unitZh}，已截断显示。`);
    }

    m = norm.match(/^(\.\.\.\s*)?truncated for display\.?$/i);
    if (m) return (m[1] ? '... ' : '') + (isTw ? '已截斷顯示。' : '已截断显示。');

    // 3. Quota, usage limits & AI credits
    m = norm.match(/^(\d+)(?:[- ]*(s|sec|seconds?|m|min|minutes?|h|hr|hours?|d|days?|w|wk|weeks?))\s+limit$/i);
    if (m) {
      const u = m[2].toLowerCase();
      const uZh = u.startsWith('s') ? '秒'
        : u.startsWith('m') ? (isTw ? '分鐘' : '分钟')
        : u.startsWith('h') ? (isTw ? '小時' : '小时')
        : u.startsWith('d') ? '天' : (isTw ? '週' : '周');
      return isTw ? `${m[1]} ${uZh}上限` : `${m[1]} ${uZh}限额`;
    }

    m = norm.match(/^(?:Resets|Refreshes)\s+in\s+(.+?)\.?$/i);
    if (m) return formatDuration(m[1], isTw) + (isTw ? '後重設' : '后刷新');

    m = norm.match(/^([0-9]+(?:\.[0-9]+)?\s*%)\s+left$/i);
    if (m) return (isTw ? '剩餘 ' : '剩余 ') + m[1];

    m = norm.match(/^Available AI Credits:\s*(.+)$/i);
    if (m) return (isTw ? '可用 AI 點數：' : '可用 AI 额度：') + m[1];

    m = norm.match(/^Models within this group:\s*(.+)$/i);
    if (m) return (isTw ? '此群組包含的模型：' : '此分组包含的模型：') + m[1];

    m = norm.match(/^(.+?)\s+(Weekly|Daily|Monthly|Five[- ]Hour|5[- ]Hour)\s+Limit$/i);
    if (m) {
      const u = m[2].toLowerCase();
      const label = u === 'weekly' ? (isTw ? '每週上限' : '每周限额')
        : u === 'daily' ? (isTw ? '每日上限' : '每日限额')
        : u === 'monthly' ? (isTw ? '每月上限' : '每月限额')
        : (isTw ? '5 小時上限' : '5 小时限额');
      return `${m[1]} ${label}`;
    }

    m = norm.match(/^You have (used some of|hit|reached) your (weekly|daily|monthly|\d+-hour) limit,\s*it (?:will (?:(fully)\s+)?refresh|refreshes) in (.+?)\.?$/i);
    if (m) {
      const verb = /^used/i.test(m[1]) ? (isTw ? '已使用部分' : '已使用部分') : (isTw ? '已達到' : '已达到');
      const unitZh = formatLimitUnit(m[2], isTw);
      const dur = formatDuration(m[4], isTw);
      const fully = m[3] ? (isTw ? '完全重設' : '完全刷新') : (isTw ? '重設' : '刷新');
      return isTw ? `您${verb}${unitZh}限制，將於 ${dur} 後${fully}。` : `您${verb}${unitZh}限制，将于 ${dur} 后${fully}。`;
    }

    // 4. Permission approval cards
    m = norm.match(/^Yes,\s+save rule for\s+('[\s\S]*'|"[\s\S]*")\s+(in this conversation|globally)$/i);
    if (m) {
      const scope = /globally/i.test(m[2]) ? (isTw ? '全域' : '全局') : (isTw ? '在此對話中' : '在本会话中');
      return isTw ? `是，${scope}為 ${m[1]} 儲存規則` : `是，${scope}为 ${m[1]} 保存规则`;
    }

    m = norm.match(/^Yes,\s+and always allow\s+('[\s\S]*'|"[\s\S]*")\s+in this (project|conversation)$/i);
    if (m) {
      const scope = /project/i.test(m[2]) ? (isTw ? '此專案' : '本项目') : (isTw ? '此對話' : '本会话');
      return isTw ? `是，且在${scope}中一律允許 ${m[1]}` : `是，且在${scope}中始终允许 ${m[1]}`;
    }

    m = norm.match(/^Yes,\s+and always allow\s+([\s\S]+)$/i);
    if (m) return (isTw ? '是，且一律允許 ' : '是，且始终允许 ') + m[1];

    m = norm.match(/^Yes,\s+allow downloads from (.+) (for this run|in this conversation)$/i);
    if (m) {
      const scope = /run/i.test(m[2]) ? (isTw ? '本次執行' : '本次运行') : (isTw ? '在此對話中' : '在此会话中');
      return isTw ? `是，${scope}允許從 ${m[1]} 下載` : `是，${scope}允许从 ${m[1]} 下载`;
    }

    m = norm.match(/^Yes,\s+always allow downloads from (.+)$/i);
    if (m) return isTw ? `是，一律允許從 ${m[1]} 下載` : `是，始终允许从 ${m[1]} 下载`;

    m = norm.match(/^Yes,\s+allow (.+) in this conversation$/i);
    if (m) return isTw ? `是，在此對話中允許 ${m[1]}` : `是，在此会话中允许 ${m[1]}`;

    m = norm.match(/^Yes,\s+always allow (.+)$/i);
    if (m) return isTw ? `是，一律允許 ${m[1]}` : `是，始终允许 ${m[1]}`;

    // 5. Subagents, timers & Swarm status
    m = norm.match(/^(\d+)\s+(subagents\/tasks|subagents?|tasks?)\s+running$/i);
    if (m) {
      const k = m[2].toLowerCase();
      const label = k === 'subagents/tasks' ? (isTw ? ' 個子代理／任務' : ' 个子智能体/任务')
        : k.startsWith('subagent') ? (isTw ? ' 個子代理' : ' 个子智能体')
        : (isTw ? ' 個任務' : ' 个任务');
      return m[1] + label + (isTw ? '執行中' : '运行中');
    }

    m = norm.match(/^(\d+)\s+subagents?\s+blocked$/i);
    if (m) return isTw ? `${m[1]} 個子代理受阻` : `${m[1]} 个子智能体受阻`;

    m = norm.match(/^Waiting for (\d+) timers$/i);
    if (m) return isTw ? `正在等待 ${m[1]} 個計時器` : `正在等待 ${m[1]} 个计时器`;
    if (/^Waiting for timer$/i.test(norm)) return isTw ? '正在等待計時器' : '正在等待计时器';

    m = norm.match(/^Working for\s+(@\S+)$/i);
    if (m) return (isTw ? '正在為 ' : '正在为 ') + m[1] + (isTw ? ' 工作' : ' 工作');

    m = norm.match(/^Waiting on\s+(@\S+|\d+)$/i);
    if (m) return (isTw ? '等待 ' : '等待 ') + m[1];

    m = norm.match(/^(\d+)\s+waiting on\s+(@\S+)$/i);
    if (m) return `${m[1]} ` + (isTw ? '項正在等待 ' : '项正在等待 ') + m[2];

    m = norm.match(/^(\d+)\s+of\s+(\d+)\s+(?:tasks\s+)?done$/i);
    if (m) return isTw ? `已完成 ${m[1]} / ${m[2]} 項任務` : `已完成 ${m[1]} / ${m[2]} 项任务`;

    m = norm.match(/^Runs on\s+(.+)$/i);
    if (m) return (isTw ? '執行於 ' : '运行于 ') + m[1];

    m = norm.match(/^@(\S+)\s+(ran out of quota|looks stuck|hit an error)$/i);
    if (m) {
      const st = /quota/i.test(m[2]) ? (isTw ? '配額已耗盡' : '配额已耗尽')
        : /stuck/i.test(m[2]) ? (isTw ? '似乎已卡住' : '似乎已卡住')
        : (isTw ? '發生錯誤' : '发生错误');
      return `@${m[1]} ${st}`;
    }

    m = norm.match(/^last seen\s+(.+?)\s+ago$/i);
    if (m) return (isTw ? '最後活躍於 ' : '最后活跃于 ') + formatDuration(m[1], isTw) + '前';

    // 6. List expanders, counters & conversations
    m = norm.match(/^Show\s+(\d+)\s+more(?:\s+(results?|items?|commands?|options?))?(\.\.\.|…)?$/i);
    if (m) {
      const tail = m[3] || '';
      const t = (m[2] || '').toLowerCase();
      const unit = t.startsWith('result') ? (isTw ? '個結果' : '个结果')
        : t.startsWith('command') ? (isTw ? '個指令' : '个命令')
        : t.startsWith('item') ? (isTw ? '個項目' : '个项目')
        : t.startsWith('option') ? (isTw ? '個選項' : '个选项')
        : (isTw ? '個' : '个');
      return (isTw ? `顯示另外 ${m[1]} ${unit}` : `显示另外 ${m[1]} ${unit}`) + tail;
    }

    m = norm.match(/^Show\s+(\d+)\s+breakdowns?$/i);
    if (m) return isTw ? `顯示 ${m[1]} 項明細` : `显示 ${m[1]} 项细目`;
    if (/^Hide\s+breakdowns?$/i.test(norm)) return isTw ? '收起明細' : '收起细目';
    if (/^Show\s+breakdowns?$/i.test(norm)) return isTw ? '顯示明細' : '显示细目';

    m = norm.match(/^See all\s*\((\d+)\)$/i);
    if (m) return isTw ? `顯示全部 (${m[1]})` : `显示全部 (${m[1]})`;

    m = norm.match(/^(?:\+\s*)?See\s+(\d+)\s+more$/i);
    if (m) return (/^\+/.test(norm) ? '+ ' : '') + (isTw ? `展開另外 ${m[1]} 項` : `展开另外 ${m[1]} 项`);

    m = norm.match(/^(\d+)\s+active conversations?([.。])?$/i);
    if (m) return (isTw ? `${m[1]} 個活躍對話` : `${m[1]} 个活跃会话`) + (m[2] ? '。' : '');

    m = norm.match(/^Marked\s+(\d+)\s+conversations?\s+as\s+read$/i);
    if (m) return isTw ? `已將 ${m[1]} 個對話標記為已讀` : `已将 ${m[1]} 个会话标记为已读`;

    m = norm.match(/^Are you sure you want to delete (?:the |this )?project (.+?)\??$/i);
    if (m) return isTw ? `您確定要刪除專案 ${m[1]} 嗎？` : `您确定要删除项目 ${m[1]} 吗？`;

    m = norm.match(/^No more older messages,\s*showing\s+(\d+)\s+of\s+(\d+)$/i);
    if (m) return isTw ? `沒有更多歷史訊息，目前顯示 ${m[1]} / ${m[2]} 則` : `没有更多历史消息，当前显示 ${m[1]} / ${m[2]} 条`;

    // 7. Greetings, buttons, tools & exports
    m = norm.match(/^Hey\s+(.+?),\s+what should we build today\??$/i);
    if (m) {
      const who = m[1].trim().toLowerCase() === 'there' ? '' : ' ' + m[1].trim();
      return isTw ? `嗨${who}，今天我們要打造什麼？` : `嗨${who}，今天我们要构建什么？`;
    }

    m = norm.match(/^Welcome back,\s*(.+?)\.\s*Where should we pick up\??$/i);
    if (m) return isTw ? `歡迎回來，${m[1].trim()}。我們從哪裡繼續？` : `欢迎回来，${m[1].trim()}。我们从哪里继续？`;

    m = norm.match(/^Good to see you,\s*(.+?)\.\s*What's next\??$/i);
    if (m) return isTw ? `很高興見到您，${m[1].trim()}。接下來做什麼？` : `很高兴见到您，${m[1].trim()}。接下来做什么？`;

    m = norm.match(/^Send message\s+(Enter|⏎|\u23ce)$/i);
    if (m) return (isTw ? '傳送訊息 ' : '发送消息 ') + m[1];

    m = norm.match(/^Queue message\s+(Enter|⏎|\u23ce)$/i);
    if (m) return (isTw ? '排隊傳送訊息 ' : '排队发送消息 ') + m[1];

    m = norm.match(/^Send all\s*\((\d+)\)$/i);
    if (m) return isTw ? `全部傳送 (${m[1]})` : `全部发送 (${m[1]})`;

    m = norm.match(/^(\d+)\s+tools?\s+enabled$/i);
    if (m) return isTw ? `${m[1]} 個工具已啟用` : `${m[1]} 个工具已启用`;

    m = norm.match(/^(\d+)\s+tools?$/i);
    if (m) return isTw ? `${m[1]} 個工具` : `${m[1]} 个工具`;

    m = norm.match(/^(.+?)\s*\(Default\)$/);
    if (m) return `${m[1]}（${isTw ? '預設' : '默认'}）`;

    m = norm.match(/^Exporting\s+(\d+%)$/i);
    if (m) return (isTw ? '正在匯出 ' : '正在导出 ') + m[1];

    m = norm.match(/^(Exporting|Rendering)\s+(.+?)(?:\.\.\.|…)$/i);
    if (m) {
      const verb = /^Export/i.test(m[1]) ? (isTw ? '正在匯出 ' : '正在导出 ') : (isTw ? '正在算繪 ' : '正在渲染 ');
      return verb + m[2] + '...';
    }

    // 8. Files changed, relative timestamps, step/card counters, selection & counts
    m = norm.match(/^([\d,]+)\s+files?\s+changed$/i);
    if (m) return isTw ? `已變更 ${m[1]} 個檔案` : `已更改 ${m[1]} 个文件`;

    m = norm.match(/^(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i);
    if (m) {
      const unitMap = isTw
        ? { second: '秒前', minute: '分鐘前', hour: '小時前', day: '天前', week: '週前', month: '個月前', year: '年前' }
        : { second: '秒前', minute: '分钟前', hour: '小时前', day: '天前', week: '周前', month: '个月前', year: '年前' };
      return `${m[1]} ${unitMap[m[2].toLowerCase()]}`;
    }

    m = norm.match(/^Step\s+(\d+)\s+of\s+(\d+)$/i);
    if (m) return `第 ${m[1]} / ${m[2]} 步`;

    m = norm.match(/^Card\s+(\d+)\s+of\s+(\d+)$/i);
    if (m) return isTw ? `第 ${m[1]} / ${m[2]} 張卡片` : `第 ${m[1]} / ${m[2]} 张卡片`;

    m = norm.match(/^(\d+)\s+selected$/i);
    if (m) return isTw ? `已選 ${m[1]} 項` : `已选 ${m[1]} 项`;

    m = norm.match(/^(\d+)\s+(posts?|members?|steps?|unread)$/i);
    if (m) {
      const u = m[2].toLowerCase();
      if (u.startsWith('post')) return m[1] + (isTw ? ' 則訊息' : ' 条消息');
      if (u.startsWith('member')) return m[1] + (isTw ? ' 位成員' : ' 位成员');
      if (u.startsWith('step')) return `${m[1]} 步`;
      if (u === 'unread') return m[1] + (isTw ? ' 則未讀' : ' 条未读');
    }

    return null;
  }

  class LocalizationEngine {
    constructor(options = {}) {
      this.doc = options.document || (typeof document !== 'undefined' ? document : null);
      this.dictSc = options.dictSc || Object.create(null);
      this.dictTwDiff = options.dictTwDiff || Object.create(null);

      this.locale = options.locale || 'zh-CN'; // 'zh-CN' | 'zh-TW' | 'en'
      this.enabled = options.enabled !== undefined ? Boolean(options.enabled) : true;
      this.brandTitleMode = options.brandTitleMode || 'english'; // 'english' | 'translated'

      this.exactMap = new Map();
      this.lowerMap = new Map();
      this.dynamicCache = new Map();

      this.originalTextValues = new WeakMap();
      this.originalAttrValues = new WeakMap();
      this.trackedTextNodes = new Set();
      this.trackedAttrElements = new Set();

      this.observer = null;
      this.pendingNodes = new Set();
      this.flushScheduled = false;
      this.isApplying = false;
      this.stats = { translatedTextNodes: 0, translatedAttrElements: 0 };

      this.rebuildMaps();
    }

    setDictionaries(dictSc, dictTwDiff) {
      if (dictSc) this.dictSc = dictSc;
      if (dictTwDiff) this.dictTwDiff = dictTwDiff;
      this.rebuildMaps();
    }

    rebuildMaps() {
      this.exactMap.clear();
      this.lowerMap.clear();
      this.dynamicCache.clear();

      if (!this.enabled || this.locale === 'en') {
        return;
      }

      const isTw = this.locale === 'zh-TW';
      for (const [k, v] of Object.entries(this.dictSc)) {
        this.exactMap.set(k, v);
      }
      if (isTw && this.dictTwDiff) {
        for (const [k, v] of Object.entries(this.dictTwDiff)) {
          this.exactMap.set(k, v);
        }
      }

      if (this.brandTitleMode === 'english') {
        this.exactMap.delete('Antigravity');
      } else if (this.brandTitleMode === 'translated') {
        const curBrand = this.exactMap.get('Antigravity');
        if (!curBrand || curBrand === 'Antigravity') {
          this.exactMap.set('Antigravity', isTw ? '反重力智慧編程' : '反重力智能编程');
        }
      }

      for (const [k, v] of this.exactMap.entries()) {
        const lowerK = k.toLowerCase();
        if (LOWER_WORDS_EXCLUDE.has(lowerK) && k !== lowerK) {
          continue;
        }
        if (!this.lowerMap.has(lowerK)) {
          this.lowerMap.set(lowerK, v);
        }
      }
    }

    lookup(rawText) {
      if (!this.enabled || this.locale === 'en') return null;
      if (!rawText || typeof rawText !== 'string') return null;

      const norm = normalizeText(rawText);
      if (!norm || norm.length > 500 || !hasAsciiLetter(norm)) return null;

      if (this.exactMap.has(norm)) {
        return this.exactMap.get(norm);
      }

      const lower = norm.toLowerCase();
      if (this.lowerMap.has(lower)) {
        return this.lowerMap.get(lower);
      }

      if (this.dynamicCache.has(norm)) {
        return this.dynamicCache.get(norm);
      }

      const dyn = translateDynamicPattern(norm, this.locale === 'zh-TW');
      if (this.dynamicCache.size > 2000) {
        this.dynamicCache.clear();
      }
      this.dynamicCache.set(norm, dyn);
      return dyn;
    }

    isInsideThinkingBody(el) {
      let cur = el;
      const body = this.doc ? this.doc.body : null;
      const rootEl = this.doc ? this.doc.documentElement : null;
      while (cur && cur !== body && cur !== rootEl) {
        const prev = cur.previousElementSibling;
        if (
          cur.tagName === 'DIV' &&
          prev &&
          typeof prev.matches === 'function' &&
          prev.matches('[data-testid="thinking-collapsible-trigger"]')
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    // Hard isolation: neither this element nor any descendant should ever be translated
    isHardIsolated(el) {
      if (!el || el.nodeType !== 1) return true;
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.isContentEditable) return true;

      if (typeof el.closest === 'function') {
        if (el.closest('[contenteditable="true"], [contenteditable=""]')) return true;
        if (el.closest(HARD_ISOLATION_SELECTOR)) return true;
        if (this.isInsideThinkingBody(el)) return true;
      }

      return false;
    }

    shouldSkipElement(el) {
      if (this.isHardIsolated(el)) return true;

      // Inside chat prose, skip prose text/attrs unless inside an explicit UI control
      if (
        typeof el.closest === 'function' &&
        el.closest(CHAT_PROSE_SELECTOR) &&
        !el.closest(UI_CONTROL_SELECTOR)
      ) {
        return true;
      }

      return false;
    }

    pruneDisconnected(set) {
      if (set.size <= MAX_TRACKED_NODES) return;
      for (const item of set) {
        if (!item || !item.isConnected) {
          set.delete(item);
        }
      }
    }

    translateTextNode(node) {
      if (!node || node.nodeType !== 3) return false;
      const parent = node.parentElement;
      if (!parent || this.shouldSkipElement(parent)) return false;

      const curVal = node.nodeValue;
      if (!curVal || !curVal.trim()) return false;

      // Use stored original if already translated once, otherwise treat current as original
      const sourceText = this.originalTextValues.has(node)
        ? this.originalTextValues.get(node)
        : curVal;

      const translated = this.lookup(sourceText);
      if (!translated) return false;

      const finalVal = preservePadding(sourceText, translated);
      if (!this.originalTextValues.has(node)) {
        this.originalTextValues.set(node, sourceText);
      }

      this.trackedTextNodes.add(node);
      this.pruneDisconnected(this.trackedTextNodes);

      if (node.nodeValue !== finalVal) {
        this.isApplying = true;
        try {
          node.nodeValue = finalVal;
        } finally {
          this.isApplying = false;
        }
      }
      return true;
    }

    translateElementAttrs(el) {
      if (!el || el.nodeType !== 1 || this.shouldSkipElement(el)) return false;
      let changed = false;

      for (const attr of TRANSLATABLE_ATTRS) {
        if (!el.hasAttribute || !el.hasAttribute(attr)) continue;
        const curVal = el.getAttribute(attr);
        if (!curVal || !curVal.trim()) continue;

        let origMap = this.originalAttrValues.get(el);
        const sourceVal = origMap && origMap.has(attr) ? origMap.get(attr) : curVal;

        const translated = this.lookup(sourceVal);
        if (!translated) continue;

        if (!origMap) {
          origMap = new Map();
          this.originalAttrValues.set(el, origMap);
        }
        if (!origMap.has(attr)) {
          origMap.set(attr, sourceVal);
        }

        this.trackedAttrElements.add(el);
        this.pruneDisconnected(this.trackedAttrElements);

        if (curVal !== translated) {
          this.isApplying = true;
          try {
            el.setAttribute(attr, translated);
          } finally {
            this.isApplying = false;
          }
          changed = true;
        }
      }

      return changed;
    }

    translateSubtree(rootNode) {
      if (!this.enabled || this.locale === 'en' || !rootNode) return;

      if (rootNode.nodeType === 3) {
        this.translateTextNode(rootNode);
        this.updateStats();
        return;
      }

      if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9 && rootNode.nodeType !== 11) {
        return;
      }

      if (rootNode.nodeType === 1) {
        if (this.isHardIsolated(rootNode)) return;
        this.translateElementAttrs(rootNode);
      }

      const stack = [rootNode];
      while (stack.length > 0) {
        const current = stack.pop();
        const children = current.childNodes;
        if (!children || children.length === 0) continue;

        for (let i = children.length - 1; i >= 0; i--) {
          const child = children[i];
          if (child.nodeType === 3) {
            this.translateTextNode(child);
          } else if (child.nodeType === 1) {
            if (!this.isHardIsolated(child)) {
              this.translateElementAttrs(child);
              stack.push(child);
            }
          }
        }
      }

      this.updateStats();
    }

    restoreAll() {
      this.isApplying = true;
      try {
        for (const node of this.trackedTextNodes) {
          if (node && node.isConnected && this.originalTextValues.has(node)) {
            const orig = this.originalTextValues.get(node);
            if (node.nodeValue !== orig) {
              node.nodeValue = orig;
            }
          }
        }
        this.trackedTextNodes.clear();

        for (const el of this.trackedAttrElements) {
          if (el && el.isConnected && this.originalAttrValues.has(el)) {
            const origMap = this.originalAttrValues.get(el);
            for (const [attr, origVal] of origMap.entries()) {
              if (el.getAttribute(attr) !== origVal) {
                el.setAttribute(attr, origVal);
              }
            }
          }
        }
        this.trackedAttrElements.clear();
      } finally {
        this.isApplying = false;
      }
      this.updateStats();
    }

    updateStats() {
      let textCount = 0;
      for (const n of this.trackedTextNodes) {
        if (n && n.isConnected) textCount++;
      }
      let attrCount = 0;
      for (const el of this.trackedAttrElements) {
        if (el && el.isConnected) attrCount++;
      }
      this.stats = {
        translatedTextNodes: textCount,
        translatedAttrElements: attrCount,
        dictSize: this.exactMap.size,
        locale: this.locale,
        enabled: this.enabled,
        brandTitleMode: this.brandTitleMode
      };
    }

    applyConfig(nextConfig = {}) {
      const prevEnabled = this.enabled;
      const prevLocale = this.locale;
      const prevBrand = this.brandTitleMode;

      if (typeof nextConfig.enabled === 'boolean') {
        this.enabled = nextConfig.enabled;
      }
      if (nextConfig.locale) {
        this.locale = nextConfig.locale;
      }
      if (nextConfig.brandTitleMode) {
        this.brandTitleMode = nextConfig.brandTitleMode;
      }

      const changed =
        prevEnabled !== this.enabled ||
        prevLocale !== this.locale ||
        prevBrand !== this.brandTitleMode;

      if (!changed) return;

      this.restoreAll();
      this.rebuildMaps();

      if (this.enabled && this.locale !== 'en' && this.doc && this.doc.body) {
        this.translateSubtree(this.doc.body);
      } else {
        this.updateStats();
      }
    }

    scheduleFlush() {
      if (this.flushScheduled) return;
      this.flushScheduled = true;

      const run = () => {
        this.flushScheduled = false;
        if (!this.enabled || this.locale === 'en') {
          this.pendingNodes.clear();
          return;
        }
        const batch = Array.from(this.pendingNodes);
        this.pendingNodes.clear();
        for (const node of batch) {
          if (node && node.isConnected) {
            this.translateSubtree(node);
          }
        }
      };

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(run);
      } else {
        setTimeout(run, 16);
      }
    }

    startObserving(target) {
      const rootTarget = target || (this.doc && this.doc.body);
      if (!rootTarget) return;

      if (this.enabled && this.locale !== 'en') {
        this.translateSubtree(rootTarget);
      }

      if (typeof MutationObserver !== 'function') return;
      this.stopObserving();

      this.observer = new MutationObserver((mutations) => {
        if (this.isApplying || !this.enabled || this.locale === 'en') return;

        for (const m of mutations) {
          if (m.type === 'childList') {
            for (const added of m.addedNodes) {
              if (added.nodeType === 1 || added.nodeType === 3) {
                this.pendingNodes.add(added);
              }
            }
          } else if (m.type === 'characterData') {
            if (m.target && m.target.nodeType === 3) {
              // If the app itself replaced the text node value, clear stale original
              this.originalTextValues.delete(m.target);
              this.pendingNodes.add(m.target);
            }
          } else if (m.type === 'attributes') {
            if (m.target && m.target.nodeType === 1) {
              const origMap = this.originalAttrValues.get(m.target);
              if (origMap && m.attributeName) {
                origMap.delete(m.attributeName);
              }
              this.pendingNodes.add(m.target);
            }
          }
        }

        if (this.pendingNodes.size > 0) {
          this.scheduleFlush();
        }
      });

      this.observer.observe(rootTarget, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: TRANSLATABLE_ATTRS
      });
    }

    stopObserving() {
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
      this.pendingNodes.clear();
    }

    getStats() {
      this.updateStats();
      return { ...this.stats };
    }
  }

  return {
    LocalizationEngine,
    translateDynamicPattern,
    normalizeText
  };
});
