import { describe, expect, it } from 'vitest';
import { convertFootnotesToEndnotes, fencedLines, normalizeSimpleHtml, wikilinkLines } from '../src/normalize';
import { createPlan } from '../src/plan';

describe('normalization of Markdown code', () => {
  it('preserves fence examples until a matching closing fence with only trailing whitespace', () => {
    const code = [
      '````markdown',
      '````js',
      '![[example.png]]',
      '```',
      '~~~~',
      '```` trailing text',
      '[[example note]]',
      '`````  ',
    ].join('\n');
    const plan = createPlan(code + '\n\n[[outside]]\n\n![[real.png]]');

    expect(plan.markdown).toBe(code + '\n\n[[outside]]\n\n![real](<real.png>)');
    expect(plan.assets.map(({ source, line }) => [source, line])).toEqual([['real.png', 12]]);
    expect(plan.issues.filter(issue => issue.id === 'wikilink').map(issue => issue.line)).toEqual([10]);
  });

  it('recognizes tab whitespace on the closing fence and preserves its bytes', () => {
    const code = '```markdown\n```js\n![[example.png]]\n```` \t';
    const source = code + '\n\n[[outside]]\n![[real.png]]';

    expect([...fencedLines(source)]).toEqual([1, 2, 3, 4]);
    expect(wikilinkLines(source)).toEqual([6]);
    expect(normalizeSimpleHtml(source).markdown).toBe(code + '\n\n[[outside]]\n![real](<real.png>)');
  });

  it('treats a line starting with a triple-backtick span as prose', () => {
    const source = '```![[literal.png]]``` inline\n\n[[outside]]\n\n![[real.png]]';
    const plan = createPlan(source);

    expect(plan.markdown).toBe('```![[literal.png]]``` inline\n\n[[outside]]\n\n![real](<real.png>)');
    expect(plan.assets.map(asset => asset.source)).toEqual(['real.png']);
    expect(plan.issues.filter(issue => issue.id === 'wikilink').map(issue => issue.line)).toEqual([3]);
  });

  it('preserves multiline code spans and keeps offsets tied to the source', () => {
    const code = 'See `code spanning\n![[inside-code.png]] [[literal]]\ntwo lines`';
    const source = '![[first.png]]\n\n' + code + '\n\n[[outside]]\n\n![[real.png]]';
    const plan = createPlan(source);

    expect(plan.markdown).toBe('![first](<first.png>)\n\n' + code + '\n\n[[outside]]\n\n![real](<real.png>)');
    expect(plan.assets.map(({ source, line }) => [source, line])).toEqual([['first.png', 1], ['real.png', 9]]);
    expect(plan.issues.filter(issue => issue.id === 'wikilink').map(issue => issue.line)).toEqual([7]);

    const { markdown, originalOffset } = normalizeSimpleHtml(source);
    const offsets = Array.from({ length: markdown.length + 1 }, (_, offset) => originalOffset(offset));
    expect(offsets.every((offset, index) => index === 0 || offset >= offsets[index - 1])).toBe(true);
    expect(originalOffset(markdown.indexOf(code))).toBe(source.indexOf(code));
    expect(originalOffset(markdown.length)).toBe(source.length);
  });

  it('keeps code spans in quotes and in separate GFM table cells', () => {
    const source = '> See `code spanning\n> ![[literal.png]]\n> two lines` and [[outside]]\n\n'
      + '| Code | Text |\n| --- | --- |\n| `![[literal.png]]` | [[outside again]] |';

    expect(normalizeSimpleHtml(source).markdown).toBe(source);
    expect(wikilinkLines(source)).toEqual([3, 7]);
  });

  it('maps every boundary through mixed deletions and insertions', () => {
    const source = '<!-- gone -->\n\nFirst<br>second\n\n![[real.png]]\n\nEnd';
    const { markdown, originalOffset } = normalizeSimpleHtml(source);
    const offsets = Array.from({ length: markdown.length + 1 }, (_, offset) => originalOffset(offset));
    expect(offsets.every((offset, index) => index === 0 || offset >= offsets[index - 1])).toBe(true);
    expect(['First', 'second', 'End'].map(text => originalOffset(markdown.indexOf(text)))).toEqual(
      ['First', 'second', 'End'].map(text => source.indexOf(text)),
    );
    expect(originalOffset(markdown.length)).toBe(source.length);
  });

  it('finds prose matches after an unfinished example inside a code span', () => {
    expect(wikilinkLines('`[[` [[outside]]')).toEqual([1]);
    expect(normalizeSimpleHtml('`![[` ![[real.png]]').markdown).toBe('`![[` ![real](<real.png>)');
  });

  it('keeps multiline code examples intact during footnote conversion', () => {
    const code = 'See `code spanning\n[^literal]: example\n[^a]\ntwo lines`';
    const source = 'Claim[^a].\n\n' + code + '\n\n[^a]: `actual note`';

    expect(convertFootnotesToEndnotes(source)).toBe('Claim[1].\n\n' + code + '\n\n---\n\n[1] `actual note`\n');
  });
});
