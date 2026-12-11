import { parseFrontmatter } from '@kaitox/x-article';
import fc from 'fast-check';
import { marked, type Token, type Tokens } from 'marked';
import { parse, postprocess, preprocess } from 'micromark';
import { expect, it } from 'vitest';
import { convertFootnotesToEndnotes, normalizeSimpleHtml, simplifyNestedLists } from '../src/normalize';
import { createPlan } from '../src/plan';

const numRuns = 200;
const label = fc.constantFrom('a', '中文', 'emoji 🐟', 'two words');
const codeSample = fc.constantFrom('![[inside.png]] [[wiki]]', '<!-- comment --> <br>', '[^note]: literal');

const fence = fc.tuple(fc.constantFrom('`', '~'), fc.integer({ min: 3, max: 4 }), codeSample)
  .map(([marker, width, sample]) => {
    const outer = marker.repeat(width);
    const inner = width === 4 ? marker.repeat(3) : (marker === '`' ? '~~~' : '```');
    return [`${outer}text`, `${inner}text`, sample, inner, outer].join('\n');
  });

const nestedList = fc.record({
  parent: label,
  children: fc.array(label, { minLength: 1, maxLength: 3 }),
  ordered: fc.boolean(),
  grandchild: fc.option(label, { nil: undefined }),
  continuation: fc.option(fc.constantFrom('more text', '`spanning\n![[inside.png]] <br>`'), { nil: undefined }),
}).map(({ parent, children, ordered, grandchild, continuation }) => {
  const marker = ordered ? '1.' : '-';
  const indent = ' '.repeat(marker.length + 1);
  const childLines = children.map(value => `${indent}- ${value}`);
  if (grandchild) childLines.splice(1, 0, `${indent}  - ${grandchild}`);
  const parentText = continuation ? `${parent} ${continuation.replaceAll('\n', '\n' + indent)}` : parent;
  return [`${marker} ${parentText}`, ...childLines].join('\n');
});

const codeBlock = fc.oneof(
  fence,
  fence.map(value => '- Fenced example\n  ' + value.replaceAll('\n', '\n  ')),
  codeSample.map(sample => '```' + sample + '``` same line'),
  codeSample.map(sample => `See \`multiline\n${sample}\ncode\`.`),
  label.map(value => `Claim[^note].\n\n[^note]: note\n  ~~~\n  ${value} [^note]\n  ~~~`),
);

const block = fc.oneof(
  codeBlock,
  nestedList,
  label.map(value => `${value} [[wiki]]<br>🐟`),
  label.map(value => `<!-- comment ${value} -->`),
  fc.constant('Claim[^note].\n\n[^note]: note text'),
  fc.constant('![[img.png]]'),
);

const documentFormat = fc.record({ frontmatter: fc.boolean(), eol: fc.constantFrom('\n', '\r\n'), title: label });

function document(blocks: string[], { frontmatter, eol, title }: { frontmatter: boolean; eol: string; title: string }) {
  const body = blocks.join('\n\n');
  return (frontmatter ? `---\ntitle: ${title}\n---\n\n${body}` : body).replaceAll('\n', eol);
}

const blocks = fc.array(block, { minLength: 0, maxLength: 7 });
const markdown = fc.tuple(blocks, documentFormat).map(([parts, format]) => document(parts, format));

function codeRegions(source: string) {
  const { body } = parseFrontmatter(source);
  const events = postprocess(parse().document().write(preprocess()(body, undefined, true)));
  return events.flatMap(([event, token]) =>
    event === 'enter' && (token.type === 'codeFenced' || token.type === 'codeText')
      ? [body.slice(token.start.offset, token.end.offset)] : []);
}

it('preserves CommonMark code fence and span bytes during normalization', () => {
  fc.assert(fc.property(blocks, codeBlock, blocks, documentFormat, (before, code, after, format) => {
    const source = document([...before, code, ...after], format);
    const expected = codeRegions(source);
    const outputs = [normalizeSimpleHtml(source).markdown, convertFootnotesToEndnotes(source), simplifyNestedLists(source)];
    for (const output of outputs) expect(codeRegions(output)).toEqual(expected);
  }), { numRuns });
});

