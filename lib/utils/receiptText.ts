import type { PDFDocument, PDFFont, PDFPage, RGB } from 'pdf-lib';

/**
 * Text drawing that cannot break a receipt. The built-in PDF fonts throw on any
 * letter outside Western European, so one Arabic or Polish name used to cost
 * the customer the whole ticket. Text those fonts cannot write is drawn in a
 * wider font; a character no font has is left out.
 */
export interface ReceiptTextOptions {
  x: number;
  y: number;
  font: PDFFont;
  size: number;
  color: RGB;
  maxWidth?: number;
  /** false: cut a long text at full size instead of making it smaller first. */
  shrink?: boolean;
}

const SMALLEST_SIZE = 8;
// Line breaks, control and direction marks have no shape to draw.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const tidy = (value: unknown) => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').replace(INVISIBLE, '').trim();

function canWrite(font: PDFFont, text: string): boolean {
  try {
    font.encodeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function createReceiptText(pdfDoc: PDFDocument, values: unknown[]) {
  const { StandardFonts } = await import('pdf-lib');
  const probe = await pdfDoc.embedFont(StandardFonts.Helvetica);
  let wideFont: PDFFont | null = null;
  let hasLetter: (codePoint: number) => boolean = () => false;

  if (values.some((value) => !canWrite(probe, tidy(value)))) {
    try {
      const [{ default: fontkit }, { RECEIPT_FONT_BASE64 }] = await Promise.all([
        import('@pdf-lib/fontkit'),
        import('@/lib/utils/receiptFont'),
      ]);
      const bytes = Buffer.from(RECEIPT_FONT_BASE64, 'base64');
      const face = fontkit.create(bytes) as unknown as { hasGlyphForCodePoint(codePoint: number): boolean };
      hasLetter = (codePoint) => face.hasGlyphForCodePoint(codePoint);
      pdfDoc.registerFontkit(fontkit);
      wideFont = await pdfDoc.embedFont(bytes);
    } catch (error) {
      // The ticket matters more than one name: carry on without those letters.
      console.error('Receipt font unavailable:', error instanceof Error ? error.message : 'unknown_error');
    }
  }

  const clean = (value: unknown): string => {
    const text = tidy(value);
    if (canWrite(probe, text)) return text;
    return Array.from(text)
      .filter((letter) => (wideFont ? hasLetter(letter.codePointAt(0)!) : canWrite(probe, letter)))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  };
  const fontFor = (value: unknown, preferred: PDFFont): PDFFont =>
    canWrite(probe, clean(value)) || !wideFont ? preferred : wideFont;
  const width = (value: unknown, preferred: PDFFont, size: number): number =>
    fontFor(value, preferred).widthOfTextAtSize(clean(value), size);

  const draw = (page: PDFPage, value: unknown, options: ReceiptTextOptions): void => {
    const { x, y, color, maxWidth, shrink = true } = options;
    const font = fontFor(value, options.font);
    let text = clean(value);
    let { size } = options;
    if (!text) return;
    if (maxWidth) {
      while (shrink && size > SMALLEST_SIZE && font.widthOfTextAtSize(text, size) > maxWidth) size -= 0.5;
      if (font.widthOfTextAtSize(text, size) > maxWidth) {
        const letters = Array.from(text);
        while (letters.length > 1 && font.widthOfTextAtSize(`${letters.join('').trimEnd()}...`, size) > maxWidth) letters.pop();
        text = `${letters.join('').trimEnd()}...`;
      }
    }
    page.drawText(text, { x, y, font, size, color });
  };

  return { clean, fontFor, width, draw };
}
