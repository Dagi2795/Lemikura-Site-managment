import * as fs from 'node:fs';
import * as path from 'node:path';
import type PDFKit from 'pdfkit';

const ETHIOPIC_CHAR_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]/;

export interface PdfFontNames {
  latinRegular: string;
  latinBold: string;
  ethiopicRegular: string;
  ethiopicBold: string;
  hasEthiopic: boolean;
}

function findFontPath(fileName: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'assets/fonts', fileName),
    path.resolve(process.cwd(), 'apps/backend/assets/fonts', fileName),
    path.resolve(__dirname, '../../assets/fonts', fileName),
    path.resolve(__dirname, '../../../assets/fonts', fileName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function registerExportFonts(doc: PDFKit.PDFDocument): PdfFontNames {
  const regularPath = findFontPath('NotoSansEthiopic-Regular.ttf');
  const boldPath = findFontPath('NotoSansEthiopic-Bold.ttf');

  if (regularPath && boldPath) {
    doc.registerFont('EthiopicRegular', regularPath);
    doc.registerFont('EthiopicBold', boldPath);
    return {
      latinRegular: 'Helvetica',
      latinBold: 'Helvetica-Bold',
      ethiopicRegular: 'EthiopicRegular',
      ethiopicBold: 'EthiopicBold',
      hasEthiopic: true,
    };
  }

  return {
    latinRegular: 'Helvetica',
    latinBold: 'Helvetica-Bold',
    ethiopicRegular: 'Helvetica',
    ethiopicBold: 'Helvetica-Bold',
    hasEthiopic: false,
  };
}

interface TextRun {
  text: string;
  ethiopic: boolean;
}

function splitRuns(text: string): TextRun[] {
  if (!text) return [];
  const runs: TextRun[] = [];
  let currentText = '';
  let currentEthiopic = ETHIOPIC_CHAR_RE.test(text[0]!);

  for (const ch of text) {
    const isEth = ETHIOPIC_CHAR_RE.test(ch);
    if (isEth !== currentEthiopic) {
      runs.push({ text: currentText, ethiopic: currentEthiopic });
      currentText = ch;
      currentEthiopic = isEth;
    } else {
      currentText += ch;
    }
  }
  if (currentText) {
    runs.push({ text: currentText, ethiopic: currentEthiopic });
  }
  return runs;
}

function fontForRun(fonts: PdfFontNames, ethiopic: boolean, bold: boolean): string {
  if (ethiopic && fonts.hasEthiopic) {
    return bold ? fonts.ethiopicBold : fonts.ethiopicRegular;
  }
  return bold ? fonts.latinBold : fonts.latinRegular;
}

function measureRunsWidth(
  doc: PDFKit.PDFDocument,
  text: string,
  fonts: PdfFontNames,
  fontSize: number,
  bold: boolean,
): number {
  let total = 0;
  for (const run of splitRuns(text)) {
    doc.font(fontForRun(fonts, run.ethiopic, bold)).fontSize(fontSize);
    total += doc.widthOfString(run.text);
  }
  return total;
}

function wrapMixedLines(
  doc: PDFKit.PDFDocument,
  text: string,
  maxWidth: number,
  fonts: PdfFontNames,
  fontSize: number,
  bold: boolean,
): string[] {
  const safeWidth = Math.max(12, maxWidth);
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push('');
      continue;
    }

    const tokens = paragraph.split(/(\s+)/).filter(Boolean);
    let currentLine = '';

    for (const token of tokens) {
      const candidate = currentLine + token;
      if (!currentLine && /^\s+$/.test(token)) {
        continue;
      }

      const candidateWidth = measureRunsWidth(doc, candidate, fonts, fontSize, bold);
      if (candidateWidth <= safeWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine.trimEnd()) {
        lines.push(currentLine.trimEnd());
        currentLine = '';
      }

      if (/^\s+$/.test(token)) {
        continue;
      }

      // Break overly long single token across lines
      const tokenWidth = measureRunsWidth(doc, token, fonts, fontSize, bold);
      if (tokenWidth <= safeWidth) {
        currentLine = token;
      } else {
        let chunk = '';
        for (const ch of token) {
          const nextChunk = chunk + ch;
          if (chunk && measureRunsWidth(doc, nextChunk, fonts, fontSize, bold) > safeWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = nextChunk;
          }
        }
        currentLine = chunk;
      }
    }

    if (currentLine.trimEnd()) {
      lines.push(currentLine.trimEnd());
    }
  }

  return lines.length > 0 ? lines : [''];
}

export function measureMixedTextHeight(
  doc: PDFKit.PDFDocument,
  text: string,
  width: number,
  fonts: PdfFontNames,
  fontSize: number,
  bold = false,
): number {
  const lines = wrapMixedLines(doc, text, width, fonts, fontSize, bold);
  const lineHeight = fontSize * 1.38;
  return lines.length * lineHeight;
}

export function drawMixedText(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  options: {
    width?: number;
    maxHeight?: number;
    align?: 'left' | 'center' | 'right';
    color?: string;
    fontSize: number;
    bold?: boolean;
    fonts: PdfFontNames;
  },
): void {
  const { width, maxHeight, align = 'left', color = '#0F172A', fontSize, bold = false, fonts } = options;
  const lineHeight = fontSize * 1.38;
  const lines = width
    ? wrapMixedLines(doc, text, width, fonts, fontSize, bold)
    : text.split('\n');

  doc.fillColor(color);
  lines.forEach((line, idx) => {
    const lineY = y + idx * lineHeight;
    if (maxHeight !== undefined && (idx + 1) * lineHeight > maxHeight + 2) {
      return;
    }

    let cursorX = x;
    if (width && (align === 'center' || align === 'right')) {
      const lineW = measureRunsWidth(doc, line, fonts, fontSize, bold);
      if (align === 'center') {
        cursorX = x + Math.max(0, (width - lineW) / 2);
      } else {
        cursorX = x + Math.max(0, width - lineW);
      }
    }

    for (const run of splitRuns(line)) {
      const fontName = fontForRun(fonts, run.ethiopic, bold);
      // Slight vertical nudge keeps Ethiopic & Latin baselines visually aligned
      const yOffset = run.ethiopic ? -0.4 : 0;
      doc.font(fontName).fontSize(fontSize);
      const runWidth = doc.widthOfString(run.text);
      doc.text(run.text, cursorX, lineY + yOffset, {
        lineBreak: false,
        continued: false,
      });
      cursorX += runWidth;
    }
  });
}
