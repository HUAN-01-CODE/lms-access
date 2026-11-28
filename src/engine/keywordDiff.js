const STOPWORDS = new Set([
  'the', 'is', 'in', 'of', 'to', 'a', 'an', 'and', 'or', 'for', 'with', 'on', 'by',
  'that', 'this', 'it', 'as', 'at', 'from', 'are', 'be', 'which', 'its', 'when', 'if',
  'into', 'one', 'via', 'can', 'has', 'have', 'was', 'were', 'not', 'but', 'all', 'any',
  'each', 'more', 'most', 'other', 'some', 'such', 'than', 'too', 'very', 'will', 'would',
  'do', 'go', 'me', 'my', 'no', 'so', 'up', 'us', 'we', 'am', 'he', 'hi', 'oh', 'ok',
  'during', 'while', 'between', 'through', 'before', 'after', 'under', 'over', 'within',
  'without', 'across', 'where', 'their', 'there', 'these', 'those', 'about', 'being',
  'been', 'also', 'only', 'both', 'same', 'then', 'them', 'they', 'what', 'who', 'how',
]);

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/**
 * Lightweight suffix stemmer so morphological variants ("process" vs "processes",
 * "schedule" vs "scheduling") count as recalled concepts.
 */
export function stemWord(word) {
  const w = String(word || '').toLowerCase();
  if (w.length <= 3) return w;
  if (w.length === 4) {
    return w.endsWith('s') && !/(?:ss|us|is|os)$/.test(w) ? w.slice(0, -1) : w;
  }
  if (w.endsWith('ies') && w.length > 5) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ing') && w.length >= 6) return w.slice(0, -3).replace(/(.)\1$/, '$1');
  if (w.endsWith('tions') && w.length >= 8) return w.slice(0, -4);
  if (w.endsWith('tion') && w.length >= 7) return w.slice(0, -3);
  if (w.endsWith('ed') && w.length >= 6) return w.slice(0, -2);
  if (w.endsWith('es') && w.length >= 6) {
    const base = w.slice(0, -2);
    // Keep silent-e stems consistent ("frames" -> "fram", matching "frame" -> "fram")
    return /(?:sh|ch|x|z|ss)$/.test(base) ? base : w.slice(0, -1).replace(/e$/, '');
  }
  if (w.endsWith('s') && !/(?:ss|us|is)$/.test(w) && w.length >= 5) return w.slice(0, -1);
  if (w.endsWith('e') && w.length >= 5) return w.slice(0, -1);
  return w;
}

export function extractKeywords(text) {
  const seen = new Set();
  const out = [];
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  for (const raw of cleaned.split(/\s+/)) {
    // Keep >=2-char technical terms/acronyms (os, vm, ip, io, db) while excluding 2-letter stopwords
    if (raw.length >= 2 && !STOPWORDS.has(raw) && !/^\d+$/.test(raw) && !seen.has(raw)) {
      seen.add(raw);
      out.push(raw);
    }
  }
  return out;
}

function tokensMatch(suppliedWord, targetKeyword) {
  if (suppliedWord === targetKeyword) return true;
  const stemA = stemWord(suppliedWord);
  const stemB = stemWord(targetKeyword);
  if (stemA.length >= 3 && stemA === stemB) return true;
  const maxDist = targetKeyword.length >= 8 ? 2 : targetKeyword.length > 4 ? 1 : 0;
  return maxDist > 0 && levenshtein(suppliedWord, targetKeyword) <= maxDist;
}

/**
 * Deterministic Active Recall Keyword Checker with stemming and typo tolerance.
 */
export function evaluateBlurt(answer, targetText) {
  const expected = extractKeywords(targetText);
  const supplied = extractKeywords(answer);
  if (!expected.length) {
    return { score: 100, matched: [], missing: [] };
  }

  const matched = [];
  const missing = [];
  for (const kw of expected) {
    if (supplied.some((w) => tokensMatch(w, kw))) {
      matched.push(kw);
    } else {
      missing.push(kw);
    }
  }

  return {
    score: Math.round((matched.length / expected.length) * 100),
    matched,
    missing,
  };
}
