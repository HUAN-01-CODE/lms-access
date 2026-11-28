import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPptxSlideXml,
  parseDocxHtmlToPages,
  reflowPdfPageItems,
} from './documentStructure.js';
import { cleanParsedPages } from './textCleaner.js';
import {
  extractDefinitionsFromBlock,
  extractModuleGlossary,
  generateExtractiveReviewer,
} from './reviewerGenerator.js';
import { extractCardsFromModule } from './regexExtractor.js';
import { isCardDue, refreshCardDueLabel, scheduleFsrsCard } from './fsrsScheduler.js';
import { evaluateBlurt } from './keywordDiff.js';
import { buildModuleSearchIndex, searchModulePages } from './searchIndex.js';

test('PDF reflow merges wrapped lines, rejoins hyphens, strips repeating headers, and keeps inline anchors valid', () => {
  const mkPage = (pageNum, heading, line1, line2, tail) => [
    { str: 'CS 301 Operating Systems — Fall Semester', transform: [0, 0, 0, 9, 50, 760], height: 9, width: 220 },
    { str: heading, transform: [0, 0, 0, 16, 50, 710], height: 16, width: 180 },
    { str: line1, transform: [0, 0, 0, 11, 50, 675], height: 11, width: 420 },
    { str: line2, transform: [0, 0, 0, 11, 50, 661], height: 11, width: 415 },
    { str: tail, transform: [0, 0, 0, 11, 50, 647], height: 11, width: 85 },
    { str: `Page ${pageNum} of 3`, transform: [0, 0, 0, 9, 260, 40], height: 9, width: 60 },
  ];

  const pages = reflowPdfPageItems([
    mkPage(
      1,
      'CPU Scheduling',
      'Convoy Effect: short I/O-bound processes wait (e.g., interactive tasks) behind one long CPU-sched-',
      'uled process in the ready queue, lowering overall device utilization across',
      'the OS.'
    ),
    mkPage(
      2,
      'Deadlock Conditions',
      'Deadlock occurs when four conditions hold simultaneously across competing threads in',
      'shared memory systems, preventing any waiting process from ever finishing',
      'its work.'
    ),
    mkPage(
      3,
      'Virtual Memory',
      'Thrashing refers to excessive paging activity where a process spends more time swapping',
      'frames than executing instructions on',
      'the CPU.'
    ),
  ]);

  assert.equal(pages.length, 3);
  assert.equal(pages[0].heading, 'CPU Scheduling');
  // Repeating header and "Page 1 of 3" stripped; hyphenated "sched-uled" rejoined; 2-word tail "the OS." preserved!
  const p1Text = pages[0].blocks[0].text;
  assert.ok(!p1Text.includes('Fall Semester'));
  assert.ok(p1Text.includes('CPU-scheduled process'));
  assert.ok(p1Text.endsWith('the OS.'));

  const mod = { id: 'mod-pdf', file_type: 'pdf', pages };
  const reviewer = generateExtractiveReviewer(mod);
  assert.ok(reviewer.length >= 3);
  // Every generated reviewer anchor must match inside a single block on its page so UnifiedReader threads connect!
  for (const item of reviewer) {
    const targetPage = pages.find((p) => p.index === item.page_number);
    const matchesBlock = targetPage.blocks.some((b) =>
      b.text.toLowerCase().includes(item.anchor.toLowerCase())
    );
    assert.equal(matchesBlock, true, `Anchor "${item.anchor}" must exist inside a block on page ${item.page_number}`);
  }
});

test('PPTX XML parser keeps 2-word slide bullets as paragraphs and extracts Slide-Title flashcards', () => {
  const slideXml = `
    <p:sld>
      <p:cSld>
        <p:spTree>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>4</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
            <p:txBody>
              <a:p><a:r><a:t>Mutual Exclusion</a:t></a:r></a:p>
              <a:p><a:r><a:t>Hold and Wait</a:t></a:r></a:p>
              <a:p><a:r><a:t>No Preemption</a:t></a:r></a:p>
              <a:p><a:r><a:t>Circular Wait</a:t></a:r></a:p>
            </p:txBody>
          </p:sp>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>Coffman Deadlock Conditions</a:t></a:r></a:p></p:txBody>
          </p:sp>
        </p:spTree>
      </p:cSld>
    </p:sld>
  `;

  const rawSlide = extractPptxSlideXml(slideXml, 1);
  const cleaned = cleanParsedPages([rawSlide]);
  assert.equal(cleaned[0].heading, 'Coffman Deadlock Conditions');
  assert.equal(cleaned[0].blocks.length, 4);
  assert.ok(cleaned[0].blocks.every((b) => b.type === 'p'));

  const cards = extractCardsFromModule({ id: 'm-ppt', file_type: 'pptx', pages: cleaned }, 'deck-1');
  assert.equal(cards.length, 1);
  assert.equal(cards[0].front, 'Coffman Deadlock Conditions');
  assert.match(cards[0].back, /No Preemption/);
  assert.match(cards[0].back, /Circular Wait/);
});

