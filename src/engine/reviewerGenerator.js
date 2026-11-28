const STOPWORDS = new Set([
  'the', 'is', 'in', 'of', 'to', 'a', 'an', 'and', 'or', 'for', 'with', 'on', 'by',
  'that', 'this', 'it', 'as', 'at', 'from', 'are', 'be', 'which', 'its', 'when', 'if',
]);

const ABBREVIATIONS = new Set([
  'e.g.', 'i.e.', 'etc.', 'vs.', 'prof.', 'dr.', 'mr.', 'ms.', 'fig.', 'eq.', 'p.', 'pp.', 'no.', 'ch.', 'sec.',
]);

const META_TERM_RE =
  /^(?:note|notes|example|for example|summary|conclusion|figure\s*\d*|fig\s*\d*|table\s*\d*|step\s*\d*|chapter\s*\d*|section\s*\d*|module\s*\d*|page\s*\d*|slide\s*\d*|source|reference|references|objective|objectives|overview|tip|warning|question\s*\d*|answer|exercise\s*\d*)$/i;

const LEADING_BULLET_RE = /^(?:[•●▪◦\-*]|\d+[.)]|\([a-z0-9]+\))\s+/i;

const DEFINITION_PATTERNS = [
  /^([A-Z][A-Za-z0-9'&/() -]{1,44}?)\s*:\s+(.{12,260})$/,
  /^([A-Z][A-Za-z0-9'&/() -]{1,44}?)\s+(?:is\s+defined\s+as|refers\s+to|is\s+the\s+process\s+of|means)\s+(.{12,260})$/i,
  /^([A-Z][A-Za-z0-9'&/() -]{1,44}?)\s+(?:[–—]|-\s+)\s*(.{12,260})$/,
];

const KEY_SIGNAL_RE =
  /\b(?:defined as|refers to|ensures|prevents|allows|causes|consists of|divides|maps|schedules|requires|guarantees)\b|:/i;

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

/**
 * Splits prose into complete sentences without breaking on dotfiles (.env, AGENTS.md),
 * decimals (2.5), or common academic abbreviations (e.g., i.e., Prof., Fig., p.).
 */
export function splitSentences(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const sentences = [];
  let start = 0;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    const next = normalized[i + 1];
    if (next && !/\s|[)"'\]”]/.test(next)) continue;

    let end = i;
    while (normalized[end + 1] && /[)"'\]”]/.test(normalized[end + 1])) end++;

    const after = normalized[end + 1];
    if (after && after !== ' ') continue;

    const beforeSlice = normalized.slice(start, i + 1);
    const lastToken = beforeSlice.split(/\s+/).pop()?.toLowerCase().replace(/^[("'\[]+/, '') || '';
    if (ch === '.' && (lastToken === '.' || ABBREVIATIONS.has(lastToken))) continue;

    const nextStart = normalized[end + 2];
    if (nextStart && !/[A-Z0-9("'“\[•●▪\-]/.test(nextStart)) continue;

    const candidate = normalized.slice(start, end + 1).trim();
    if (candidate) sentences.push(candidate);
    start = end + 2;
    i = end + 1;
  }

  const tail = normalized.slice(start).trim();
  if (tail) sentences.push(tail);
  return sentences;
}

/**
 * Extracts clean, start-anchored (Term, Definition) pairs from a paragraph or bullet line.
 * Shared between Glossary and Flashcard extractors so e.g./decimals never truncate definitions.
 */
export function extractDefinitionsFromBlock(blockText) {
  const results = [];
  for (const rawSentence of splitSentences(blockText)) {
    const clean = rawSentence.replace(LEADING_BULLET_RE, '').trim();
    if (clean.length < 15) continue;

    for (const pattern of DEFINITION_PATTERNS) {
      const m = pattern.exec(clean);
      if (!m) continue;
      const term = m[1].trim();
      const rawDef = m[2].trim().replace(/[.]+$/, '').trim();
      const wordCount = term.split(/\s+/).length;

      if (
        term.length < 2 ||
        wordCount > 6 ||
        META_TERM_RE.test(term) ||
        rawDef.length < 10 ||
        /^https?:\/\//i.test(rawDef)
      ) {
        continue;
      }

      results.push({
        term,
        definition: `${rawDef}.`,
        anchor: rawSentence.slice(0, 64),
      });
      break;
    }
  }
  return results;
}

/**
 * Deterministic client-side TF-IDF extractive reviewer generator (Spec §6.2).
 * Extracts sentences per block so inline highlights always match single blocks,
 * and restores natural reading order within each page.
 */
export function generateExtractiveReviewer(module) {
  const isSlideDeck = module?.file_type === 'pptx';
  const minWords = isSlideDeck ? 4 : 5;
  const sentences = [];
  let order = 0;

  for (const page of module?.pages || []) {
    for (const block of page.blocks || []) {
      if (block.type !== 'p') continue;
      for (const raw of splitSentences(block.text)) {
        const clean = raw.replace(LEADING_BULLET_RE, '').trim();
        const wordCount = clean.split(/\s+/).filter(Boolean).length;
        if (wordCount >= minWords) {
          sentences.push({
            order: order++,
            page_number: page.index,
            text: clean,
            anchor: raw.slice(0, 64),
            wordCount,
            tokens: tokenize(clean),
          });
        }
      }
    }
  }

  const df = new Map();
  for (const s of sentences) {
    for (const t of new Set(s.tokens)) {
      df.set(t, (df.get(t) || 0) + 1);
    }
  }

  const docCount = Math.max(sentences.length, 1);
  const scored = sentences.map((s) => {
    const tf = new Map();
    for (const t of s.tokens) tf.set(t, (tf.get(t) || 0) + 1);
    let score = 0;
    for (const [term, count] of tf.entries()) {
      const idf = Math.log((docCount + 1) / ((df.get(term) || 1) + 1)) + 1;
      score += (count / Math.max(s.tokens.length, 1)) * idf;
    }
    if (KEY_SIGNAL_RE.test(s.text)) score *= 1.18;
    if (s.wordCount > 45) score *= 0.85;
    return { ...s, score };
  });

  const byPage = new Map();
  for (const item of scored) {
    const list = byPage.get(item.page_number) || [];
    list.push(item);
    byPage.set(item.page_number, list);
  }

  const results = [];
  let seq = 1;
  for (const [pageNumber, list] of byPage.entries()) {
    const topForPage = [...list]
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .sort((a, b) => a.order - b.order);

    topForPage.forEach((entry, idx) => {
      results.push({
        id: `rev-gen-${module.id}-${pageNumber}-${seq++}`,
        module_id: module.id,
        page_number: pageNumber,
        kind: 'reviewer',
        label: `Reviewer · Key point ${idx + 1}`,
        anchor: entry.anchor,
        text: entry.text,
      });
    });
  }

  return results;
}

/**
 * Deterministic Glossary Extractor (Spec §6.2): builds Term — Definition entries per module.
 */
export function extractModuleGlossary(module) {
  const seen = new Set();
  const entries = [];

  for (const page of module?.pages || []) {
    for (const block of page.blocks || []) {
      if (block.type !== 'p') continue;
      for (const def of extractDefinitionsFromBlock(block.text)) {
        const key = def.term.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
          term: def.term,
          definition: def.definition,
          page_number: page.index,
        });
      }
    }
  }

  return entries;
}
