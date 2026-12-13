import { describe, expect, it, vi } from 'vitest';
import { allowedRemoteUrl, createLocalFileResolver, fetchImageFile, imageAttachmentKey, normalizePath, restoreLocalFiles, sniffImage } from '../src/files';
import { createPlan } from '../src/plan';
import type { LocalAssetMap } from '../src/types';

function resolveLocalFile(source: string, files: LocalAssetMap, documentPath?: string, sources?: string[]) {
  return createLocalFileResolver(files, documentPath, sources)(source);
}

describe('local image resolution', () => {
  it('resolves relative and URI-encoded paths against the selected Markdown folder', () => {
    const image = new File(['a'], 'hello world.png');
    const files = new Map([['notes/images/hello world.png', image]]);
    expect(resolveLocalFile('../images/hello%20world.png', files, 'notes/posts/article.md')).toBe(image);
    expect(normalizePath('./images\\photo.png')).toBe('images/photo.png');
  });
  it('rejects ambiguous names instead of selecting an arbitrary picture', () => {
    const files = new Map([['a/photo.png', new File(['a'], 'photo.png')], ['b/photo.png', new File(['b'], 'photo.png')]]);
    expect(() => resolveLocalFile('photo.png', files)).toThrow('More than one');
  });
  it('supports explicit replacement of a blocked remote URL', () => {
    const url = 'https://private.example/photo.png';
    const file = new File(['a'], 'photo.png');
    expect(resolveLocalFile(url, new Map([[url, file]]))).toBe(file);
  });
  it('matches an individual image to a longer Obsidian relative path', () => {
    const file = new File(['a'], 'screen shot.png');
    expect(resolveLocalFile('assets/article/screen%20shot.png', new Map([['screen shot.png', file]]), 'article.md')).toBe(file);
  });
  it('matches the innermost image folder as well as its parents', () => {
    const file = new File(['a'], 'photo.png');
    for (const key of ['article/photo.png', 'assets/article/photo.png', 'notes/posts/assets/article/photo.png']) {
      expect(resolveLocalFile('assets/article/photo.png', new Map([[key, file]]), 'post.md')).toBe(file);
    }
  });
  it('prefers a matching subfolder over an unrelated image with the same basename', () => {
    const correct = new File(['a'], 'photo.png');
    const other = new File(['b'], 'photo.png');
    expect(resolveLocalFile('assets/article/photo.png', new Map([['root/other/photo.png', other], ['article/photo.png', correct]]))).toBe(correct);
  });
  it('does not guess between duplicate filenames or distinct targets for a flat selection', () => {
    const file = new File(['a'], 'photo.png');
    const other = new File(['b'], 'photo.png');
    expect(() => resolveLocalFile('assets/photo.png', new Map([['a/photo.png', file], ['b/photo.png', other]]))).toThrow('More than one');
    expect(() => resolveLocalFile('a/photo.png', new Map([['photo.png', file]]), 'post.md', ['a/photo.png', 'b/photo.png'])).toThrow('Several image paths');
  });
  it('retains explicit choices and deduplicates aliases of one selected file', () => {
    const chosen = new File(['a'], 'wrong-name.png');
    const original = new File(['b'], 'photo.png');
    expect(resolveLocalFile('assets/photo.png', new Map([['assets/photo.png', chosen], ['photo.png', original]]))).toBe(chosen);
    expect(resolveLocalFile('assets/photo.png', new Map([['a/photo.png', original], ['b/photo.png', original]]))).toBe(original);
  });
  it('rejects traversal outside selected folder and executable schemes', () => {
    expect(() => normalizePath('../../private.png')).toThrow('escapes');
    expect(() => resolveLocalFile('javascript:alert(1)', new Map())).toThrow('relative image path');
  });

  it('asks for a choice when two document paths have the same two-level suffix', () => {
    const first = new File(['a'], 'photo.png');
    const second = new File(['b'], 'photo.png');
    const paths = ['one/shared/photo.png', 'two/shared/photo.png'];
    const files = new Map([['selected/shared/photo.png', first]]);
    const lookup = createLocalFileResolver(files, 'post.md', paths);
    for (const path of paths) expect(() => lookup(path)).toThrow('Several image paths');
    files.set(paths[0], first);
    files.set(paths[1], second);
    files.set(imageAttachmentKey(paths[0]), second);
    expect(createLocalFileResolver(files, 'post.md', paths)(paths[0])).toBe(second);
    files.delete(imageAttachmentKey(paths[0]));
    const resolved = createLocalFileResolver(files, 'post.md', paths);
    expect(resolved(paths[0])).toBe(first);
    expect(resolved(paths[1])).toBe(second);
  });

  it('rechecks conflicting automatic matches restored from an older draft', () => {
    const paths = ['one/shared/photo.png', 'two/shared/photo.png'];
    const file = new File(['old ambiguous selection'], 'photo.png');
    const entries: [string, File][] = [[paths[0], file], [paths[1], file], ['selected/shared/photo.png', file]];
    const resolve = createLocalFileResolver(restoreLocalFiles(entries, paths), '', paths);
    for (const path of paths) expect(() => resolve(path)).toThrow('Several image paths');
  });

  it('does not reuse a selected exact match for a different path during suffix fallback', () => {
    const exact = 'one/shared/photo.png';
    const other = 'two/shared/photo.png';
    const file = new File(['a'], 'photo.png');
    const resolve = createLocalFileResolver(new Map([[exact, file]]), 'post.md', [exact, other]);
    expect(resolve(exact)).toBe(file);
    expect(() => resolve(other)).toThrow('Several image paths');
  });

  it('decodes Markdown destinations once and leaves literal percent signs in picker paths', () => {
    const literal = new File(['literal percent'], 'one%20two.png');
    const space = new File(['space'], 'one two.png');
    const path = 'root%20literal/post.md';
    const files = new Map([
      ['root%20literal/assets/one%20two.png', literal],
      ['root%20literal/assets/one two.png', space],
      ['assets/one%20two.png', literal],
    ]);
    const sources = createPlan('![A](assets/one%2520two.png)\n\n![B](assets/one%20two.png)').assets.map(asset => asset.source);
    const resolve = createLocalFileResolver(files, path, sources);
    expect(sources.map(resolve)).toEqual([literal, space]);
    expect(resolveLocalFile(sources[0], new Map([['selected/assets/one two.png', space]]), path)).toBeUndefined();
    expect(resolveLocalFile(sources[0], new Map([['selected/assets/one%20two.png', literal]]), path)).toBe(literal);
    expect(resolveLocalFile(sources[1], new Map([['selected/assets/one%20two.png', literal]]), path)).toBeUndefined();
  });

  it('keeps all 40 image lookup results identical with and without the large-directory index', () => {
    const files: LocalAssetMap = new Map();
    const references = Array.from({ length: 40 }, (_, i) => `gallery/set/photo-${i}.png`);
    for (const [i, path] of references.entries()) {
      const file = new File([String(i)], `photo-${i}.png`);
      if (i === 39) continue; // No bucket for this filename.
      if (i === 38) files.set('other/' + path, new File(['ambiguous'], file.name));
      files.set(i === 0 ? path : 'selected/' + path, file);
    }
    files.set('other/' + references[0], new File(['must lose to exact match'], 'photo-0.png'));
    const plan = createPlan(references.map((path, i) => `![Photo ${i}](${path})`).join('\n\n'));
    const sources = plan.assets.map(asset => asset.source);
    const results = (selection: LocalAssetMap, index: boolean) => {
      const lookup = createLocalFileResolver(selection, 'post.md', sources, index);
      return sources.map(source => {
        try { return lookup(source); }
        catch (error) { return (error as Error).message; }
      });
    };
    const large = new Map(files);
    for (let i = 0; large.size < 2_000; i++) large.set(`other/noise-${i}.png`, new File(['noise'], `noise-${i}.png`));
    expect(files.size).toBeLessThan(64);
    const expected = results(files, false);
    expect(expected[0]).toBe(files.get(references[0]));
    expect(expected[37]).toBe(files.get('selected/' + references[37]));
    expect(expected[38]).toMatch(/More than one/);
    expect(expected[39]).toBeUndefined();
    expect(results(files, true)).toEqual(expected);
    expect(results(large, false)).toEqual(expected);
    expect(results(large, true)).toEqual(expected);
  });
});

