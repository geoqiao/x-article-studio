import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { beforeAll, describe, expect, it } from 'vitest';
import sourceManifest from '../extension/manifest.json';
import { version } from '../package.json';
import { runBuild, withBuildFixture } from './build-fixture';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const appMatch = 'https://md2xarticle.com/*';
const iconSizes = [16, 32, 48, 128] as const;
const extensionEntries = ['app-content.js', 'background.js', 'review.html', 'review.js', 'review.css', 'x-runner.js'];

async function validateStoreZip(bytes: Buffer) {
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  for (const path of ['manifest.json', 'THIRD_PARTY_NOTICES.txt', ...extensionEntries, ...iconSizes.map(size => `icons/icon-${size}.png`)]) {
    const entry = zip.file(path);
    assert(entry && (await entry.async('nodebuffer')).length > 0, `Missing or empty store ZIP entry: ${path}`);
  }
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
  assert.equal(manifest.manifest_version, 3, 'Store manifest must use MV3');
  assert.equal(manifest.version, version, 'Store manifest must match package.json version');
  assert.equal(manifest.version, sourceManifest.version, 'Store manifest must match source manifest version');
  assert.deepEqual(manifest.permissions, ['scripting'], 'Unexpected store API permissions');
  assert.deepEqual([...(manifest.host_permissions ?? [])].sort(), [appMatch, 'https://x.com/compose/articles*'], 'Unexpected store host permissions');
  assert.deepEqual(manifest.optional_permissions ?? [], [], 'Unexpected optional store API permissions');
  assert.deepEqual(manifest.optional_host_permissions ?? [], [], 'Unexpected optional store host permissions');
  assert.equal(manifest.content_scripts?.length, 1, 'Store manifest must have one content script');
  assert.deepEqual(manifest.content_scripts[0].matches, [appMatch], 'Unexpected store content script origins');
  assert.deepEqual(manifest.content_scripts[0].js, ['app-content.js'], 'Unexpected store content script files');
  assert.equal(manifest.background?.service_worker, 'background.js');
  assert.equal(manifest.options_ui?.page, 'review.html');
  return { zip, manifest };
}

describe('Article Studio extension build', () => {
  it('produces an unpacked MV3 extension and downloadable archive', () => withBuildFixture(async cwd => {
    await runBuild(cwd, 'build:extension');
    const manifestPath = resolve(cwd, 'dist-extension/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['scripting']);
    expect(manifest.host_permissions).not.toContain('<all_urls>');
    expect(manifest.host_permissions).not.toContain('*://*/*');
    expect(manifest.content_scripts[0].matches).toEqual(
      expect.arrayContaining(['http://localhost:4318/*', 'http://127.0.0.1:4318/*']),
    );
    for (const file of extensionEntries) {
      expect(existsSync(resolve(cwd, 'dist-extension', file))).toBe(true);
    }
    expect(readFileSync(resolve(cwd, 'dist-extension/THIRD_PARTY_NOTICES.txt'), 'utf8')).toBe(
      readFileSync(resolve(cwd, 'public/THIRD_PARTY_NOTICES.txt'), 'utf8'),
    );
    const archive = resolve(cwd, 'public/article-studio-bridge.zip');
    expect(statSync(archive).size).toBeGreaterThan(0);
  }), 30_000);
});

describe('Chrome Web Store archive', () => {
  let bytes: Buffer;
  beforeAll(async () => {
    bytes = await withBuildFixture(async cwd => {
      await runBuild(cwd, 'build:store');
      return readFileSync(resolve(cwd, `extension/store/article-studio-${version}.zip`));
    });
  }, 30_000);

  it('packages matching icons and restricts the store companion to the production website', async () => {
    const { zip, manifest } = await validateStoreZip(bytes);
    for (const size of iconSizes) {
      const path = `icons/icon-${size}.png`;
      expect(manifest.icons[size]).toBe(path);
      expect(manifest.action.default_icon[size]).toBe(path);
      const bytes = await zip.file(path)!.async('nodebuffer');
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
      expect(bytes.equals(readFileSync(resolve(projectRoot, 'extension', path)))).toBe(true);
    }
    console.info(`Store ZIP v${manifest.version}: ${bytes.length} bytes, ${Object.values(zip.files).filter(file => !file.dir).length} files, MV3, allowlisted permissions`);
  });

  it('rejects a store ZIP missing review.js', async () => {
    const zip = await JSZip.loadAsync(bytes);
    zip.remove('review.js');
    const broken = await zip.generateAsync({ type: 'nodebuffer' });
    await expect(validateStoreZip(broken)).rejects.toThrow('Missing or empty store ZIP entry: review.js');
  });

  it.each([
    ['host_permissions', '<all_urls>', 'Unexpected store host permissions'],
    ['host_permissions', 'http://localhost:4318/*', 'Unexpected store host permissions'],
    ['optional_host_permissions', 'http://127.0.0.1:4318/*', 'Unexpected optional store host permissions'],
  ])('rejects %s containing %s', async (field, permission, message) => {
    const zip = await JSZip.loadAsync(bytes);
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
    manifest[field] = [...(manifest[field] ?? []), permission];
    zip.file('manifest.json', JSON.stringify(manifest));
    const broken = await zip.generateAsync({ type: 'nodebuffer' });
    await expect(validateStoreZip(broken)).rejects.toThrow(message);
  });
});
