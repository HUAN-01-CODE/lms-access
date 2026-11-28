/**
 * Pre-extraction noise filter (Spec §6.1).
 * Strips:
 *  - Lines repeated across >50% of pages/slides (headers/footers)
 *  - Standalone page/slide numbers ("Page 4 of 20", "4 / 20", "- 12 -", "12")
 *  - Web URLs and non-content orphan artifacts
 */

const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
const PAGE_NUM_RE = /^(?:(?:page|slide|p\.)\s*)?\d+(?:\s*(?:of|\/|–|-)\s*\d+)?$/i;
const DASHED_NUM_RE = /^[-–—]\s*\d+\s*[-–—]$/;
const ARTIFACT_RE = /^(?:©\s*\d{4}.*|all rights reserved\.?)$/i;

export function normalizeLine(line) {
  return String(line || '').replace(/\s+/g, ' ').trim();
}

export function isNoiseLine(line) {
  const clean = normalizeLine(line).replace(URL_RE, '').trim();
  if (!clean) return true;
  if (PAGE_NUM_RE.test(clean) || DASHED_NUM_RE.test(clean) || ARTIFACT_RE.test(clean)) {
    return true;
  }
  // Drop pure punctuation/symbols or tiny 1-word lowercase fragments (< 4 chars)
  if (!/[a-zA-Z0-9]/.test(clean)) return true;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1 && clean.length < 4 && clean === clean.toLowerCase()) {
    return true;
  }
  return false;
}

/**
 * Computes normalized lowercase lines repeated across >50% of pages (when >= 3 pages).
 */
export function findRepeatedHeaderFooterLines(pagesLines) {
  const repeated = new Set();
  if (!pagesLines || pagesLines.length < 3) return repeated;

  const pageFreq = new Map();
  for (const lines of pagesLines) {
    const seenOnPage = new Set();
    for (const raw of lines || []) {
      const text = typeof raw === 'string' ? raw : raw?.text;
      const key = normalizeLine(text).toLowerCase();
      if (key && key.length <= 95 && !seenOnPage.has(key)) {
        seenOnPage.add(key);
        pageFreq.set(key, (pageFreq.get(key) || 0) + 1);
      }
    }
  }

  const threshold = pagesLines.length / 2;
  for (const [line, count] of pageFreq.entries()) {
    if (count > threshold) repeated.add(line);
  }
  return repeated;
}

/**
 * Accepts raw pages: [{ index, title?, section?, kind?: 'page'|'section'|'slide', lines?, blocks? }]
 * Returns cleaned pages with repeating headers/footers and noise stripped.
 */
export function cleanParsedPages(rawPages) {
  if (!rawPages?.length) return [];

  const repeatedLines = findRepeatedHeaderFooterLines(
    rawPages.map((p) => p.blocks || p.lines || [])
  );

  return rawPages.map((page) => {
    const isSlide = page.kind === 'slide' || /^Slide\b/i.test(page.section || '');
    const sourceItems = page.blocks || (page.lines || []).map((t) => ({ type: null, text: t }));

    const kept = [];
    for (const rawItem of sourceItems) {
      const rawText = typeof rawItem === 'string' ? rawItem : rawItem?.text;
      const explicitType = typeof rawItem === 'object' ? rawItem?.type : null;
      const clean = normalizeLine(rawText).replace(URL_RE, '').trim();
      if (!clean) continue;
      if (repeatedLines.has(clean.toLowerCase())) continue;
      if (isNoiseLine(clean)) continue;
      kept.push({ type: explicitType, text: clean });
    }

    const heading =
      normalizeLine(page.title) ||
      kept.find((item) => item.text.length >= 3 && item.text.length <= 95)?.text ||
      `Page ${page.index}`;

    const blocks = [];
    for (let i = 0; i < kept.length; i++) {
      const item = kept[i];
      if (item.text === heading && blocks.length === 0) continue;

      if (item.type === 'h3' || item.type === 'p') {
        blocks.push({ type: item.type, text: item.text });
        continue;
      }

      const nextItem = kept[i + 1];
      const isBullet = /^(?:[•●▪◦\-*]|\d+[.)])\s+/.test(item.text);
      const looksLikeSubheading =
        !isSlide &&
        !isBullet &&
        item.text.length >= 4 &&
        item.text.length <= 64 &&
        !/[.,;:!?]$/.test(item.text) &&
        item.text.split(/\s+/).length <= 8 &&
        Boolean(nextItem && nextItem.text.length > item.text.length);

      blocks.push({ type: looksLikeSubheading ? 'h3' : 'p', text: item.text });
    }

    if (!blocks.length) {
      blocks.push({
        type: 'p',
        text: kept[0]?.text || 'No readable text layer was detected on this page.',
      });
    }

    return {
      index: page.index,
      section: page.section || `Page ${page.index}`,
      heading,
      blocks,
    };
  });
}
