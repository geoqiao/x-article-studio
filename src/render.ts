import { marked, type Token } from 'marked';
import { MERMAID_INIT_CONFIG, renderMermaidPng } from '@kaitox/x-article';

let renderer: Promise<typeof import('mermaid')['default']> | undefined;
let queue = Promise.resolve();

export async function renderDiagram(code: string, signal?: AbortSignal): Promise<Blob> {
  signal?.throwIfAborted();
  if (code.length > 30_000) throw new Error('Diagram source is too large. Split it into smaller diagrams.');
  // Mermaid has global configuration and render state. Serialize all invocations,
  // including an outdated preparation that is being replaced by a newer one.
  let release!: () => void;
  const previous = queue;
  queue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    signal?.throwIfAborted();
    renderer ??= import('mermaid').then(({ default: mermaid }) => {
      // Mermaid 11 reads the root htmlLabels (default true) before Kaitox's deprecated
      // flowchart.htmlLabels. HTML labels are sized with wrapping, then rasterized as
      // one unwrapped SVG line that overflows its node and is clipped at the canvas edge.
      mermaid.initialize({ ...MERMAID_INIT_CONFIG, htmlLabels: false, maxTextSize: 30_000, maxEdges: 500, suppressErrorRendering: true });
      return mermaid;
    });
    await document.fonts.ready;
    const mermaid = await renderer;
    signal?.throwIfAborted();
    const result = await renderMermaidPng(mermaid, code);
    signal?.throwIfAborted();
    return new Blob([new Uint8Array(result.bytes)], { type: result.mimeType });
  } catch (error) {
    signal?.throwIfAborted();
    const line = error instanceof Error ? /(?:parse error on|syntax error in text.*) line (\d+)/i.exec(error.message)?.[1] : undefined;
    throw new Error(line ? `Mermaid syntax error near diagram line ${line}. Check this code block.` : 'Mermaid could not render. Check the diagram syntax or try a smaller diagram.');
  } finally { release(); }
}

function cellText(source: string): string {
  const walk = (tokens: Token[]): string => tokens.map((token) => {
    if ('tokens' in token && Array.isArray(token.tokens)) return walk(token.tokens);
    if (token.type === 'br') return '\n';
    if (token.type === 'html') return /^<br\s*\/?>/i.test(token.raw) ? '\n' : token.raw;
    return 'text' in token ? token.text : token.raw;
  }).join('');
  return walk(marked.lexer(source)).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

async function wrapCell(text: string, maxWidth: number, measure: (text: string) => number, checkpoint: () => Promise<void> | undefined): Promise<string[]> {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph || /[^\x20-\x7e\u3000-\u3029\u3030-\u303f\u3400-\u9fff\uff01-\uff60]/.test(paragraph)) {
      // Shaping can shrink a prefix when a combining mark or emoji joiner is
      // appended. Keep the first-overflow rule and code point boundaries here.
      let line = '';
      let characters = 0;
      for (const char of paragraph) {
        if (++characters % 256 === 0) { const pause = checkpoint(); if (pause) await pause; }
        if (line && measure(line + char) > maxWidth) { lines.push(line); line = char; }
        else line += char;
      }
      lines.push(line);
      continue;
    }

    // These ranges advance monotonically in the table font. Guess by sample
    // width, then use the last line length as the next guess and refine it.
    const sample = paragraph.slice(0, 16);
    let guess = Math.max(1, Math.floor(maxWidth * sample.length / (measure(sample) || 1)));
    for (let start = 0; start < paragraph.length;) {
      const pause = checkpoint(); if (pause) await pause;
      const fits = (end: number) => measure(paragraph.slice(start, end)) <= maxWidth;
      let low = start + 1; // As before, a single character always gets a line.
      let high = Math.min(start + guess, paragraph.length);
      if (high === low || fits(high)) {
        low = high;
        let step = 1;
        while (low < paragraph.length) {
          high = Math.min(low + step, paragraph.length);
          if (!fits(high)) break;
          low = high;
          step *= 2;
        }
      } else {
        let step = 1;
        while (high > start + 1) {
          low = Math.max(start + 1, high - step);
          if (low === start + 1 || fits(low)) break;
          high = low;
          step *= 2;
        }
      }
      while (high - low > 1) {
        const middle = low + Math.floor((high - low) / 2);
        if (fits(middle)) low = middle;
        else high = middle;
      }
      lines.push(paragraph.slice(start, low));
      guess = low - start;
      start = low;
    }
  }
  return lines;
}

