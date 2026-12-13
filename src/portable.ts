import { Lexer, marked, type Token, type Tokens } from 'marked';

/** Rewrite parsed image destinations only; leave matching text/code untouched. */
export function rewriteImageDestinations(markdown: string, destinations: Map<string, string>): string {
  function replaceChildren(raw: string, children: Token[]): string {
    let out = '';
    let cursor = 0;
    for (const child of children) {
      const start = raw.indexOf(child.raw, cursor);
      if (start < 0) continue;
      out += raw.slice(cursor, start) + rewrite(child);
      cursor = start + child.raw.length;
    }
    return out + raw.slice(cursor);
  }
  function rewrite(token: Token): string {
    if (token.type === 'image') {
      const image = token as Tokens.Image;
      const target = destinations.get(image.href);
      if (!target) return token.raw;
      // Marked's text has already lost the escapes around square brackets.
      // Read the original label with the same grammar that parsed the image.
      const { link, reflink, nolink } = Lexer.rules.inline.normal;
      const inline = link.exec(image.raw);
      if (inline?.[0] === image.raw) {
        const start = inline[1].length + 4;
        const destination = start + /^\s*/.exec(image.raw.slice(start))![0].length;
        return image.raw.slice(0, destination) + `<${target}>` + image.raw.slice(destination + inline[2].length);
      }
      if (inline) return `![${inline[1]}](<${target}>)`; // Marked trimmed an extra closing parenthesis.
      const reference = reflink.exec(image.raw) ?? nolink.exec(image.raw);
      if (!reference) return image.raw;
      const title = image.title ? ' "' + image.title.replace(/[\\"]/g, '\\$&') + '"' : '';
      return `![${reference[1]}](<${target}>${title})`;
    }
    if (token.type === 'code' || token.type === 'codespan') return token.raw;
    if ('tokens' in token && Array.isArray(token.tokens)) return replaceChildren(token.raw, token.tokens);
    return token.raw;
  }
  return replaceChildren(markdown, marked.lexer(markdown));
}
