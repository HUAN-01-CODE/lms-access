import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { cleanParsedPages } from './textCleaner';
import {
  extractPptxSlideXml,
  parseDocxHtmlToPages,
  reflowPdfPageItems,
} from './documentStructure';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_MODULE_BYTES = 25 * 1024 * 1024; // 25 MB cap
const ALLOWED_TYPES = new Set(['pdf', 'docx', 'pptx']);

async function validateMagicBytes(file, ext) {
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (ext === 'pdf') {
    const isPdf = header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46;
    if (!isPdf) throw new Error('Invalid PDF file signature (expected %PDF header).');
    return;
  }
  const isZip = header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
  if (!isZip) {
    throw new Error(`Invalid ${ext.toUpperCase()} archive signature.`);
  }
}

async function parsePdf(buffer) {
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pageItemsList = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pageItemsList.push(content.items || []);
  }

  return reflowPdfPageItems(pageItemsList);
}

async function parseDocx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  if (!zip.file('word/document.xml')) {
    throw new Error('File is a ZIP archive but not a valid Word (.docx) document.');
  }

  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: buffer });
  if (html && html.trim()) {
    return parseDocxHtmlToPages(html);
  }

  const { value: rawText } = await mammoth.extractRawText({ arrayBuffer: buffer });
  const lines = rawText.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return cleanParsedPages([{ index: 1, section: 'Section 1', lines }]);
}

async function parsePptx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  if (!slideFiles.length) {
    throw new Error('File is not a valid PowerPoint (.pptx) presentation.');
  }

  const rawPages = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const xmlStr = await zip.file(slideFiles[i]).async('string');
    rawPages.push(extractPptxSlideXml(xmlStr, i + 1));
  }

  return cleanParsedPages(rawPages);
}

export async function parseDocumentFile(file, explicitExt) {
  if (!file) throw new Error('No file supplied.');
  if (file.size > MAX_MODULE_BYTES) {
    throw new Error('File exceeds the 25 MB limit.');
  }

  const ext = (explicitExt || file.name?.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_TYPES.has(ext)) {
    throw new Error('Unsupported format. Only .pdf, .docx, and .pptx files are accepted.');
  }

  await validateMagicBytes(file, ext);
  const buffer = await file.arrayBuffer();

  if (ext === 'pdf') return { fileType: 'pdf', pages: await parsePdf(buffer) };
  if (ext === 'docx') return { fileType: 'docx', pages: await parseDocx(buffer) };
  return { fileType: 'pptx', pages: await parsePptx(buffer) };
}

export function parsePlainTextFallback(title, text) {
  const lines = (text || '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return cleanParsedPages([
    {
      index: 1,
      section: 'Section 1',
      title: title.trim(),
      lines: lines.length
        ? lines
        : [
            `${title.trim()}: core concepts and definitions ready for study review and flashcards.`,
          ],
    },
  ]);
}
