import { Index } from 'flexsearch';

/**
 * Builds an in-memory FlexSearch index over a module's cleaned pages (Spec §6.6).
 */
export function buildModuleSearchIndex(module) {
  const index = new Index({ tokenize: 'forward', resolution: 5 });
  const pageMap = new Map();

  for (const page of module?.pages || []) {
    const fullText = [page.heading, ...page.blocks.map((b) => b.text)].filter(Boolean).join(' ');
    index.add(page.index, fullText);
    pageMap.set(page.index, {
      page: page.index,
      section: page.section,
      heading: page.heading,
      fullText,
      lowerText: fullText.toLowerCase(),
    });
  }

  return { index, pageMap };
}

export function searchModulePages(searchHandle, query) {
  const q = String(query || '').trim();
  if (!q || !searchHandle) return [];

  const lowerQ = q.toLowerCase();
  const terms = lowerQ.split(/\s+/).filter(Boolean);

  let matchedIds = searchHandle.index.search(q, 12);

  // Multi-word fallback: rank pages by how many individual query tokens match
  if (!matchedIds.length && terms.length > 1) {
    const hitCounts = new Map();
    for (const term of terms) {
      for (const id of searchHandle.index.search(term, 20)) {
        hitCounts.set(id, (hitCounts.get(id) || 0) + 1);
      }
    }
    matchedIds = [...hitCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, 12)
      .map(([id]) => id);
  }

  const hits = [];
  for (const id of matchedIds) {
    const record = searchHandle.pageMap.get(id);
    if (!record) continue;

    let pos = record.lowerText.indexOf(lowerQ);
    if (pos === -1) {
      for (const term of terms) {
        pos = record.lowerText.indexOf(term);
        if (pos !== -1) break;
      }
    }

    const start = pos === -1 ? 0 : Math.max(0, pos - 36);
    const snippet = record.fullText.slice(start, start + 132).trim();
    hits.push({
      page: record.page,
      section: record.section,
      heading: record.heading,
      snippet: `${start > 0 ? '…' : ''}${snippet}${start + 132 < record.fullText.length ? '…' : ''}`,
    });
  }

  return hits;
}
