import type { LocalAssetMap } from './types';

/** Largest image handed to X; bigger pictures are downscaled to fit. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Largest source file accepted before downscaling. */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
/** Attachment key and bundle source for a cover chosen in the app instead of frontmatter. */
export const COVER_KEY = 'studio-cover://cover';

/** File picker keys are literal filesystem paths. Decode Markdown destinations separately. */
export function normalizePath(value: string): string {
  const parts: string[] = [];
  for (const part of value.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) throw new Error('Image path escapes the selected folder.');
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const ATTACHMENT_PREFIX = 'studio-attachment:';

export function imageAttachmentKey(source: string): string {
  return ATTACHMENT_PREFIX + source;
}

export function imageAttachmentSource(key: string): string {
  return key.startsWith(ATTACHMENT_PREFIX) ? key.slice(ATTACHMENT_PREFIX.length) : key;
}

function decodeDestination(source: string): string {
  try { return decodeURIComponent(source); } catch { return source; }
}

function localCandidates(source: string, directory: string): string[] {
  const path = decodeDestination(source);
  const rootPath = normalizePathIfValid(path);
  const candidates = new Set<string>();
  if (directory) candidates.add(normalizePath(directory + path));
  if (rootPath !== undefined) candidates.add(rootPath);
  if (!candidates.size) throw new Error('Image path escapes the selected folder.');
  return [...candidates];
}

function normalizePathIfValid(path: string): string | undefined {
  try { return normalizePath(path); } catch { return undefined; }
}

function reversePath(path: string): string[] {
  return path.split('/').reverse();
}

function suffixLength(actual: string[], expected: string[]): number {
  let count = 0;
  while (count < actual.length && actual[count] === expected[count]) count++;
  return count;
}

/** Older drafts saved automatic matches under each Markdown source as well as the selected file path. */
export function restoreLocalFiles(entries: [string, File][], sources: string[]): LocalAssetMap {
  const files = new Map(entries);
  const aliases = new Map<File, string[]>();
  for (const source of sources) {
    const file = files.get(source);
    if (!file || SCHEME.test(source)) continue;
    const keys = aliases.get(file) ?? [];
    keys.push(source);
    aliases.set(file, keys);
  }
  for (const keys of aliases.values()) {
    // An older draft may have saved an ambiguous automatic match as two exact
    // source aliases. Let the current resolver review the original picker paths.
    const paths = new Set(keys.map(key => normalizePathIfValid(decodeDestination(key))));
    if (paths.size > 1) for (const key of keys) files.delete(key);
  }
  for (const source of sources) {
    const file = files.get(source);
    if (file && !SCHEME.test(source) && decodeDestination(source) === source) {
      files.set(imageAttachmentKey(source), file);
    }
  }
  return files;
}

/** Reuse one lookup per article or folder selection. Small selections use a direct scan. */
export function createLocalFileResolver(files: LocalAssetMap, documentPath = '', sources: string[] = [], index = true) {
  const directory = documentPath.slice(0, documentPath.lastIndexOf('/') + 1);
  const references = new Map<string, string[]>();
  const byBasename = new Map<string, string[]>();
  for (const source of sources) {
    if (SCHEME.test(source) || references.has(source)) continue;
    try {
      const paths = localCandidates(source, directory);
      references.set(source, paths);
      const basename = reversePath(paths[0])[0];
      const group = byBasename.get(basename) ?? [];
      group.push(source);
      byBasename.set(basename, group);
    } catch { /* Report an invalid path only when resolving that image. */ }
  }

  type Entry = { file: File; parts: string[] };
  let entries: Entry[] | undefined;
  let buckets: Map<string, Entry[]> | undefined;
  function selectedEntries(basename: string): Entry[] {
    if (!entries) {
      entries = [];
      if (index && files.size >= 64) buckets = new Map();
      for (const [path, file] of files) {
        if (SCHEME.test(path)) continue;
        const parts = reversePath(normalizePath(path));
        const entry = { file, parts };
        entries.push(entry);
        if (buckets) {
          const bucket = buckets.get(parts[0]) ?? [];
          bucket.push(entry);
          buckets.set(parts[0], bucket);
        }
      }
    }
    return buckets?.get(basename) ?? entries;
  }

  function explicitFile(source: string) {
    return files.get(imageAttachmentKey(source)) ?? (SCHEME.test(source) ? files.get(source) : undefined);
  }

  return (source: string): File | undefined => {
    const explicit = explicitFile(source);
    if (explicit) return explicit;
    if (/^https?:\/\//i.test(source)) return undefined;
    if (SCHEME.test(source)) throw new Error('Use a relative image path, an HTTPS URL, or attach a replacement file.');
    const candidates = references.get(source) ?? localCandidates(source, directory);
    const exact = files.get(candidates[0]);
    if (exact) return exact;

    const expected = candidates.map(reversePath);
    const basename = expected[0][0];
    let best = 0;
    let matches: Entry[] = [];
    const rootFile = candidates.length > 1 ? files.get(candidates[1]) : undefined;
    if (rootFile) {
      best = expected[1].length;
      matches = [{ file: rootFile, parts: expected[1] }];
    } else {
      for (const entry of selectedEntries(basename)) {
        const score = Math.max(...expected.map(parts => suffixLength(entry.parts, parts)));
        if (!score || score < best) continue;
        if (score > best) { best = score; matches = []; }
        matches.push(entry);
      }
    }
    const unique = new Set(matches.map(entry => entry.file));
    if (unique.size > 1) throw new Error('More than one selected file matches this path. Attach the correct image using Replace.');
    if (!matches.length) return undefined;

    for (const other of byBasename.get(basename) ?? []) {
      const otherPaths = references.get(other)!;
      if (other === source || otherPaths[0] === candidates[0]) continue;
      const otherExact = explicitFile(other) ?? otherPaths.map(path => files.get(path)).find(Boolean);
      if (otherExact ? unique.has(otherExact) : matches.some(({ parts }) =>
        otherPaths.some(path => suffixLength(parts, reversePath(path)) >= best))) {
        throw new Error('Several image paths match this selected file. Select their parent folder or choose each image with Replace.');
      }
    }
    return matches[0].file;
  };
}

export function allowedRemoteUrl(source: string): URL {
  const url = new URL(source);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Use a public HTTP/HTTPS image URL without embedded credentials.');
  const h = url.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '[::1]' || h.startsWith('[') || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^\d+$/.test(h)) throw new Error('Private-network image URLs are not fetched. Attach the image as a local file.');
  return url;
}

export async function fetchImageFile(source: string, signal?: AbortSignal): Promise<Blob> {
  const url = allowedRemoteUrl(source);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'error', signal: controller.signal, referrerPolicy: 'no-referrer' });
    if (!response.ok || !response.body) throw new Error(`Image server returned HTTP ${response.status}.`);
    if (Number(response.headers.get('content-length')) > MAX_SOURCE_BYTES) throw new Error('Image is larger than 40 MiB.');
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_SOURCE_BYTES) { await reader.cancel(); throw new Error('Image is larger than 40 MiB.'); }
      chunks.push(new Uint8Array(value));
    }
    return new Blob(chunks, { type: response.headers.get('content-type')?.split(';')[0] || '' });
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('Image download timed out. Retry or attach a local file.');
    if (error instanceof TypeError) throw new Error('Could not download this image (network, CORS or login restriction). Retry or attach a local file.');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}

/** The real image type from the bytes; file names and declared types are not trusted. */
export async function sniffImage(blob: Blob): Promise<string> {
  const b = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  if (b.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v)) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  if (String.fromCharCode(...b.slice(0, 3)) === 'GIF') throw new Error('GIF images are not supported. Export a PNG or JPEG frame instead.');
  const head = await blob.slice(0, 4096).text();
  if (/^\uFEFF?\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'image/svg+xml';
  throw new Error('Attach a PNG, JPEG, WebP, or SVG image. Other formats are not supported in this version.');
}

export async function sha256(blob: Blob): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16_384) binary += String.fromCharCode(...bytes.subarray(i, i + 16_384));
  return btoa(binary);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
