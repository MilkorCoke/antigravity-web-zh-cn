#!/usr/bin/env node
'use strict';

/**
 * Merges two MIT-licensed upstream dictionaries with web-specific additions:
 *   1. antigravity-cn-community/Antigravity-Chinese-Localization (secondary base)
 *   2. qqxpee/antigravity2-cn (primary base for both zh-CN and zh-TW)
 *   3. dicts/web_extra_sc.json & dicts/web_extra_tw.json (web-specific overrides)
 *
 * Outputs compact runtime JSON bundles:
 *   - dicts/dict_sc.json       (Simplified Chinese full dictionary)
 *   - dicts/dict_tw_diff.json  (Traditional Chinese delta over dict_sc.json)
 *
 * Usage:
 *   node scripts/build-dicts.js [qqxpee_repo_dir] [community_repo_dir]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DICTS_DIR = path.join(ROOT, 'dicts');
const QQXPEE_DIR = process.argv[2] || '/tmp/antigravity2-cn';
const COMMUNITY_DIR = process.argv[3] || '/tmp/ag-cn-community';

const QQXPEE_FILES = [
  'common.json',
  'menu_nav.json',
  'page_agents.json',
  'page_main.json',
  'page_mcp_knowledge.json',
  'page_settings.json'
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function addEntries(target, entries) {
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    const trimmedK = k.trim();
    if (!trimmedK || trimmedK === v.trim()) continue; // skip empty or identity no-op entries
    target[k] = v;
  }
}

function loadCommunityDict(communityDir) {
  const dictPath = path.join(communityDir, 'src', 'dictionary.js');
  if (!fs.existsSync(dictPath)) {
    console.warn(`[warn] Community dictionary not found (skipping): ${dictPath}`);
    return Object.create(null);
  }
  const mod = require(dictPath);
  const raw = mod.dictionary || mod.DICTIONARY || mod;
  const result = Object.create(null);
  addEntries(result, Array.isArray(raw) ? raw : Object.entries(raw));
  return result;
}

function loadQqxpeeDir(dir, files) {
  const merged = Object.create(null);
  for (const name of files) {
    const fullPath = path.join(dir, name);
    if (!fs.existsSync(fullPath)) {
      console.warn(`[warn] Missing upstream file: ${fullPath}`);
      continue;
    }
    addEntries(merged, Object.entries(readJson(fullPath)));
  }
  return merged;
}

function main() {
  const upstreamScDir = path.join(QQXPEE_DIR, 'dicts');
  const upstreamTwDir = path.join(QQXPEE_DIR, 'dicts_tw');

  if (!fs.existsSync(upstreamScDir)) {
    console.error(`[error] Upstream dictionary directory not found: ${upstreamScDir}`);
    process.exit(1);
  }

  // Layer 1: antigravity-cn-community (fills 2,200+ missing UI strings)
  const communitySc = loadCommunityDict(COMMUNITY_DIR);

  // Layer 2: qqxpee/antigravity2-cn (primary SC & TW)
  const qqxpeeSc = loadQqxpeeDir(upstreamScDir, QQXPEE_FILES);
  const qqxpeeTw = loadQqxpeeDir(upstreamTwDir, QQXPEE_FILES);

  // Layer 3: web-specific additions
  const extraSc = readJson(path.join(DICTS_DIR, 'web_extra_sc.json'));
  const extraTw = readJson(path.join(DICTS_DIR, 'web_extra_tw.json'));

  const scMap = Object.create(null);
  addEntries(scMap, Object.entries(communitySc));
  addEntries(scMap, Object.entries(qqxpeeSc));
  addEntries(scMap, Object.entries(extraSc));

  const twMap = Object.create(null);
  addEntries(twMap, Object.entries(communitySc));
  addEntries(twMap, Object.entries(qqxpeeTw));
  addEntries(twMap, Object.entries(extraTw));

  const twDiff = Object.create(null);
  for (const [k, v] of Object.entries(twMap)) {
    if (scMap[k] !== v) {
      twDiff[k] = v;
    }
  }

  const scOut = path.join(DICTS_DIR, 'dict_sc.json');
  const twOut = path.join(DICTS_DIR, 'dict_tw_diff.json');

  fs.writeFileSync(scOut, JSON.stringify(scMap), 'utf8');
  fs.writeFileSync(twOut, JSON.stringify(twDiff), 'utf8');

  const scCount = Object.keys(scMap).length;
  const twDiffCount = Object.keys(twDiff).length;
  const scKB = (fs.statSync(scOut).size / 1024).toFixed(1);
  const twKB = (fs.statSync(twOut).size / 1024).toFixed(1);

  console.log(`[ok] Community entries loaded: ${Object.keys(communitySc).length}`);
  console.log(`[ok] qqxpee SC entries loaded: ${Object.keys(qqxpeeSc).length}`);
  console.log(`[ok] dict_sc.json:      ${scCount} merged entries (${scKB} KB)`);
  console.log(`[ok] dict_tw_diff.json: ${twDiffCount} diff entries (${twKB} KB)`);
}

main();
