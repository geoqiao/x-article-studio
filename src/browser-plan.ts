import { createArticlePlan } from './article-plan';
import type { PlanOptions, TableMode } from './types';

// Obsidian links/embeds and footnotes need offsets from the full Markdown parser.
export function needsMarkupTokenizer(source: string): boolean {
  return source.includes('[[') || source.includes('[^');
}

export async function loadMarkupTokenizer() {
  return (await import('./markup-tokens')).markupTokens;
}

export async function planBrowserDocument(
  source: string,
  format: TableMode,
  title?: string,
  path?: string,
  settings?: PlanOptions,
) {
  const tokenize = needsMarkupTokenizer(source) ? await loadMarkupTokenizer() : undefined;
  return createArticlePlan(tokenize, source, format, title, path, settings);
}
