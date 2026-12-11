import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(rootDir, 'apps', 'web', '.output', 'public');
const hasStaticBuild = existsSync(join(publicDir, '200.html')) || existsSync(join(publicDir, 'index.html'));

if (!hasStaticBuild) {
  console.log('[start] Building static web bundle...');
  const build = spawnSync('pnpm', ['--filter', '@clipboard-lokal/web', 'generate'], {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

const serverEntry = join(rootDir, 'apps', 'server', 'src', 'index.ts');
const run = spawnSync('bun', ['--smol', 'run', serverEntry], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(run.status ?? 0);
