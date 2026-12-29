// The screens server shows a design folder on this machine only, spaces in names included, and nothing outside it.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../template/skills/design-system/serve-screens.mjs', import.meta.url));
const root = mkdtempSync(path.join(os.tmpdir(), 'screens-'));
const design = path.join(root, 'Design brief_ app');
mkdirSync(path.join(design, 'screenshots'), { recursive: true });
writeFileSync(path.join(design, 'Prototype v2.dc.html'), '<p>Résidents</p>');
writeFileSync(path.join(design, 'support.js'), 'go()');
writeFileSync(path.join(design, 'screenshots', 'a.png'), 'png');
writeFileSync(path.join(root, 'secret.txt'), 'secret');
after(() => rmSync(root, { recursive: true, force: true }));

const start = (...args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [SCRIPT, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.once('data', (text) => resolve({ child, addresses: String(text).trim().split('\n') }));
  child.once('exit', (code) => reject(new Error(`exit ${code}`)));
});
// Sends the path as written: fetch would tidy `..` away before the server saw it.
const get = (port, target) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: target }, (response) => {
    let body = '';
    response.setEncoding('utf8').on('data', (part) => { body += part; }).on('end', () => resolve({ status: response.statusCode, type: response.headers['content-type'], body }));
  }).on('error', reject);
});

test('serves the pages and their parts, and nothing outside the folder', async () => {
  const { child, addresses } = await start(design);
  try {
    assert.equal(addresses.length, 1);
    const { port, pathname } = new URL(addresses[0]);
    const page = await get(port, pathname);
    assert.deepEqual([page.status, page.type, page.body], [200, 'text/html; charset=utf-8', '<p>Résidents</p>']);
    assert.match((await get(port, '/support.js')).type, /^text\/javascript/);
    assert.equal((await get(port, '/screenshots/a.png')).type, 'image/png');
    for (const outside of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/..%5csecret.txt', '/missing.html', '/', '/%']) {
      assert.equal((await get(port, outside)).status, 404, outside);
    }
  } finally { child.kill(); }
});

test('a missing folder or a taken port stops with the reason', async () => {
  const missing = spawnSync(process.execPath, [SCRIPT, path.join(root, 'nope')], { encoding: 'utf8' });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /no such folder/);
  const { child, addresses } = await start(design);
  try {
    const taken = spawnSync(process.execPath, [SCRIPT, design, new URL(addresses[0]).port], { encoding: 'utf8' });
    assert.equal(taken.status, 2);
    assert.match(taken.stderr, /is taken/);
  } finally { child.kill(); }
});
