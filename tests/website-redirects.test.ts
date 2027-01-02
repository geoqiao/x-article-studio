import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unstable_defaultWranglerConfig, unstable_startWorker } from 'wrangler';
import apexConfig from '../cloudflare/apex/cloudflare.config';
import wwwConfig from '../cloudflare/www/cloudflare.config';

const guides = [
  '/x-article-tables',
  '/mermaid-diagrams-x-articles',
  '/markdown-images-x-articles',
  '/x-article-agent-skill',
];

describe('Cloudflare static asset redirects', () => {
  let assets: string;
  let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
  let origin: URL;

  beforeAll(async () => {
    assets = await mkdtemp(join(tmpdir(), 'article-studio-redirects-'));
    // Assemble the HTML and redirect assets without requiring a production build before tests.
    const publicFiles = ['_redirects', 'support.html', 'privacy.html', ...guides.map(path => path.slice(1) + '.html')];
    await Promise.all([
      copyFile(new URL('../index.html', import.meta.url), join(assets, 'index.html')),
      ...publicFiles.map(file => copyFile(new URL(`../public/${file}`, import.meta.url), join(assets, file))),
    ]);
    worker = await unstable_startWorker({
      compatibilityDate: apexConfig.worker.compatibilityDate,
      config: {
        ...unstable_defaultWranglerConfig,
        assets: {
          directory: assets,
          not_found_handling: apexConfig.worker.assets.notFoundHandling,
        },
      },
      dev: { server: { port: 0 }, inspector: false, persist: false },
    });
    origin = await worker.url;
  }, 15_000);

  afterAll(async () => {
    await worker?.dispose();
    if (assets) await rm(assets, { recursive: true, force: true });
  });

  it.each(['/', ...guides])('serves %s', async (path) => {
    const response = await worker.fetch(new URL(path, origin), { redirect: 'manual' });
    await response.body?.cancel();
    expect(response.status).toBe(200);
  });

  it.each([
    ['/index.html', '/'],
    ['/support.html', '/support'],
    ['/privacy.html', '/privacy'],
    ...guides.map(path => [path + '.html', path]),
    ['/x-article-agent-skill/', '/x-article-agent-skill'],
    ['/x-article-agent-skill.html?source=guide', '/x-article-agent-skill?source=guide'],
    ['/support.html?utm_source=guide&next=a%2Fb', '/support?utm_source=guide&next=a%2Fb'],
  ])('permanently redirects %s directly to %s', async (alias, destination) => {
    const response = await worker.fetch(new URL(alias, origin), { redirect: 'manual' });
    await response.body?.cancel();
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(destination);

    const target = await worker.fetch(new URL(destination, origin), { redirect: 'manual' });
    await target.body?.cancel();
    expect(target.status).toBe(200);
  });
});

it('redirects www to the HTTPS apex with the path and query intact', async () => {
  const worker = await unstable_startWorker({
    compatibilityDate: wwwConfig.worker.compatibilityDate,
    entrypoint: fileURLToPath(new URL(`../cloudflare/www/${wwwConfig.worker.entrypoint}`, import.meta.url)),
    dev: { server: { port: 0 }, inspector: false, persist: false },
  });
  try {
    const path = '/x-article-tables/?source=www&next=a%2Fb&tag=one&tag=two';
    const response = await worker.fetch(new URL(path, await worker.url), { redirect: 'manual' });
    await response.body?.cancel();
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe(`https://md2xarticle.com${path}`);
  } finally {
    await worker.dispose();
  }
}, 15_000);
