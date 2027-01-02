import { parse, postprocess, preprocess } from "micromark";
import { gfmTable } from "micromark-extension-gfm-table";

export function* markupTokens(source: string) {
  // Use source positions so container prefixes and multiline spans keep their
  // original offsets. Parse GFM table cells separately, as in the article lexer.
  const parser = parse({ extensions: [gfmTable()] });
  const events = postprocess(parser.document().write(preprocess()(source, undefined, true)));
  for (const [event, token] of events) {
    if (event === 'enter') yield token;
  }
}
