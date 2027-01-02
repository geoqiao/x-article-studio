import { markupTokens } from './markup-tokens';
import * as normalize from './normalize-markup';

export const { normalizeLineEndings } = normalize;
export const fencedLines = (source: string) => normalize.fencedLines(source, markupTokens);
export const normalizeSimpleHtml = (source: string) => normalize.normalizeSimpleHtml(source, markupTokens);
export const wikilinkLines = (source: string) => normalize.wikilinkLines(source, markupTokens);
export const footnoteLines = (source: string) => normalize.footnoteLines(source, markupTokens);
export const simplifyNestedLists = (source: string) => normalize.simplifyNestedLists(source, markupTokens);
export const convertFootnotesToEndnotes = (source: string) => normalize.convertFootnotesToEndnotes(source, markupTokens);
