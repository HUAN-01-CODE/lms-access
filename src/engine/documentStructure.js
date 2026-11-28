import {
  cleanParsedPages,
  findRepeatedHeaderFooterLines,
  isNoiseLine,
  normalizeLine,
} from './textCleaner.js';

const BULLET_START_RE = /^(?:[•●▪◦\-*]|\d+[.)]|\([a-z0-9]+\))\s+/i;

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripHtmlTags(html) {
  return normalizeLine(decodeXmlEntities(String(html || '').replace(/<[^>]+>/g, ' ')));
}

/**
 * Groups positioned PDF text items into top-to-bottom visual lines and reflows wrapped lines into paragraphs.
 */
export function reflowPdfPageItems(pageItemsList) {
  const visualPages = pageItemsList.map((items, idx) => {
    const positioned = [];
    for (const item of items || []) {
      if (!('str' in item)) continue;
      const str = String(item.str || '');
      if (!str.trim()) continue;
      const x = Number(item.transform?.[4] ?? 0);
      const y = Number(item.transform?.[5] ?? 0);
      const height = Math.abs(Number(item.height || item.transform?.[3] || 11)) || 11;
      const width = Math.abs(Number(item.width || 0));
      positioned.push({ str, x, y, height, width });
    }

    positioned.sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));

    const lines = [];
    for (const tok of positioned) {
      const prev = lines[lines.length - 1];
      const yTol = prev ? Math.max(3.5, Math.min(prev.height, tok.height) * 0.45) : 4;
      if (prev && Math.abs(prev.y - tok.y) <= yTol) {
        prev.tokens.push(tok);
        prev.height = Math.max(prev.height, tok.height);
      } else {
        lines.push({ y: tok.y, height: tok.height, tokens: [tok] });
      }
    }

    const mergedLines = lines
      .map((line) => {
        line.tokens.sort((a, b) => a.x - b.x);
        let text = '';
        let prevEnd = null;
        for (const t of line.tokens) {
          const piece = t.str.trim();
          if (!piece) continue;
          if (!text) {
            text = piece;
          } else {
            const gap = prevEnd !== null ? t.x - prevEnd : 4;
            const noSpace =
              text.endsWith('-') ||
              text.endsWith('(') ||
              /^[,.;:!?)%\]]/.test(piece) ||
              gap < 1.2;
            text += noSpace ? piece : ` ${piece}`;
          }
          prevEnd = t.width > 0 ? t.x + t.width : null;
        }
        const firstX = line.tokens[0]?.x ?? 0;
        const lastTok = line.tokens[line.tokens.length - 1];
        const endX = lastTok ? lastTok.x + (lastTok.width || lastTok.str.length * 4.8) : firstX;
        return {
          text: normalizeLine(text),
          y: line.y,
          height: line.height,
          x: firstX,
          spanWidth: Math.max(0, endX - firstX),
        };
      })
      .filter((l) => l.text);

    return { index: idx + 1, lines: mergedLines };
  });

  const repeated = findRepeatedHeaderFooterLines(
    visualPages.map((p) => p.lines.map((l) => l.text))
  );

  const rawPages = visualPages.map((vp) => {
    const cleanLines = vp.lines.filter(
      (l) => !repeated.has(l.text.toLowerCase()) && !isNoiseLine(l.text)
    );

    if (!cleanLines.length) {
      return { index: vp.index, section: `Page ${vp.index}`, blocks: [] };
    }

    const heights = cleanLines.map((l) => l.height).sort((a, b) => a - b);
    const medianH = heights[Math.floor(heights.length / 2)] || 11;
    const maxSpan = Math.max(...cleanLines.map((l) => l.spanWidth), 1);

    let title = '';
    let startIdx = 0;
    const first = cleanLines[0];
    if (
      first.text.length <= 95 &&
      (first.height >= medianH * 1.15 || (!/[.!?]$/.test(first.text) && cleanLines.length > 1))
    ) {
      title = first.text;
      startIdx = 1;
    }

    const blocks = [];
    let currentPara = '';
    let prevLine = null;

    const flushPara = () => {
      if (currentPara.trim()) {
        blocks.push({ type: 'p', text: normalizeLine(currentPara) });
        currentPara = '';
      }
    };

    for (let i = startIdx; i < cleanLines.length; i++) {
      const line = cleanLines[i];
      const isHeading =
        line.height >= medianH * 1.16 &&
        line.text.length <= 85 &&
        !/[.!?]$/.test(line.text);

      if (isHeading) {
        flushPara();
        blocks.push({ type: 'h3', text: line.text });
        prevLine = null;
        continue;
      }

      const verticalGap = prevLine ? prevLine.y - line.y : 0;
      const isNewParagraph =
        !currentPara ||
        BULLET_START_RE.test(line.text) ||
        verticalGap > medianH * 1.65 ||
        (prevLine &&
          /[.!?]["')\]]?$/.test(prevLine.text) &&
          maxSpan > 80 &&
          prevLine.spanWidth < maxSpan * 0.68);

      if (isNewParagraph) {
        flushPara();
        currentPara = line.text;
      } else if (/[a-z]-$/.test(currentPara) && /^[a-z]/.test(line.text)) {
        currentPara = currentPara.slice(0, -1) + line.text;
      } else {
        currentPara += ` ${line.text}`;
      }
      prevLine = line;
    }
    flushPara();

    return {
      index: vp.index,
      section: `Page ${vp.index}`,
      title: title || undefined,
      blocks,
    };
  });

  return cleanParsedPages(rawPages);
}

