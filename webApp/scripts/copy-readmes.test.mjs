import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

test('copies both guides from their current repository locations', async () => {
  const repositoryRoot = await mkdtemp(join(tmpdir(), 'ffch-readmes-'));
  const appRoot = join(repositoryRoot, 'webApp');

  try {
    await mkdir(join(appRoot, 'scripts'), { recursive: true });
    await mkdir(join(repositoryRoot, 'puntuacion'));
    await copyFile(new URL('./copy-readmes.mjs', import.meta.url), join(appRoot, 'scripts', 'copy-readmes.mjs'));
    await writeFile(join(appRoot, 'README.md'), 'web app guide');
    await writeFile(join(repositoryRoot, 'puntuacion', 'README.md'), 'scoring guide');

    const result = spawnSync(process.execPath, [join(appRoot, 'scripts', 'copy-readmes.mjs')], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(join(appRoot, 'public', 'docs', 'webapp-readme.md'), 'utf8'), 'web app guide');
    assert.equal(await readFile(join(appRoot, 'public', 'docs', 'ffch-puntuacion-readme.md'), 'utf8'), 'scoring guide');
  } finally {
    await rm(repositoryRoot, { recursive: true, force: true });
  }
});
