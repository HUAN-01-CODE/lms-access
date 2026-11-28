import { extractDefinitionsFromBlock } from './reviewerGenerator.js';

const LEADING_BULLET_RE = /^(?:[•●▪◦\-*]|\d+[.)])\s+/;

/**
 * Deterministic Regex & Slide-Title Flashcard Extractor (Spec §6.3).
 * Rules:
 *  1-3) Start-anchored Term: Definition / is defined as / – Definition
 *  4) Slide Title Rule (for .pptx): slide heading -> front, slide points -> back
 */
export function extractCardsFromModule(module, deckId) {
  const seen = new Set();
  const cards = [];

  for (const page of module?.pages || []) {
    for (const block of page.blocks || []) {
      if (block.type !== 'p') continue;
      for (const def of extractDefinitionsFromBlock(block.text)) {
        const key = def.term.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cards.push({
          id: `card-rx-${Date.now()}-${cards.length}`,
          deck_id: deckId,
          module_id: module.id,
          front: def.term,
          back: def.definition,
          anchor: def.term,
          page_number: page.index,
          stability: 0,
          difficulty: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          reps: 0,
          lapses: 0,
          state: 0,
          due_label: 'Due now',
        });
      }
    }

    // Rule 4: Slide Title Rule for PPTX decks
    if (
      module?.file_type === 'pptx' &&
      page.heading &&
      !/^Slide\s+\d+$/i.test(page.heading) &&
      !seen.has(page.heading.toLowerCase())
    ) {
      const points = (page.blocks || [])
        .filter((b) => b.type === 'p')
        .map((b) => b.text.replace(LEADING_BULLET_RE, '').trim())
        .filter(Boolean)
        .slice(0, 4);

      const combined = points.join(' · ');
      if (combined.length >= 14) {
        seen.add(page.heading.toLowerCase());
        cards.push({
          id: `card-slide-${Date.now()}-${cards.length}`,
          deck_id: deckId,
          module_id: module.id,
          front: page.heading,
          back: combined.slice(0, 280),
          anchor: page.heading,
          page_number: page.index,
          stability: 0,
          difficulty: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          reps: 0,
          lapses: 0,
          state: 0,
          due_label: 'Due now',
        });
      }
    }
  }

  return cards;
}
