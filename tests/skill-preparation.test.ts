import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { SAMPLE } from '../src/sample';

const run = promisify(execFile);
const prepare = fileURLToPath(new URL('../skills/md2xarticle/scripts/prepare.mjs', import.meta.url));

it('preflights the editor sample article with real PNG assets and no browser', async () => {
  const root = await mkdtemp(join(tmpdir(), 'article-skill-sample-'));
  try {
    const article = join(root, 'sample.md');
    const cover = join(root, 'cover.png');
    const image = join(root, 'assets', 'workflow.png');
    const png = new URL('../public/og/md2xarticle.png', import.meta.url);
    await mkdir(join(root, 'assets'));
    await Promise.all([writeFile(article, SAMPLE), copyFile(png, image), copyFile(png, cover)]);
    const { stdout, stderr } = await run(process.execPath, [prepare, article], {
      env: { PATH: root, TMPDIR: root, TMP: root, TEMP: root },
    });
    expect(stderr).toBe('');
    expect(JSON.parse(stdout)).toEqual({
      ok: true, article, loaded: article, url: 'https://md2xarticle.com/', images: [image],
      cover, coverInput: cover, coverCandidates: [], transforms: [], problems: [], warnings: [], notes: [],
    });
    expect(await readFile(article, 'utf8')).toBe(SAMPLE);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('refuses to stage distinct paths that resolve to the same fallback file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'article-skill-paths-'));
  try {
    const article = join(root, 'article.md');
    await mkdir(join(root, 'one/shared'), { recursive: true });
    await writeFile(join(root, 'one/shared/photo.png'), 'first');
    await writeFile(article, '![First](one/shared/photo.png)\n\n![Second](two/shared/photo.png)');
    await expect(run(process.execPath, [prepare, article], { env: { ...process.env, TMPDIR: root } }))
      .rejects.toMatchObject({ code: 1, stdout: expect.stringContaining('Several image paths match') });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('resolves percent-encoded Markdown destinations once on disk', async () => {
  const root = await mkdtemp(join(tmpdir(), 'article-skill-percent-'));
  try {
    const article = join(root, 'article.md');
    await writeFile(join(root, 'chart%20one.png'), 'literal percent');
    await writeFile(join(root, 'chart one.png'), 'literal space');
    await writeFile(article, '![Percent](chart%2520one.png)\n\n![Space](chart%20one.png)');
    const { stdout } = await run(process.execPath, [prepare, article], { env: { ...process.env, TMPDIR: root } });
    expect(JSON.parse(stdout).images.map((path: string) => basename(path))).toEqual(['chart%20one.png', 'chart one.png']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('returns downloaded and local file paths in article order without generating browser code', async () => {
  const root = await mkdtemp(join(tmpdir(), 'article-skill-test-'));
  const article = join(root, 'article.md');
  const completed: string[] = [];
  let active = 0;
  let peak = 0;
  let releaseFirst!: () => void;
  const gate = new Promise<void>(resolve => { releaseFirst = resolve; });
  const server = createServer(async (request, response) => {
    peak = Math.max(peak, ++active);
    if (request.url === '/1.png') await gate;
    completed.push(request.url!);
    if (request.url === '/6.png') releaseFirst();
    active--;
    response.writeHead(200, { 'Content-Type': 'image/png' }).end('fixture ' + request.url);
  });
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing loopback port.');
    const references = Array.from({ length: 8 }, (_, index) => `![Image](http://127.0.0.1:${address.port}/${index + 1}.png)`);
    references.splice(1, 0, '![Local](local.png)');
    await Promise.all([
      writeFile(article, '# Skill smoke test\n\n' + references.join('\n\n')),
      writeFile(join(root, 'local.png'), 'local bytes'),
      writeFile(join(root, 'cover.png'), 'cover bytes'),
    ]);
    const { stdout } = await run(process.execPath, [prepare, article], {
      timeout: 3_000, env: { ...process.env, TMPDIR: root, TMP: root, TEMP: root },
    });
    const result = JSON.parse(stdout);
    expect(completed.indexOf('/6.png')).toBeLessThan(completed.indexOf('/1.png'));
    expect(peak).toBeLessThanOrEqual(6);
    const expected = Array.from({ length: 8 }, (_, index) => `remote-${index + 1}-${index + 1}.png`);
    expected.splice(1, 0, 'local.png');
    expect(result.images.map((path: string) => basename(path))).toEqual(expected);
    expect(result).toMatchObject({
      ok: true,
      article,
      url: 'https://md2xarticle.com/',
      problems: [],
      cover: join(root, 'cover.png'),
      coverInput: join(root, 'cover.png'),
    });
    expect(result).not.toHaveProperty('create');
    expect(result).not.toHaveProperty('wait');
    const rewritten = await readFile(result.loaded, 'utf8');
    expect(rewritten).toContain('![Image](<remote/remote-1-1.png>)');
    expect(await readFile(result.images[0], 'utf8')).toBe('fixture /1.png');
    expect(await readFile(result.coverInput, 'utf8')).toBe('cover bytes');
  } finally {
    releaseFirst();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(root, { recursive: true, force: true });
  }
});

it('keeps a body image available to import when the same file is also the cover', async () => {
  const root = await mkdtemp(join(tmpdir(), 'article-skill-cover-'));
  try {
    const article = join(root, 'article.md');
    const cover = join(root, 'cover.png');
    await writeFile(cover, 'cover bytes');
    await writeFile(article, '# Article\n\n![Body image](cover.png)');
    const { stdout } = await run(process.execPath, [prepare, article], { env: { ...process.env, TMPDIR: root } });
    expect(JSON.parse(stdout)).toMatchObject({
      ok: true, loaded: article, images: [cover], cover, coverInput: cover, problems: [],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('leaves a remote frontmatter cover for the editor and reports no local cover input', async () => {
  const root = await mkdtemp(join(tmpdir(), 'article-skill-remote-cover-'));
  try {
    const article = join(root, 'article.md');
    const cover = 'https://example.invalid/cover.png';
    await writeFile(article, `---\ncover: ${cover}\n---\n# Article\n\nBody text.`);
    const { stdout } = await run(process.execPath, [prepare, article], { env: { ...process.env, TMPDIR: root } });
    expect(JSON.parse(stdout)).toMatchObject({
      ok: true, loaded: article, images: [], cover, coverInput: null, problems: [],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