/**
 * Splits Mammoth semantic HTML into structured sections/pages preserving h1/h2/h3 and bullet items.
 */
export function parseDocxHtmlToPages(html) {
  const tagRe = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const elements = [];
  let match;

  while ((match = tagRe.exec(String(html || ''))) !== null) {
    const tag = match[1].toLowerCase();
    const text = stripHtmlTags(match[2]);
    if (!text) continue;
    elements.push({ tag, text });
  }

  if (!elements.length) {
    return cleanParsedPages([{ index: 1, section: 'Section 1', lines: ['Empty document.'] }]);
  }

  const sections = [];
  let current = { title: '', blocks: [] };

  const pushSection = () => {
    if (current.title || current.blocks.length) {
      sections.push(current);
      current = { title: '', blocks: [] };
    }
  };

  for (const el of elements) {
    if (el.tag === 'h1' || el.tag === 'h2') {
      if (current.blocks.length > 0 || current.title) pushSection();
      current.title = el.text;
      continue;
    }

    if (el.tag === 'h3' || el.tag === 'h4') {
      current.blocks.push({ type: 'h3', text: el.text });
    } else if (el.tag === 'li') {
      current.blocks.push({
        type: 'p',
        text: BULLET_START_RE.test(el.text) ? el.text : `• ${el.text}`,
      });
    } else {
      current.blocks.push({ type: 'p', text: el.text });
    }

    if (current.blocks.length >= 8) {
      const contTitle = current.title ? `${current.title} (cont.)` : '';
      pushSection();
      if (contTitle) current.title = contTitle;
    }
  }
  pushSection();

  const rawPages = sections.map((sec, idx) => ({
    index: idx + 1,
    section: `Section ${idx + 1}`,
    title: sec.title || undefined,
    blocks: sec.blocks,
  }));

  return cleanParsedPages(rawPages);
}

/**
 * Extracts title and body paragraphs from a PowerPoint slide XML string.
 */
export function extractPptxSlideXml(xmlStr, slideNumber) {
  const shapeRe = /<p:sp\b[\s\S]*?<\/p:sp>/gi;
  const paraRe = /<a:p\b[\s\S]*?<\/a:p>/gi;
  const textRe = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi;

  const extractParagraphs = (fragment) => {
    const out = [];
    let pMatch;
    paraRe.lastIndex = 0;
    while ((pMatch = paraRe.exec(fragment)) !== null) {
      const chunks = [];
      let tMatch;
      textRe.lastIndex = 0;
      while ((tMatch = textRe.exec(pMatch[0])) !== null) {
        chunks.push(decodeXmlEntities(tMatch[1]));
      }
      const line = normalizeLine(chunks.join(''));
      if (line) out.push(line);
    }
    return out;
  };

  let slideTitle = '';
  const bodyLines = [];
  const shapes = String(xmlStr || '').match(shapeRe);

  if (shapes?.length) {
    for (const sp of shapes) {
      const isTitleShape = /<p:ph\b[^>]*type="(?:title|ctrTitle)"/i.test(sp);
      const isSlideNum = /<p:ph\b[^>]*type="(?:sldNum|ftr|dt)"/i.test(sp);
      if (isSlideNum) continue;
      const paras = extractParagraphs(sp);
      if (!paras.length) continue;
      if (isTitleShape && !slideTitle) {
        slideTitle = paras[0];
        for (let i = 1; i < paras.length; i++) bodyLines.push(paras[i]);
      } else {
        bodyLines.push(...paras);
      }
    }
  } else {
    bodyLines.push(...extractParagraphs(String(xmlStr || '')));
  }

  if (!slideTitle && bodyLines.length) {
    slideTitle = bodyLines.shift();
  }

  return {
    index: slideNumber,
    kind: 'slide',
    section: `Slide ${slideNumber}`,
    title: slideTitle || `Slide ${slideNumber}`,
    blocks: bodyLines.map((text) => ({ type: 'p', text })),
  };
}
