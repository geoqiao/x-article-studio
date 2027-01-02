import { createArticlePlan } from './article-plan';
import { markupTokens } from './markup-tokens';
import type { PlanOptions, TableMode } from './types';

export { MAX_MARKDOWN_LENGTH, safeFileStem, shellPipeLines } from './article-plan';

export function createPlan(source: string, tableMode?: TableMode, titleOverride?: string, documentPath?: string, options?: PlanOptions) {
  return createArticlePlan(markupTokens, source, tableMode, titleOverride, documentPath, options);
}
