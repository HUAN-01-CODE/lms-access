export function cleanInlineText(str) {
  return String(str ?? '')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function neutralizeFormulaPrefix(str) {
  const text = String(str ?? '');
  return /^[=+\-@]/.test(text) ? ` ${text}` : text;
}

export function formatCardBack(card, includePage = true) {
  const base = cleanInlineText(card?.back);
  if (includePage && card?.page_number) {
    return `${base} (p. ${card.page_number})`;
  }
  return base;
}

/**
 * Formats flashcards as Anki 2.1.54+ headered TSV (.txt) with deck and page tags.
 */
export function formatAnkiTsv(cards, { deckName = 'Access+ Study Deck', includePage = true } = {}) {
  const safeDeck = cleanInlineText(deckName) || 'Access+ Study Deck';
  const lines = [
    '#separator:tab',
    '#html:false',
    `#deck:${safeDeck}`,
    '#tags column:3',
  ];

  for (const card of cards || []) {
    const front = neutralizeFormulaPrefix(cleanInlineText(card?.front));
    const back = neutralizeFormulaPrefix(formatCardBack(card, includePage));
    if (!front && !back) continue;
    const tags = card?.page_number ? `access-plus page-${card.page_number}` : 'access-plus';
    lines.push(`${front}\t${back}\t${tags}`);
  }

  return `${lines.join('\n')}\n`;
}

function escapeCsvCell(value) {
  const safe = neutralizeFormulaPrefix(cleanInlineText(value));
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Formats flashcards as UTF-8 BOM RFC 4180 CSV compatible with Gizmo and spreadsheet tools.
 */
export function formatGizmoCsv(cards, { includePage = true } = {}) {
  const rows = ['"Front","Back"'];
  for (const card of cards || []) {
    const front = cleanInlineText(card?.front);
    const back = formatCardBack(card, includePage);
    if (!front && !back) continue;
    rows.push(`${escapeCsvCell(front)},${escapeCsvCell(back)}`);
  }
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}

/**
 * Formats flashcards as headerless tab-separated lines for pasting into Gizmo or Anki.
 */
export function formatClipboardTsv(cards, { includePage = true } = {}) {
  const lines = [];
  for (const card of cards || []) {
    const front = neutralizeFormulaPrefix(cleanInlineText(card?.front));
    const back = neutralizeFormulaPrefix(formatCardBack(card, includePage));
    if (!front && !back) continue;
    lines.push(`${front}\t${back}`);
  }
  return lines.join('\n');
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
