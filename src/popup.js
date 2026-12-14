'use strict';

const DEFAULT_CONFIG = {
  enabled: true,
  locale: 'zh-CN',
  brandTitleMode: 'english'
};

const toggleEnabled = document.getElementById('toggle-enabled');
const toggleBrandEnglish = document.getElementById('toggle-brand-english');
const segButtons = Array.from(document.querySelectorAll('.seg-btn'));
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const statsGrid = document.getElementById('stats-grid');
const statNodes = document.getElementById('stat-nodes');
const statAttrs = document.getElementById('stat-attrs');
const btnRescan = document.getElementById('btn-rescan');

let activeTabId = null;

function renderConfig(cfg) {
  toggleEnabled.checked = Boolean(cfg.enabled);
  toggleBrandEnglish.checked = cfg.brandTitleMode !== 'translated';
  for (const btn of segButtons) {
    btn.classList.toggle('active', btn.dataset.locale === cfg.locale);
  }
}

function renderStats(stats) {
  if (!stats) return;
  statsGrid.hidden = false;
  statNodes.textContent = String(stats.translatedTextNodes || 0);
  statAttrs.textContent = String(stats.translatedAttrElements || 0);
  if (stats.enabled && stats.locale !== 'en') {
    statusDot.className = 'status-dot active';
    statusText.textContent = `已生效（词库 ${stats.dictSize || 0} 条）`;
  } else {
    statusDot.className = 'status-dot inactive';
    statusText.textContent = '已暂停汉化（显示官方原版英文）';
  }
}

async function queryActiveTabStats() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || !/^https:\/\/([^/]+\.)?antigravity\.google\.com\//i.test(tab.url)) {
      statusDot.className = 'status-dot';
      statusText.textContent = '请在 antigravity.google.com 页面使用';
      statsGrid.hidden = true;
      btnRescan.disabled = true;
      return;
    }

    activeTabId = tab.id;
    btnRescan.disabled = false;

    chrome.tabs.sendMessage(activeTabId, { type: 'AG_I18N_GET_STATS' }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.ok) {
        statusDot.className = 'status-dot inactive';
        statusText.textContent = '页面尚未加载插件，刷新页面后即可生效';
        statsGrid.hidden = true;
        return;
      }
      renderStats(resp.stats);
    });
  } catch (_) {
    statusText.textContent = '无法读取当前标签页状态';
  }
}

async function updateConfig(partial) {
  await chrome.storage.sync.set(partial);
  setTimeout(queryActiveTabStats, 120);
}

toggleEnabled.addEventListener('change', () => {
  updateConfig({ enabled: toggleEnabled.checked });
});

toggleBrandEnglish.addEventListener('change', () => {
  updateConfig({ brandTitleMode: toggleBrandEnglish.checked ? 'english' : 'translated' });
});

for (const btn of segButtons) {
  btn.addEventListener('click', () => {
    const locale = btn.dataset.locale;
    for (const b of segButtons) b.classList.toggle('active', b === btn);
    updateConfig({ locale });
  });
}

btnRescan.addEventListener('click', () => {
  if (!activeTabId) return;
  chrome.tabs.sendMessage(activeTabId, { type: 'AG_I18N_RESCAN' }, (resp) => {
    if (!chrome.runtime.lastError && resp && resp.ok) {
      renderStats(resp.stats);
    }
  });
});

(async function init() {
  const stored = await chrome.storage.sync.get(DEFAULT_CONFIG);
  renderConfig({ ...DEFAULT_CONFIG, ...stored });
  await queryActiveTabStats();
})();
