import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_LIMIT,
  checkRateLimit,
  clearRateLimit,
  hashPassword,
  recordRateLimitHit,
  resetAllRateLimits,
  scorePasswordStrength,
} from './rateLimiter.js';
import {
  formatAnkiTsv,
  formatClipboardTsv,
  formatGizmoCsv,
} from './cardExport.js';
import {
  deriveCustomPalette,
  PALETTE_PRESETS,
  resolvePaletteTokens,
} from './paletteUtils.js';

function contrastWithWhite(hex) {
  const n = [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2];
  return 1.05 / (lum + 0.05);
}

test('rateLimiter enforces sliding window, exponential lockout, and clear', () => {
  resetAllRateLimits();
  const base = 1_000_000;
  const key = 'auth:maya@campus.edu';

  for (let i = 0; i < AUTH_LIMIT.maxAttempts - 1; i++) {
    const res = recordRateLimitHit(key, AUTH_LIMIT, base + i * 1000);
    assert.equal(res.allowed, true);
    assert.equal(res.remaining, AUTH_LIMIT.maxAttempts - 1 - i);
  }

  const locked = recordRateLimitHit(key, AUTH_LIMIT, base + 5000);
  assert.equal(locked.allowed, false);
  assert.ok(locked.retryAfterSec >= 59);

  const blocked = checkRateLimit(key, AUTH_LIMIT, base + 10_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);

  clearRateLimit(key);
  const reset = checkRateLimit(key, AUTH_LIMIT, base + 10_000);
  assert.equal(reset.allowed, true);
  assert.equal(reset.remaining, AUTH_LIMIT.maxAttempts);
});

test('hashPassword is deterministic and scorePasswordStrength classifies correctly', async () => {
  const h1 = await hashPassword('Maya@Campus.edu ', 'Secret123!');
  const h2 = await hashPassword('maya@campus.edu', 'Secret123!');
  assert.equal(h1, h2);
  assert.ok(h1.length >= 16);

  assert.equal(scorePasswordStrength('short').score, 0);
  assert.equal(scorePasswordStrength('abcdefgh').score, 1);
  assert.equal(scorePasswordStrength('Abcdefgh').score, 2);
  assert.equal(scorePasswordStrength('Abcdefg1!').score, 3);
});

test('cardExport formats Anki TSV, Gizmo CSV, and clipboard TSV safely', () => {
  const cards = [
    { front: 'FCFS\tScheduling', back: 'First-come\nfirst-served', page_number: 7 },
    { front: '=SUM(A1:A2)', back: '+Formula test', page_number: null },
  ];

  const anki = formatAnkiTsv(cards, { deckName: 'CS 301\tOS', includePage: true });
  assert.match(anki, /^#separator:tab\n#html:false\n#deck:CS 301 OS\n#tags column:3\n/);
  assert.match(anki, /FCFS Scheduling\tFirst-come first-served \(p\. 7\)\taccess-plus page-7/);
  assert.match(anki, / =SUM\(A1:A2\)\t \+Formula test\taccess-plus/);

  const csv = formatGizmoCsv(cards, { includePage: true });
  assert.ok(csv.startsWith('\uFEFF"Front","Back"\r\n'));
  assert.match(csv, /"FCFS Scheduling","First-come first-served \(p\. 7\)"/);
  assert.match(csv, /" =SUM\(A1:A2\)"," \+Formula test"/);

  const clip = formatClipboardTsv(cards, { includePage: false });
  assert.equal(clip, 'FCFS Scheduling\tFirst-come first-served\n =SUM(A1:A2)\t +Formula test');
});

test('paletteUtils resolves presets and clamps light custom colors to WCAG AA white contrast', () => {
  assert.equal(resolvePaletteTokens({ presetId: 'pine' }).navy, PALETTE_PRESETS.pine.navy);

  const fromYellow = deriveCustomPalette('#FFE45C');
  assert.ok(contrastWithWhite(fromYellow.navy) >= 4.5);

  const fromSky = deriveCustomPalette('#88CCFF');
  assert.ok(contrastWithWhite(fromSky.navy) >= 4.5);

  const invalid = deriveCustomPalette('not-a-hex');
  assert.equal(invalid.navy, PALETTE_PRESETS.ink.navy);
});
