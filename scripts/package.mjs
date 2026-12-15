import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(
  readFileSync(resolve(root, 'package.json'), 'utf8'),
).version;
const zipName = `dual-subtitles-v${version}.zip`;
const zipPath = resolve(root, zipName);

execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
execFileSync('zip', ['-r', '-q', zipPath, '.'], {
  cwd: resolve(root, 'dist'),
  stdio: 'inherit',
});
execFileSync('zip', ['-q', '-j', zipPath, resolve(root, 'LICENSE')], {
  stdio: 'inherit',
});
console.log(zipPath);
