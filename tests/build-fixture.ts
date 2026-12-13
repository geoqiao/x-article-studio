import { execFile } from 'node:child_process';
import { cp, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);

export async function runBuild(cwd: string, script: string) {
  try {
    await run('bun', ['run', script], { cwd });
  } catch (error) {
    const failure = error as Error & { stdout?: string; stderr?: string };
    throw new Error([`bun run ${script} failed`, failure.stdout, failure.stderr].filter(Boolean).join('\n'), { cause: error });
  }
}

// Run the usual build scripts with fresh outputs and the existing dependencies.
export async function withBuildFixture<T>(verify: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = await mkdtemp(join(tmpdir(), 'article-studio-build-'));
  try {
    const inputs = [
      'package.json', 'bun.lock', 'index.html', 'tsconfig.json', 'vite.config.ts',
      'scripts', 'src', 'public', 'extension', 'skills', 'tests',
    ];
    for (const input of inputs) {
      await cp(join(projectRoot, input), join(cwd, input), {
        recursive: true,
        filter: source => source !== join(projectRoot, 'public/article-studio-bridge.zip') &&
          !(source.startsWith(join(projectRoot, 'extension/store/')) && source.endsWith('.zip')),
      });
    }
    await symlink(join(projectRoot, 'node_modules'), join(cwd, 'node_modules'), 'junction');
    // Type checking follows the route tests' imports into the Cloudflare workspaces.
    await symlink(join(projectRoot, 'cloudflare'), join(cwd, 'cloudflare'), 'junction');
    return await verify(cwd);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