export async function renderTable(headers: string[], rows: string[][], signal?: AbortSignal): Promise<Blob> {
  signal?.throwIfAborted();
  if (!headers.length || headers.length > 10 || rows.length > 150) throw new Error('For tables over 10 columns or 150 rows, choose Native tables or split the table.');
  await document.fonts.ready;
  signal?.throwIfAborted();
  // Keep input and cancellation responsive during parsing, wrapping and painting.
  let deadline = performance.now() + 12;
  const checkpoint = () => {
    signal?.throwIfAborted();
    if (performance.now() < deadline) return;
    const scheduler = (globalThis as typeof globalThis & { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    return (scheduler?.yield ? scheduler.yield() : new Promise<void>((resolve) => setTimeout(resolve, 0))).then(() => {
      signal?.throwIfAborted();
      deadline = performance.now() + 12;
    });
  };
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas rendering is unavailable in this browser.');
  const font = '17px -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif';
  ctx.font = font;
  const measured = new Map<string, number>();
  const measure = (text: string) => {
    const cached = measured.get(text);
    if (cached !== undefined) return cached;
    const width = ctx.measureText(text).width;
    if (text.length <= 128 && measured.size < 4_096) measured.set(text, width);
    return width;
  };
  const cells: string[][] = [];
  const widths = headers.map(() => 125);
  for (const row of [headers, ...rows]) {
    const cellsRow: string[] = [];
    for (const source of row) {
      cellsRow.push(cellText(source));
      const pause = checkpoint(); if (pause) await pause;
    }
    cells.push(cellsRow);
    for (let col = 0; col < widths.length; col++) widths[col] = Math.min(330, Math.max(widths[col], Math.min(280, measure(cellsRow[col] || '')) + 34));
    const pause = checkpoint(); if (pause) await pause;
  }
  const total = widths.reduce((a, b) => a + b, 0);
  const scaleWidth = Math.min(1, 1400 / total);
  for (let i = 0; i < widths.length; i++) widths[i] *= scaleWidth;
  const wrappedCells = widths.map(() => new Map<string, string[]>());
  const wrapped: string[][][] = [];
  for (const row of cells) {
    const wrappedRow: string[][] = [];
    for (let col = 0; col < widths.length; col++) {
      const text = row[col] || '';
      let lines = wrappedCells[col].get(text);
      if (!lines) {
        lines = await wrapCell(text, widths[col] - 30, measure, checkpoint);
        wrappedCells[col].set(text, lines);
      }
      wrappedRow.push(lines);
      const pause = checkpoint(); if (pause) await pause;
    }
    wrapped.push(wrappedRow);
  }
  const heights = wrapped.map((row) => Math.max(...row.map((c) => c.length)) * 25 + 28);
  const width = Math.ceil(widths.reduce((a, b) => a + b, 0) + 2);
  const height = heights.reduce((a, b) => a + b, 0) + 2;
  if (height > 7000 || width * height > 6_000_000) throw new Error('This table is too tall for a readable image. Split it or use Native tables.');
  canvas.width = width * 2;
  canvas.height = height * 2;
  ctx.scale(2, 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  let y = 1;
  for (const [ri, row] of wrapped.entries()) {
    ctx.fillStyle = ri === 0 ? '#e6efeb' : ri % 2 ? '#ffffff' : '#f7f8f5';
    ctx.fillRect(1, y, width - 2, heights[ri]);
    ctx.font = (ri === 0 ? '600 ' : '') + font;
    ctx.fillStyle = '#203c35';
    let x = 1;
    row.forEach((lines, col) => { lines.forEach((line, li) => ctx.fillText(line, x + 15, y + 31 + li * 25)); x += widths[col]; });
    y += heights[ri];
    ctx.strokeStyle = '#d9e2dc'; ctx.beginPath(); ctx.moveTo(1, y); ctx.lineTo(width - 1, y); ctx.stroke();
    const pause = checkpoint(); if (pause) await pause;
  }
  ctx.strokeStyle = '#d9e2dc'; ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Table PNG export failed.')), 'image/png'));
  signal?.throwIfAborted();
  return blob;
}
