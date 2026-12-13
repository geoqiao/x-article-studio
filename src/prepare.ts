import DOMPurify from 'dompurify';
import { renderPreviewHtml } from '@kaitox/x-article';
import { COVER_KEY, createLocalFileResolver, fetchImageFile, MAX_TOTAL_BYTES, sha256, toBase64 } from './files';
import { normalizeImage, type NormalizedImage } from './images';
import { renderDiagram, renderTable } from './render';
import { safeFileStem } from './plan';
import { rewriteImageDestinations } from './portable';
import type { ArticlePlan, AssetProgress, AssetSpec, Issue, LocalAssetMap, PreparedArticle, PreparedAsset } from './types';

type CachedAsset = NormalizedImage & { input: File | string; sha256: string; base64: string };
export type AssetCache = Map<string, CachedAsset>;
const IMAGE_CONCURRENCY = 6;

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

export async function prepareArticle(plan: ArticlePlan, files: LocalAssetMap, documentPath: string, onProgress: (p: AssetProgress) => void, signal: AbortSignal, cache: AssetCache = new Map()): Promise<PreparedArticle> {
  const issues: Issue[] = [...plan.issues];
  const assets: PreparedAsset[] = [];
  const bundleAssets: PreparedArticle['bundle']['assets'] = [];
  // A cover chosen in the app takes precedence over the frontmatter path.
  const coverSource = files.has(COVER_KEY) ? COVER_KEY : plan.cover?.source;
  const coverSpec: AssetSpec | undefined = coverSource ? { id: 'cover', source: coverSource, label: 'Cover', kind: 'cover', line: plan.cover?.line ?? 1 } : undefined;
  const sources = plan.assets.filter(asset => asset.kind === 'image').map(asset => asset.source);
  if (coverSource) sources.push(coverSource);
  const resolveLocalFile = createLocalFileResolver(files, documentPath, sources);
  for (const key of cache.keys()) if (key !== COVER_KEY && !plan.assets.some(asset => asset.source === key)) cache.delete(key);
  if (!coverSpec) cache.delete(COVER_KEY);
  let total = 0;
  let cover: PreparedAsset | undefined;
  let bundleCover: PreparedArticle['bundle']['cover'];
  const abort = () => { disposeAssets(cover ? [...assets, cover] : assets); throw new DOMException('Preparation cancelled.', 'AbortError'); };

  async function prepareAsset(spec: AssetSpec, cacheKey: string): Promise<{ cached: CachedAsset } | { error: unknown; reason: AssetProgress['reason'] }> {
    let reason: AssetProgress['reason'];
    try {
      const isCover = spec.kind === 'cover';
      const file = spec.kind === 'image' || isCover ? resolveLocalFile(spec.source) : undefined;
      const input = spec.kind === 'mermaid' ? `mermaid:${spec.code}`
        : spec.kind === 'table' ? `table:${JSON.stringify([spec.headers, spec.rows])}`
        : file || spec.source;
      const cached = cache.get(cacheKey);
      if (cached?.input === input) return { cached };
      cache.delete(cacheKey);
      let blob: Blob;
      if (spec.kind === 'mermaid') blob = await renderDiagram(spec.code || '', signal);
      else if (spec.kind === 'table') blob = await renderTable(spec.headers || [], spec.rows || [], signal);
      else if (file) blob = file;
      else if (/^https?:\/\//i.test(spec.source)) blob = await fetchImageFile(spec.source, signal);
      else {
        reason = 'missing-file';
        throw new Error(isCover ? 'Cover file not selected. Choose the cover or match its folder.' : 'Image file not selected. Choose the file or match its folder.');
      }
      signal.throwIfAborted();
      const normalized = await normalizeImage(blob, spec.label, spec.kind === 'mermaid' ? { articleDiagram: true, signal } : undefined);
      signal.throwIfAborted();
      const hash = await sha256(normalized.blob);
      signal.throwIfAborted();
      return { cached: { ...normalized, input, sha256: hash, base64: await toBase64(normalized.blob) } };
    } catch (error) {
      return { error, reason };
    }
  }

  const specs = coverSpec ? [...plan.assets, coverSpec] : plan.assets;
  const pending: ReturnType<typeof prepareAsset>[] = [];
  let next = 0;
  for (const spec of specs) {
    if (signal.aborted) abort();
    // Bound both active work and buffered results. Generated assets still render
    // serially, and all byte limits and output are applied in document order.
    while (!signal.aborted && next < specs.length && pending.length < IMAGE_CONCURRENCY) {
      const candidate = specs[next];
      const generated = candidate.kind === 'mermaid' || candidate.kind === 'table';
      if (generated && pending.length) break;
      next++;
      onProgress({ id: candidate.id, state: 'preparing' });
      if (signal.aborted) abort();
      pending.push(prepareAsset(candidate, candidate.kind === 'cover' ? COVER_KEY : candidate.source));
      if (generated) break;
    }
    const result = await pending.shift()!;
    if (signal.aborted) abort();
    const isCover = spec.kind === 'cover';
    try {
      if ('error' in result) throw result.error;
      cache.set(isCover ? COVER_KEY : spec.source, result.cached);
      const { blob, width, height, sha256: hash, base64, note, diagram } = result.cached;
      if (total + blob.size > MAX_TOTAL_BYTES) throw new Error('Images exceed 20 MiB in total. Resize or remove an image.');
      if (note) issues.push({ id: `converted-${spec.id}`, severity: 'warning', message: note, line: spec.line });
      total += blob.size;
      const mime = blob.type;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
      const fileName = `${spec.id}-${hash.slice(0, 8)}.${ext}`;
      const prepared: PreparedAsset = { spec, blob, url: URL.createObjectURL(blob), width, height, fileName, sha256: hash, diagram };
      if (isCover) {
        cover = prepared;
        bundleCover = { source: COVER_KEY, fileName, mime, base64, sha256: hash };
        // X shows article covers in a wide 5:2 frame and crops anything else.
        if (Math.abs(width / height - 2.5) > 0.05) issues.push({ id: 'cover-ratio', severity: 'warning', message: `The cover is ${width} × ${height}. X shows covers at about 5:2, so check its crop in X.`, line: spec.line });
      } else {
        assets.push(prepared);
        bundleAssets.push({ source: spec.source, fileName, mime, base64, sha256: hash });
        if ((diagram?.contentWidth ?? width) > 2400 || height > 5000) issues.push({ id: `readability-${spec.id}`, severity: 'warning', message: `Check “${spec.label}” at phone width; large images can make labels hard to read.`, line: spec.line });
        if (diagram?.paddedWidth && diagram.contentWidth / diagram.paddedWidth < 2 / 3) {
          issues.push({ id: `tall-${spec.id}`, severity: 'warning', message: 'White space was added so X can show the whole diagram. Text may look small on phones. Try shorter labels or split the diagram into stages.', line: spec.line });
        }
      }
      onProgress({ id: spec.id, state: 'ready' });
    } catch (error) {
      if (signal.aborted) abort();
      const message = error instanceof Error ? error.message : 'Asset preparation failed.';
      // A missing cover never blocks the article: the draft is created without one.
      issues.push(isCover
        ? { id: 'prepare-cover', severity: 'warning', message: `Cover not attached, so the draft will have none. ${message}`, line: spec.line }
        : { id: `prepare-${spec.id}`, severity: 'error', message, line: spec.line });
      onProgress({ id: spec.id, state: 'error', message, reason: 'error' in result ? result.reason : undefined });
    }
  }
  if (signal.aborted) abort();
  return { plan, assets, cover, issues, previewHtml: safePreview(plan, assets), bundle: { schemaVersion: 1, jobId: crypto.randomUUID(), title: plan.title, markdown: plan.markdown, assets: bundleAssets, createdAt: new Date().toISOString(), ...(bundleCover ? { cover: bundleCover } : {}) } };
}

export function disposeAssets(assets: PreparedAsset[]): void { for (const asset of assets) URL.revokeObjectURL(asset.url); }

export function disposeArticle(article: PreparedArticle): void { disposeAssets(article.cover ? [...article.assets, article.cover] : article.assets); }

export async function exportArticle(prepared: PreparedArticle): Promise<Blob> {
  if (prepared.issues.some((i) => i.severity === 'error')) throw new Error('Resolve the blocking issues before exporting a complete article.');
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const destinations = new Map(prepared.assets.map((a) => [a.spec.source, `assets/${a.fileName}`]));
  const markdown = rewriteImageDestinations(prepared.bundle.markdown, destinations);
  for (const asset of prepared.cover ? [...prepared.assets, prepared.cover] : prepared.assets) {
    zip.file(`assets/${asset.fileName}`, asset.blob);
  }
  const coverField = prepared.cover ? `cover: assets/${prepared.cover.fileName}\n` : '';
  zip.file(`${safeFileStem(prepared.plan.title)}.md`, `---\ntitle: ${JSON.stringify(prepared.plan.title)}\n${coverField}---\n\n${markdown}`);
  zip.file('article-studio.json', JSON.stringify(prepared.bundle, null, 2));
  zip.file('compatibility.json', JSON.stringify({ checkedAt: prepared.bundle.createdAt, issues: prepared.issues }, null, 2));
  zip.file('README.txt', 'Prepared with md2xarticle.\nThe Markdown and assets/ folder are portable. Mermaid diagrams are static PNGs.\narticle-studio.json is the companion extension handoff bundle.\nNo content has been published by exporting this archive.\n');
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
