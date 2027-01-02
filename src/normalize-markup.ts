import { marked, type Token, type Tokens } from 'marked';
import { parseFrontmatter } from '@kaitox/x-article';
import type { markupTokens } from './markup-tokens';

export type MarkupTokenizer = typeof markupTokens;

type Edit = { start: number; end: number; text: string };
const IMAGE_EXTENSION = /\.(?:png|jpe?g|webp|gif|svg)$/i;

function* codeTokens(source: string, tokenize: MarkupTokenizer) {
  for (const token of tokenize(source)) {
    if (['codeFenced', 'codeIndented', 'codeText'].includes(token.type)) yield token;
  }
}

export function normalizeLineEndings(source: string): string {
  return source.replace(/\r\n?/g, '\n');
}

function originalOffsets(source: string) {
  const folded = [...source.matchAll(/\r\n/g)].map((match, index) => match.index - index);
  return (offset: number) => {
    let low = 0;
    let high = folded.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (folded[mid] < offset) low = mid + 1;
      else high = mid;
    }
    return offset + low;
  };
}

/** Lines of a document that are inside a fenced code block (1-based, ascending). */
export function fencedLines(source: string, tokenize: MarkupTokenizer): Set<number> {
  const lines = new Set<number>();
  for (const token of codeTokens(source, tokenize)) {
    if (token.type !== 'codeFenced') continue;
    for (let line = token.start.line; line <= token.end.line; line++) lines.add(line);
  }
  return lines;
}

/** Inline matches outside code blocks and code spans. */
function scanText(source: string, pattern: RegExp, protectedTokens: MarkupTokenizer): Array<{ match: RegExpExecArray; offset: number; line: number }> {
  const results: Array<{ match: RegExpExecArray; offset: number; line: number }> = [];
  const scanner = new RegExp(pattern.source, pattern.global ? pattern.flags : pattern.flags + 'g');
  let match = scanner.exec(source);
  if (!match) return results;

  const tokens = protectedTokens(source);
  let code = tokens.next().value;
  // micromark omits an initial BOM when reporting offsets.
  const bom = source.startsWith('\uFEFF') ? 1 : 0;
  let line = 1;
  const newlines = source.matchAll(/\r\n?|\n/g);
  let newline = newlines.next().value;
  for (; match; match = scanner.exec(source)) {
    const offset = match.index;
    while (code && code.end.offset + bom <= offset) code = tokens.next().value;
    if (code && code.start.offset + bom < offset + match[0].length) {
      // An unfinished example in code can match brackets in the prose after it.
      scanner.lastIndex = code.end.offset + bom;
      continue;
    }
    while (newline && newline.index < offset) {
      line++;
      newline = newlines.next().value;
    }
    results.push({ match, offset, line });
  }
  return results;
}

const EMBED = /!\[\[([^\]\n|]+?)(?:\|([^\]\n]*))?\]\]/;
const WIKILINK = /(?<!!)\[\[([^\]\n]+?)\]\]|!\[\[([^\]\n|]+?)(?:\|[^\]\n]*)?\]\]/;

/** Obsidian image embeds, rewritten as ordinary Markdown images so they resolve like any other picture. */
function embedEdits(source: string, tokenize: MarkupTokenizer): Edit[] {
  return scanText(source, EMBED, text => codeTokens(text, tokenize)).flatMap(({ match, offset }) => {
    const target = match[1].trim();
    if (!IMAGE_EXTENSION.test(target)) return [];
    const modifier = match[2]?.trim() ?? '';
    // Obsidian uses the modifier for a display width (300 or 300x200) or an alt text.
    const alt = /^\d+(?:x\d+)?$/.test(modifier) || !modifier ? target.split('/').pop()!.replace(IMAGE_EXTENSION, '') : modifier;
    // A caption is inline text. Normalize simple HTML before the embed becomes
    // an image token, so a second pass cannot change the caption or block it.
    let caption = '';
    let cursor = 0;
    for (const { match, offset: start } of scanText(alt, /<!--(?:(?!-->)[\s\S])*-->|<br\s*\/?>/i, text => codeTokens(text, tokenize))) {
      caption += alt.slice(cursor, start) + (match[0].startsWith('<!--') ? '' : ' ');
      cursor = start + match[0].length;
    }
    const label = (caption + alt.slice(cursor)).trim().replace(/[\[\]\\]/g, '');
    return [{ start: offset, end: offset + match[0].length, text: '![' + label + '](<' + target.replace(/[<>]/g, '') + '>)' }];
  });
}

/** Lines with Obsidian [[wikilinks]] or non-image ![[embeds]] that would reach X as literal text. */
export function wikilinkLines(source: string, tokenize: MarkupTokenizer): number[] {
  const lines = new Set<number>();
  for (const { match, line } of scanText(source, WIKILINK, text => codeTokens(text, tokenize))) {
    const embed = match[2];
    if (embed !== undefined && IMAGE_EXTENSION.test(embed.trim())) continue;
    lines.add(line);
  }
  return [...lines];
}

