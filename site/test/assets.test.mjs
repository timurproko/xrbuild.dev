import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const pngSize = bytes => {
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test('standard XR favicon family and manifest agree on size and identity', async () => {
  for (const [file, size] of [['favicon-16x16.png', 16], ['favicon-32x32.png', 32], ['apple-touch-icon.png', 180], ['android-chrome-192x192.png', 192], ['android-chrome-512x512.png', 512]])
    assert.deepEqual(pngSize(await fs.readFile(path.join(dist, file))), [size, size]);
  const ico = await fs.readFile(path.join(dist, 'favicon.ico'));
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  for (const [i, size] of [16, 32, 48].entries()) {
    const entry = 6 + i * 16;
    assert.equal(ico[entry], size);
    const offset = ico.readUInt32LE(entry + 12), length = ico.readUInt32LE(entry + 8);
    assert.deepEqual(pngSize(ico.subarray(offset, offset + length)), [size, size]);
  }
  const manifest = JSON.parse(await fs.readFile(path.join(dist, 'site.webmanifest')));
  assert.equal(manifest.short_name, 'XR');
  for (const icon of manifest.icons) {
    const size = Number(icon.sizes.split('x')[0]);
    assert.deepEqual(pngSize(await fs.readFile(path.join(dist, icon.src))), [size, size]);
  }
  assert.equal(manifest.name, 'XR Build');
});

test('homepage share images have the advertised wide and square sizes', async () => {
  assert.deepEqual(pngSize(await fs.readFile(path.join(dist, 'assets/social/landing-wide.png'))), [2400, 1260]);
  assert.deepEqual(pngSize(await fs.readFile(path.join(dist, 'assets/social/landing-square.png'))), [1080, 1080]);
});

// Pin the approved artwork independently of future app publications and unpublishes.
test('homepage artwork and font notices travel with the static output', async () => {
  const assets = path.join(dist, 'assets/landing');
  for (const [file, expected] of [
    ['launcher.png', '1f4348b281b8219e30ffe8ab05ab1bfbd663849bf4019801aad32bbab8595310'],
    ['ui-kit.png', '499bb3b27d2f01e15ff4e679bfc1bef231e233ad98906f8984c6a9be622d2183'],
  ]) assert.equal(createHash('sha256').update(await fs.readFile(path.join(assets, file))).digest('hex'), expected, file);
  for (const file of ['OFL.txt', 'archivo-black-OFL.txt']) {
    const notice = await fs.readFile(path.join(assets, 'fonts', file), 'utf8');
    assert.match(notice, /SIL OPEN FONT LICENSE/i);
    assert.equal(notice, await fs.readFile(path.join(root, 'public/assets/landing/fonts', file), 'utf8'));
  }
});

test('build owns only the static homepage files at the Pages root', async () => {
  const files = [];
  for (const entry of await fs.readdir(dist, { recursive: true, withFileTypes: true })) {
    assert.equal(entry.isSymbolicLink(), false);
    if (entry.isDirectory()) continue;
    const file = path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
    files.push(file);
    const rootFile = /^(index\.html|favicon\.ico|favicon-(16x16|32x32)\.png|apple-touch-icon\.png|android-chrome-(192x192|512x512)\.png|site\.webmanifest)$/;
    const landing = /^assets\/landing\/(index-[\w-]+\.css|launcher\.png|ui-kit\.png|fonts\/(space-grotesk-variable\.ttf|archivo-black\.ttf|(?:archivo-black-)?OFL\.txt))$/;
    const social = /^assets\/social\/landing-(wide|square)\.png$/;
    assert.ok(rootFile.test(file) || landing.test(file) || social.test(file), `Unexpected output: ${file}`);
  }
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'landing-output.json')));
  assert.deepEqual(files.sort(), manifest.files);
  await assert.rejects(fs.access(path.join(root, 'xrb-project.json')), { code: 'ENOENT' });
});
