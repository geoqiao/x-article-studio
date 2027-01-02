import DOMPurify from 'dompurify';
import { renderPreviewHtml } from '@kaitox/x-article';
import type { ArticlePlan, PreparedAsset } from './types';

export function safePreview(plan: ArticlePlan, assets: PreparedAsset[] = [], { omitAssets = false } = {}): string {
  const urls = new Map(assets.map((a) => [a.spec.source, a.url]));
  const placements: string[] = [];
  let placement = 0;
  const html = renderPreviewHtml(plan.markdown, { title: plan.title || 'Untitled article', resolveImage: (src) => { placements.push(src); return urls.get(src); } })
    .replace(/<figure class="xp-fig">/g, () => {
      const source = placements[placement++];
      const asset = plan.assets.find((item) => item.source === source);
      return `<figure class="xp-fig"${asset ? ` data-asset-id="${asset.id}"` : ''}>`;
    })
    .replaceAll('图片加载中…', omitAssets
      ? 'Image placeholder. Use the editor to prepare article assets.'
      : 'Image not ready. Choose a file below or check the image details.')
    .replaceAll('（正文为空）', 'Your article preview will appear here.');
  // Sanitize third-party renderer output even when it currently escapes content.
  // Local-file previews have opaque origins and create blob:null/... URLs.
  // resolveImage above supplies only object URLs created from prepared assets.
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'iframe', 'form', 'input'], FORBID_ATTR: ['style'], ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|blob:(?:https?:\/\/|null\/)|[#/])/i });
}
