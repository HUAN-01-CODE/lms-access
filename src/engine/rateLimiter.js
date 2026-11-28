const STORAGE_KEY = 'access_plus_rate_limits_v1';
const memoryStore = new Map();

export const AUTH_LIMIT = {
  maxAttempts: 5,
  windowMs: 5 * 60_000,
  baseLockoutMs: 60_000,
};

export const SIGNUP_LIMIT = {
  maxAttempts: 3,
  windowMs: 10 * 60_000,
  baseLockoutMs: 120_000,
};

export const POST_LIMIT = {
  maxAttempts: 6,
  windowMs: 60_000,
  baseLockoutMs: 30_000,
};

function hasLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function readAllBuckets() {
  if (!hasLocalStorage()) {
    return Object.fromEntries(memoryStore.entries());
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllBuckets(buckets) {
  if (!hasLocalStorage()) {
    memoryStore.clear();
    for (const [k, v] of Object.entries(buckets)) {
      memoryStore.set(k, v);
    }
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buckets));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
}

function normalizeBucket(bucket, windowMs, nowMs) {
  const lockedUntil = Number(bucket?.lockedUntil) || 0;
  const strikes = Number(bucket?.strikes) || 0;
  const rawHits = Array.isArray(bucket?.hits) ? bucket.hits : [];
  const hits = rawHits.filter((ts) => typeof ts === 'number' && nowMs - ts < windowMs);
  return { hits, strikes, lockedUntil };
}

/**
 * Checks whether a rate-limit bucket is currently allowed without recording a hit.
 */
export function checkRateLimit(key, policy, nowMs = Date.now()) {
  const buckets = readAllBuckets();
  const state = normalizeBucket(buckets[key], policy.windowMs, nowMs);

  if (state.lockedUntil > nowMs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((state.lockedUntil - nowMs) / 1000)),
      remaining: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, policy.maxAttempts - state.hits.length),
  };
}

/**
 * Records an attempt against a sliding window and triggers exponential lockout on threshold breach.
 */
export function recordRateLimitHit(key, policy, nowMs = Date.now()) {
  const buckets = readAllBuckets();
  const state = normalizeBucket(buckets[key], policy.windowMs, nowMs);

  if (state.lockedUntil > nowMs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((state.lockedUntil - nowMs) / 1000)),
      remaining: 0,
    };
  }

  state.hits.push(nowMs);
  if (state.hits.length > policy.maxAttempts + 2) {
    state.hits = state.hits.slice(-(policy.maxAttempts + 2));
  }

  if (state.hits.length >= policy.maxAttempts) {
    state.strikes += 1;
    const lockoutMs = Math.min(15 * 60_000, policy.baseLockoutMs * 2 ** (state.strikes - 1));
    state.lockedUntil = nowMs + lockoutMs;
    state.hits = [];
    buckets[key] = state;
    writeAllBuckets(buckets);
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil(lockoutMs / 1000)),
      remaining: 0,
    };
  }

  buckets[key] = state;
  writeAllBuckets(buckets);
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, policy.maxAttempts - state.hits.length),
  };
}

export function clearRateLimit(key) {
  const buckets = readAllBuckets();
  if (!(key in buckets)) return;
  delete buckets[key];
  writeAllBuckets(buckets);
}

export function resetAllRateLimits() {
  memoryStore.clear();
  if (hasLocalStorage()) {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Computes a deterministic salted SHA-256 hex digest for local preview account verification.
 */
export async function hashPassword(email, password) {
  const input = `${String(email || '').trim().toLowerCase()}::${String(password || '')}`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(input);
    const digest = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a mix only if Web Crypto SubtleCrypto is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function scorePasswordStrength(password) {
  const pw = String(password || '');
  if (pw.length < 8) {
    return { score: 0, label: 'Too short' };
  }
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pw);
  const mixedCase = hasLower && hasUpper;

  let score = 1;
  if (mixedCase || pw.length >= 12) score += 1;
  if ((hasDigit && hasSymbol) || (hasDigit && mixedCase)) score += 1;

  const labels = ['Too short', 'Weak', 'Fair', 'Strong'];
  return { score, label: labels[score] };
}