describe('image input validation', () => {
  it('recognizes image bytes regardless of the declared MIME type', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(await sniffImage(new Blob([bytes], { type: 'application/octet-stream' }))).toBe('image/png');
    // SVG is accepted as text and later drawn as an image, where scripts never run.
    expect(await sniffImage(new Blob(['<?xml version="1.0"?>\n<!-- c -->\n<svg xmlns="http://www.w3.org/2000/svg" onload="bad()"/>'], { type: 'image/png' }))).toBe('image/svg+xml');
    await expect(sniffImage(new Blob(['GIF89a'], { type: 'image/gif' }))).rejects.toThrow('GIF');
    await expect(sniffImage(new Blob(['<html></html>'], { type: 'image/svg+xml' }))).rejects.toThrow('PNG, JPEG, WebP, or SVG');
  });
  it.each(['http://127.0.0.1/a', 'http://10.0.0.1/a', 'http://172.17.0.1/a', 'http://192.168.1.1/a', 'http://[::1]/a', 'file:///tmp/a', 'https://name:pass@example.com/a'])('does not fetch private or credential-bearing URL %s', (url) => {
    expect(() => allowedRemoteUrl(url)).toThrow();
  });
  it('accepts a public HTTPS image URL', () => {
    expect(allowedRemoteUrl('https://images.example.com/a.png').hostname).toBe('images.example.com');
  });

  it('offers a recovery action when a download times out', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })));
    try {
      const request = expect(fetchImageFile('https://images.example.com/a.png')).rejects.toThrow('Image download timed out. Retry or attach a local file.');
      await vi.advanceTimersByTimeAsync(15_000);
      await request;
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
