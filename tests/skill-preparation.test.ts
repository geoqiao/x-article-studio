import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const run = promisify(execFile);
const prepare = fileURLToPath(new URL('../skills/md2xarticle/scripts/prepare.mjs', import.meta.url));

it('prepares skill downloads and embedded uploads in article order', async () => {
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
    expect(result.problems).toEqual([]);
    expect(result.cover).toBe(join(root, 'cover.png'));
    const rewritten = await readFile(result.loaded, 'utf8');
    expect(rewritten).toContain('![Image](<remote/remote-1-1.png>)');
    const script = await readFile(result.create, 'utf8');
    const config = JSON.parse(/^  const config = (.+);$/m.exec(script)![1]);
    expect(config.files.map((file: { name: string }) => file.name)).toEqual(['article.md', ...expected]);
    expect(Buffer.from(config.files[1].base64, 'base64').toString()).toBe('fixture /1.png');
    expect(config.coverInput.name).toBe('cover.png');
    expect(Buffer.from(config.coverInput.base64, 'base64').toString()).toBe('cover bytes');
  } finally {
    releaseFirst();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(root, { recursive: true, force: true });
  }
});