test('DOCX HTML parser splits by h1/h2 sections and definition extractor ignores meta-labels & handles e.g.', () => {
  const html = `
    <h1>Chapter 1: Memory Hierarchy</h1>
    <p>Note: review lecture examples carefully before Friday.</p>
    <p>For example: consider a 4 KB page frame in main memory.</p>
    <ul>
      <li>Spatial Locality: tendency to reference memory addresses near recently accessed locations (e.g., array traversal).</li>
      <li>Temporal Locality — tendency to reuse the exact same memory location within a short time window.</li>
    </ul>
    <h2>Chapter 2: Page Replacement</h2>
    <h3>Belady Anomaly</h3>
    <p>Belady's Anomaly refers to the phenomenon where increasing page frames increases page faults under FIFO.</p>
  `;

  const pages = parseDocxHtmlToPages(html);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].heading, 'Chapter 1: Memory Hierarchy');
  assert.equal(pages[1].heading, 'Chapter 2: Page Replacement');
  assert.equal(pages[1].blocks[0].type, 'h3');

  const mod = { id: 'm-docx', file_type: 'docx', pages };
  const glossary = extractModuleGlossary(mod);
  const terms = glossary.map((g) => g.term);
  assert.deepEqual(terms, ['Spatial Locality', 'Temporal Locality', "Belady's Anomaly"]);
  // Ensure "e.g." did NOT truncate Spatial Locality's definition!
  assert.match(glossary[0].definition, /array traversal\)\.$/);
});

test('extractDefinitionsFromBlock rejects mid-sentence colons and URLs', () => {
  const defs = extractDefinitionsFromBlock(
    'In modern kernels, see the manual for details: https://kernel.org/doc. Page Table: data structure mapping virtual pages to physical frame numbers.'
  );
  assert.equal(defs.length, 1);
  assert.equal(defs[0].term, 'Page Table');
});

test('FSRS due-state refreshes across wall-clock days and schedules reviews accurately', () => {
  const t0 = new Date('2026-11-24T08:00:00Z');
  const card = {
    id: 'c1',
    front: 'Semaphore',
    back: 'Integer synchronization variable.',
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    due_label: 'Due now',
  };
  assert.equal(isCardDue(card, t0), true);

  // Rate Easy (4) -> scheduled multiple days into the future
  const rated = scheduleFsrsCard(card, 4, t0);
  assert.equal(isCardDue(rated, t0), false);
  assert.match(rated.due_label, /^In \d+d$/);

  // Fast-forward wall-clock past due_date -> refreshCardDueLabel flips stored "In Xd" back to "Due now"
  const future = new Date(new Date(rated.due_date).getTime() + 60_000);
  const refreshed = refreshCardDueLabel(rated, future);
  assert.equal(isCardDue(refreshed, future), true);
  assert.equal(refreshed.due_label, 'Due now');
});

test('evaluateBlurt handles plurals, verb stems, 2-letter technical acronyms, and typos', () => {
  const ref = 'Maps virtual addresses to physical frames in the OS during scheduling.';
  const res = evaluateBlurt('Map virtual address to physical frame in OS while scheduled', ref);
  assert.equal(res.score, 100);
  assert.deepEqual(res.missing, []);
});

test('searchModulePages finds non-adjacent multi-word queries and centers snippet on matched token', () => {
  const mod = {
    pages: [
      {
        index: 1,
        section: 'Page 1',
        heading: 'Introduction',
        blocks: [{ type: 'p', text: 'General overview of computer hardware components.' }],
      },
      {
        index: 2,
        section: 'Page 2',
        heading: 'Paging Hardware',
        blocks: [
          {
            type: 'p',
            text: `${'Background filler words. '.repeat(5)}When a virtual address triggers a translation miss, a page hardware fault traps to the kernel.`,
          },
        ],
      },
    ],
  };

  const handle = buildModuleSearchIndex(mod);
  const hits = searchModulePages(handle, 'page fault');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].page, 2);
  assert.match(hits[0].snippet, /page hardware fault/i);
});
