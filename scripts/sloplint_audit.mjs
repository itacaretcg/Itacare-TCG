#!/usr/bin/env node
/**
 * Sovereign Anti-Slop Audit Tool for Itacaré TCG
 * Inspired by Hallmark (Nutlope/hallmark) - 100% pure Node.js stdlib
 * Scans frontend components and styles for AI Slop patterns:
 * - Inefficient 'transition: all' / 'transition-all'
 * - Generic AI purple/indigo-blue gradient clichés
 * - Non-composited property animations (width/height/margin/padding)
 * - Emoji-only interactive elements without aria-labels
 * - Destructive layout band-aids (e.g. overflow-x: hidden on body)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', 'frontend', 'src');

const SLOP_RULES = [
  {
    id: 'TRANSITION_ALL',
    name: 'Unconstrained transition-all',
    regex: /(?:transition:\s*all\b|\btransition-all\b)/gi,
    severity: 'WARNING',
    message: 'Prefer explicit composited property transitions (transform, opacity) over transition-all.'
  },
  {
    id: 'AI_PURPLE_GRADIENT_CLICHE',
    name: 'Generic AI purple-blue gradient',
    regex: /(?:bg-gradient-to-[a-z]+\s+from-(?:purple|violet|indigo)-[0-9]+\s+to-blue-[0-9]+|linear-gradient\([^)]*(?:#6366f1|#8b5cf6|#a855f7|purple)[^)]*(?:#3b82f6|#60a5fa|blue)[^)]*\))/gi,
    severity: 'WARNING',
    message: 'Hallmark Floor rule: generic purple-blue gradients signal uncurated AI-generated UI slop.'
  },
  {
    id: 'LAYOUT_ANIMATION',
    name: 'Layout-triggering animation/transition',
    regex: /transition:\s*(?:width|height|top|left|right|bottom|margin|padding)\b/gi,
    severity: 'ERROR',
    message: 'Transitions on layout properties cause expensive layout recalculations and jank. Use transform/scale/translate.'
  },
  {
    id: 'OVERFLOW_X_BODY_BANDAGE',
    name: 'Body overflow-x bandage',
    regex: /(?:body|html)[^{]*\{[^}]*overflow-x:\s*hidden/gi,
    severity: 'WARNING',
    message: 'Hiding body horizontal overflow masks broken container sizing instead of fixing the root layout cause.'
  },
  {
    id: 'EMOJI_BUTTON_NO_LABEL',
    name: 'Emoji-only button without accessibility',
    regex: /<button[^>]*>[\s\n]*([\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}])[\s\n]*<\/button>/gu,
    severity: 'WARNING',
    message: 'Interactive button contains only an emoji without aria-label or accessible text.'
  }
];

function scanDirectory(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist' && !entry.name.startsWith('.')) {
        scanDirectory(fullPath, fileList);
      }
    } else if (/\.(tsx|jsx|ts|js|css)$/.test(entry.name)) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

function runAudit() {
  console.log(`[HALLMARK-AUDIT] Scanning ${ROOT_DIR} for AI slop patterns...`);
  const files = scanDirectory(ROOT_DIR);
  const findings = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const relativePath = path.relative(path.resolve(__dirname, '..'), file);

    for (const rule of SLOP_RULES) {
      let match;
      rule.regex.lastIndex = 0;
      while ((match = rule.regex.exec(content)) !== null) {
        const line = content.substring(0, match.index).split('\n').length;
        findings.push({
          file: relativePath,
          line,
          ruleId: rule.id,
          severity: rule.severity,
          message: rule.message,
          match: match[0].slice(0, 40)
        });
        if (!rule.regex.global) break;
      }
    }
  }

  console.log(`[HALLMARK-AUDIT] Checked ${files.length} files.`);
  if (findings.length === 0) {
    console.log('[HALLMARK-AUDIT] [OK] Zero AI slop patterns detected! Frontend adheres to Hallmark standards.');
    return 0;
  }

  console.log(`[HALLMARK-AUDIT] Found ${findings.length} potential AI slop issues:`);
  for (const f of findings) {
    const icon = f.severity === 'ERROR' ? '[ERROR]' : '[WARN]';
    console.log(`  ${icon} [${f.ruleId}] ${f.file}:${f.line} -> ${f.message}`);
  }

  const errors = findings.filter(f => f.severity === 'ERROR');
  return errors.length > 0 ? 1 : 0;
}

const exitCode = runAudit();
process.exit(exitCode);