it('maps every normalized offset monotonically and locates plan assets on source lines', () => {
  fc.assert(fc.property(blocks, documentFormat, (parts, format) => {
    const source = document(['![[first.png]]', ...parts, '![[last.png]]'], format);
    const { markdown, originalOffset } = normalizeSimpleHtml(source);
    let previous = 0;
    for (let i = 0; i <= markdown.length; i++) {
      const offset = originalOffset(i);
      if (!Number.isInteger(offset) || offset < previous || offset > source.length) {
        throw new Error(`Offset ${i} maps to ${offset}, expected an integer in [${previous}, ${source.length}]`);
      }
      previous = offset;
    }
    expect(previous).toBe(source.length);
    const lines = source.split('\n');
    for (const image of ['first', 'last']) {
      expect(originalOffset(markdown.indexOf(`![${image}](<${image}.png>)`))).toBe(source.indexOf(`![[${image}.png]]`));
    }
    const plan = createPlan(source);
    expect(plan.assets.filter(asset => ['first.png', 'last.png'].includes(asset.source)).map(({ source, line }) => [source, line]))
      .toEqual([['first.png', lines.findIndex(line => line.startsWith('![[first.png]]')) + 1], ['last.png', lines.length]]);
  }), { numRuns });
});

it('is idempotent when simplifying nested lists or converting footnotes', () => {
  fc.assert(fc.property(markdown, source => {
    for (const transform of [simplifyNestedLists, convertFootnotesToEndnotes]) {
      const once = transform(source);
      expect(transform(once)).toBe(once);
    }
  }), { numRuns });
});

function listText(source: string): string[] {
  function collect(tokens: Token[], inList = false): string[] {
    return tokens.flatMap(token => {
      if (token.type === 'list') return (token as Tokens.List).items.flatMap(item => collect(item.tokens, true));
      if (token.type === 'blockquote') return collect((token as Tokens.Blockquote).tokens, inList);
      if (inList && (token.type === 'text' || token.type === 'paragraph')) {
        return [token.text.trim().replace(/\s+/g, ' ')];
      }
      return [];
    });
  }
  // A multiset counts duplicates and includes the prose of parents as well as leaves.
  return collect(marked.lexer(parseFrontmatter(source).body)).sort();
}

it('conserves every list item text, including duplicate leaves', () => {
  fc.assert(fc.property(blocks, nestedList, blocks, documentFormat, (before, list, after, format) => {
    const source = document([...before, list, ...after], format);
    expect(listText(simplifyNestedLists(source))).toEqual(listText(source));
  }), { numRuns });
});

// fast-check shrunk this to one child beneath an item with a multiline code span.
it('leaves a nested list intact when flattening would rewrite a multiline code span', () => {
  const source = '- a `spanning\n  ![[inside.png]] <br>`\n  - a';
  expect(simplifyNestedLists(source)).toBe(source);
});

// Reduced from a failing document with this fence followed by a second fence.
it('keeps an indented fence after a footnote definition out of the endnotes', () => {
  const fence = '  ~~~\n  [^note]\n  ~~~';
  const source = 'Claim[^note].\n\n[^note]: note\n' + fence;
  expect(convertFootnotesToEndnotes(source)).toBe('Claim[1].\n\n' + fence + '\n\n---\n\n[1] note\n');
});

it('documents the Marked 18 boundary after a closing fence with tab whitespace', () => {
  const fence = '```text\nexample\n ```\t';
  const source = fence + '\n\n![[outside.png]]';
  // CommonMark closes on line 3, so the image is normalized as prose. Marked
  // 18 includes it in the code token, so createPlan has no image asset here.
  expect(codeRegions(source)).toEqual([fence]);
  const plan = createPlan(source);
  expect(plan.markdown).toBe(fence + '\n\n![outside](<outside.png>)');
  expect(plan.assets).toEqual([]);
});
