#!/usr/bin/env node
// Serves a folder of finished screens on this machine, because a design export opened as a file can't load its parts.
//   node .claude/skills/design-system/serve-screens.mjs "<source folder>" [port]
// Port 0, the default, takes any free one. Prints one address per page. Stop it like any background command.
import { createServer } from 'node:http';
import { readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';

const TYPES = {
  html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', md: 'text/plain',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', woff: 'font/woff', woff2: 'font/woff2',
};
const [folder, port = '0'] = process.argv.slice(2);
const stop = (message) => { console.error(`serve-screens: ${message}`); process.exit(2); };
if (!folder) stop('name the folder that holds the screens');
const root = await realpath(folder).catch(() => stop(`no such folder: ${folder}`));

const server = createServer(async (request, response) => {
  try {
    const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = await realpath(path.join(root, name));
    if (!file.startsWith(root + path.sep)) throw new Error('outside the folder');
    const body = await readFile(file);
    const type = TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': /^text|json|javascript/.test(type) ? `${type}; charset=utf-8` : type, 'cache-control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
server.on('error', (error) => stop(error.code === 'EADDRINUSE' ? `port ${port} is taken` : error.message));
server.listen(Number(port), '127.0.0.1', async () => {
  const pages = (await readdir(root)).filter((name) => /\.html?$/i.test(name)).sort();
  for (const page of pages.length ? pages : ['']) console.log(`http://127.0.0.1:${server.address().port}/${encodeURIComponent(page)}`);
});
