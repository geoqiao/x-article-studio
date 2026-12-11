import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderTable } from '../src/render';

function width(text: string): number {
  return Array.from(text.replaceAll('👩‍💻', '👩')).reduce((sum, character) => (
    sum + (/\p{Mark}|\u200d/u.test(character) ? 0 : /[^\x20-\x7e]/.test(character) ? 17 : 8)
  ), 0);
}

function canvas() {
  const ctx = {
    measureText: vi.fn((text: string) => ({ width: width(text) })),
    fillText: vi.fn(), scale() {}, fillRect() {}, beginPath() {},
    moveTo() {}, lineTo() {}, stroke() {}, strokeRect() {},
  };
  vi.stubGlobal('document', {
    fonts: { ready: Promise.resolve() },
    createElement: () => ({
      getContext: () => ctx,
      toBlob: (callback: BlobCallback) => callback(new Blob([], { type: 'image/png' })),
    }),
  });
  return ctx;
}

function wrapCharacterByCharacter(text: string, maxWidth: number): string[] {
  return text.split('\n').flatMap(paragraph => {
    let line = '';
    const lines: string[] = [];
    for (const character of paragraph) {
      if (line && width(line + character) > maxWidth) { lines.push(line); line = character; }
      else line += character;
    }
    return [...lines, line];
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('table wrapping', () => {
  it('matches first-overflow wrapping for long words, Chinese, emoji and empty lines', async () => {
    const ctx = canvas();
    const cells = ['Header', 'a'.repeat(71), '中文换行，测试。'.repeat(7),
      '👩‍💻🚀'.repeat(15) + 'e\u0301', 'A<br><br>B', ''];
    await renderTable([cells[0]], cells.slice(1).map(cell => [cell]));
    const maxWidth = 284; // 280 px measured column cap + 34 px padding - 30 px wrap inset.
    const lines = ctx.fillText.mock.calls.map(([text]) => text);
    expect(lines).toEqual(cells.flatMap(cell => wrapCharacterByCharacter(cell.replaceAll('<br>', '\n'), maxWidth)));
    expect(lines.every(line => width(line) <= maxWidth)).toBe(true);
  });

  it('reuses repeated cells and skips per-character measurements on a large table', async () => {
    const ctx = canvas();
    const repeated = 'LongEnglishWordWithoutSpaces'.repeat(3);
    const rows = Array.from({ length: 52 }, (_, index) => [repeated, `row ${index} ${'汉字'.repeat(28)}`]);
    await renderTable(['Name', 'Details'], rows);
    const measurementsBefore = rows.flat().reduce((total, cell) => (
      total + cell.length - wrapCharacterByCharacter(cell, 284).length + 1
    ), 0);
    expect(ctx.measureText.mock.calls.length).toBeLessThan(measurementsBefore / 10);
  });
});