// Only touch parsed HTML tokens, never literal examples in code or URLs.
export function normalizeSimpleHtml(source: string, tokenize?: MarkupTokenizer) {
  const edits: Edit[] = tokenize ? embedEdits(source, tokenize) : [];
  function visit(tokens: Token[], raw: string, base: number, inTable = false) {
    let cursor = 0;
    for (const token of tokens) {
      const offset = raw.indexOf(token.raw, cursor);
      if (offset < 0) continue;
      cursor = offset + token.raw.length;
      const start = base + offset;
      if (token.type === 'html') {
        if (/^(?:<!--(?:(?!-->)[\s\S])*-->\s*)+$/.test(token.raw)) {
          edits.push({ start, end: start + token.raw.length, text: token.raw.replace(/[^\n]/g, '') });
        } else if (!inTable && /^<br\s*\/?>\s*$/i.test(token.raw)) {
          edits.push({ start, end: start + token.raw.length, text: token.raw.replace(/<br\s*\/?>/i, ' '.repeat(2) + '\n') });
        }
      } else if (token.type === 'list') {
        visit(token.items, token.raw, start, inTable);
      } else if (token.type === 'table') {
        visit([...token.header, ...token.rows.flat()].flatMap(cell => cell.tokens), token.raw, start, true);
      } else if ('tokens' in token && Array.isArray(token.tokens)) {
        visit(token.tokens, token.raw, start, inTable);
      }
    }
  }
  const tokens = /<(?:!--|br)/i.test(source) ? marked.lexer(source) : undefined;
  if (tokens) visit(tokens, source, 0);
  edits.sort((a, b) => a.start - b.start);
  let cursor = 0;
  let markdown = '';
  let delta = 0;
  const shifts: { start: number; end: number; original: number; delta: number }[] = [];
  for (const edit of edits) {
    if (edit.start < cursor) continue;
    markdown += source.slice(cursor, edit.start);
    delta += edit.text.length - (edit.end - edit.start);
    shifts.push({ start: markdown.length, end: markdown.length + edit.text.length,
      original: edit.start, delta });
    markdown += edit.text;
    cursor = edit.end;
  }
  markdown += source.slice(cursor);
  return {
    markdown,
    tokens: markdown === source ? tokens : undefined,
    originalOffset(offset: number) {
      let low = 0;
      let high = shifts.length;
      while (low < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (offset < shifts[middle].start) high = middle;
        else low = middle + 1;
      }
      const shift = shifts[low - 1];
      if (!shift) return offset;
      return offset < shift.end ? shift.original : offset - shift.delta;
    },
  };
}

function canFlatten(list: Tokens.List): boolean {
  return list.items.every(item => item.tokens.every(token =>
    ['text', 'paragraph', 'space'].includes(token.type) ||
    (token.type === 'list' && canFlatten(token as Tokens.List))));
}

function flatten(list: Tokens.List): string {
  return list.items.map((item, index) => {
    const marker = list.ordered ? (Number(list.start) + index) + '.' : '-';
    const task = item.task ? '[' + (item.checked ? 'x' : ' ') + '] ' : '';
    const parts = item.tokens.filter(token => token.type !== 'space');
    return parts.map((token, part) => {
      if (token.type === 'list') return flatten(token as Tokens.List);
      // Separate paragraphs remain separate items; inline syntax stays intact.
      return marker + ' ' + (part === 0 ? task : '') + token.raw.trim().replace(/\n/g, ' ') + '\n';
    }).join('');
  }).join('');
}

