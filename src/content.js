'use strict';

(async function bootstrapAntigravityWebI18n() {
  if (window.__agWebI18nBootstrapped) return;
  window.__agWebI18nBootstrapped = true;

  const DEFAULT_CONFIG = {
    enabled: true,
    locale: 'zh-CN', // 'zh-CN' | 'zh-TW' | 'en'
    brandTitleMode: 'english' // 'english' | 'translated'
  };

  let dictSc = null;
  let dictTwDiff = null;

  async function fetchJson(relPath) {
    const url = chrome.runtime.getURL(relPath);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load ${relPath}: HTTP ${res.status}`);
    }
    return res.json();
  }

  async function ensureDictsForLocale(locale) {
    if (locale === 'en') return;
    if (!dictSc) {
      dictSc = await fetchJson('dicts/dict_sc.json');
    }
    if (locale === 'zh-TW' && !dictTwDiff) {
      dictTwDiff = await fetchJson('dicts/dict_tw_diff.json');
    }
  }

  async function readConfig() {
    try {
      const stored = await chrome.storage.sync.get(DEFAULT_CONFIG);
      return { ...DEFAULT_CONFIG, ...stored };
    } catch (_) {
      return { ...DEFAULT_CONFIG };
    }
  }

  const config = await readConfig();
  try {
    await ensureDictsForLocale(config.locale);
  } catch (err) {
    console.error('[Antigravity Web 汉化] 词库加载失败:', err);
    return;
  }

  const { LocalizationEngine } = window.AntigravityWebI18n;
  const engine = new LocalizationEngine({
    document,
    dictSc: dictSc || {},
    dictTwDiff: dictTwDiff || {},
    enabled: config.enabled,
    locale: config.locale,
    brandTitleMode: config.brandTitleMode
  });

  function startWhenReady() {
    if (document.body) {
      engine.startObserving(document.body);
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.body) engine.startObserving(document.body);
      }, { once: true });
    }
  }

  startWhenReady();

  // React to config updates from popup or other tabs in real time
  chrome.storage.onChanged.addListener(async (changes, areaName) => {
    if (areaName !== 'sync') return;
    const next = {};
    if (changes.enabled) next.enabled = changes.enabled.newValue;
    if (changes.locale) next.locale = changes.locale.newValue;
    if (changes.brandTitleMode) next.brandTitleMode = changes.brandTitleMode.newValue;

    if (next.locale === 'zh-TW' || (next.locale === 'zh-CN' && !dictSc)) {
      try {
        await ensureDictsForLocale(next.locale);
        engine.setDictionaries(dictSc, dictTwDiff);
      } catch (err) {
        console.error('[Antigravity Web 汉化] 切换语言加载词库失败:', err);
      }
    }
    engine.applyConfig(next);
  });

  // Handle direct popup requests (e.g., live stats or force rescan)
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === 'AG_I18N_GET_STATS') {
      sendResponse({ ok: true, stats: engine.getStats() });
      return;
    }

    if (message.type === 'AG_I18N_RESCAN') {
      if (document.body) {
        engine.translateSubtree(document.body);
      }
      sendResponse({ ok: true, stats: engine.getStats() });
      return;
    }
  });
})();