/** An explicit user action: flatten simple lists without dropping child items. */
export function simplifyNestedLists(source: string, tokenize: MarkupTokenizer): string {
  const normalized = normalizeLineEndings(source);
  const { body } = parseFrontmatter(normalized);
  const prefixLength = normalized.length - body.length;
  const originalOffset = originalOffsets(source);
  const originalSlice = (start: number, end: number) =>
    source.slice(originalOffset(prefixLength + start), originalOffset(prefixLength + end));
  const ending = /\r\n?|\n/.exec(source)?.[0] ?? '\n';
  let cursor = 0;
  let result = source.slice(0, originalOffset(prefixLength));
  let multilineCode: Array<{ start: number; end: number }> | undefined;
  for (const token of marked.lexer(body)) {
    const start = body.indexOf(token.raw, cursor);
    if (start < 0) continue;
    result += originalSlice(cursor, start);
    const nested = token.type === 'list' && (token as Tokens.List).items.some(item => item.tokens.some(child => child.type === 'list'));
    const end = start + token.raw.length;
    let flattenable = nested && canFlatten(token as Tokens.List);
    if (flattenable && /[`~]/.test(token.raw)) {
      // Flattening joins lines with spaces, which would change multiline code.
      multilineCode ??= [...codeTokens(body, tokenize)]
        .filter(code => code.start.line !== code.end.line)
        .map(code => ({ start: code.start.offset, end: code.end.offset }));
      const bom = body.startsWith('\uFEFF') ? 1 : 0;
      flattenable = !multilineCode.some(code => code.start + bom < end && code.end + bom > start);
    }
    result += flattenable ? (flatten(token as Tokens.List) + '\n').replaceAll('\n', ending) : originalSlice(start, end);
    cursor = end;
  }
  return result + originalSlice(cursor, body.length);
}

const FOOTNOTE_REFERENCE = /\[\^([^\[\]\r\n]+(?:(?:\r\n?|\n)[^\[\]\r\n]+)*)\]/;
const FOOTNOTE_DEFINITION = new RegExp('^' + FOOTNOTE_REFERENCE.source + ':[ \\t]*', 'm');

function* footnoteProtectedTokens(source: string, tokenize: MarkupTokenizer) {
  for (const token of tokenize(source)) {
    if (['codeFenced', 'codeIndented', 'codeText', 'resource', 'reference', 'definitionDestination',
      'definitionTitle', 'htmlFlow', 'htmlText', 'autolink'].includes(token.type)) yield token;
    // An escaped opening bracket is literal. Other escapes inside a note do
    // not prevent finding the footnote label itself.
    if (token.type === 'characterEscape' && source[token.end.offset - 1 + Number(source.startsWith('\uFEFF'))] === '[') yield token;
  }
}

function footnoteReferences(source: string, tokenize: MarkupTokenizer) {
  return scanText(source, FOOTNOTE_REFERENCE, text => footnoteProtectedTokens(text, tokenize));
}

export function footnoteLines(source: string, tokenize: MarkupTokenizer): number[] {
  return [...new Set(footnoteReferences(source, tokenize).map(({ line }) => line))];
}

function footnoteId(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * An explicit user action: turn footnotes into numbered endnotes. References
 * become [n] and the definitions move to the end after a divider, so nothing is
 * lost in a converter that has no footnote support. References without a
 * definition are left untouched and still reported.
 */
export function convertFootnotesToEndnotes(source: string, tokenize: MarkupTokenizer): string {
  const normalized = normalizeLineEndings(source);
  const prefixLength = originalOffsets(source)(normalized.length - parseFrontmatter(normalized).body.length);
  const body = source.slice(prefixLength);
  const lines = body.split(/\r\n?|\n/);
  const endings = [...body.matchAll(/\r\n?|\n/g)].map(match => match[0]);
  const ending = /\r\n?|\n/.exec(source)?.[0] ?? '\n';
  const definitionPrefixes = new Map(scanText(body, FOOTNOTE_DEFINITION, text => footnoteProtectedTokens(text, tokenize))
    .filter(({ offset }) => offset === 0 || /[\r\n]/.test(body[offset - 1]))
    .map(({ line, match }) => [line, match]));
  if (!definitionPrefixes.size) return source;
  const protectedLines = new Set<number>();
  for (const code of codeTokens(body, tokenize)) {
    if (code.type === 'codeIndented' || code.start.line === code.end.line) continue;
    for (let line = code.start.line; line <= code.end.line; line++) protectedLines.add(line);
  }
  const definitions = new Map<string, string>();
  const kept: number[] = [];
  for (let index = 0; index < lines.length; index++) {
    const definition = definitionPrefixes.get(index + 1);
    if (!definition || protectedLines.has(index + 1)) { kept.push(index); continue; }
    const prefixLines = definition[0].split(/\r\n?|\n/);
    index += prefixLines.length - 1;
    const text = [lines[index].slice(prefixLines.at(-1)!.length)];
    // Indented lines continue the note until a blank line or the next definition.
    while (index + 1 < lines.length && !protectedLines.has(index + 2)
      && /^(?: {2,}|\t)\S/.test(lines[index + 1]) && !FOOTNOTE_DEFINITION.test(lines[index + 1])) text.push(lines[++index].trim());
    const id = footnoteId(definition[1]);
    if (!definitions.has(id)) definitions.set(id, text.join(' ').trim());
    // Drop one blank line that separated this definition from the next block.
    if (kept.length && lines[kept[kept.length - 1]] === '' && lines[index + 1] === '') index++;
  }
  if (!definitions.size) return source;
  const remaining = kept.map(index => lines[index] + (endings[index] ?? '')).join('');
  const numbers = new Map<string, number>();
  function replaceReferences(markdown: string): string {
    let cursor = 0;
    let result = '';
    for (const { match, offset } of footnoteReferences(markdown, tokenize)) {
      const id = footnoteId(match[1]);
      if (!definitions.has(id)) continue;
      if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
      result += markdown.slice(cursor, offset) + '[' + numbers.get(id) + ']';
      cursor = offset + match[0].length;
    }
    return result + markdown.slice(cursor);
  }
  const result = replaceReferences(remaining);
  for (const id of definitions.keys()) if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
  const notes = [...numbers].map(([id, number]) =>
    '[' + number + '] ' + replaceReferences(definitions.get(id)!)).join(ending.repeat(2));
  return source.slice(0, prefixLength) + result.trimEnd() + ending.repeat(2) + '---' + ending.repeat(2) + notes + ending;
}
