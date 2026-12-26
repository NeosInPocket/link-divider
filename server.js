import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const files = { '/': ['index.html', 'text/html'], '/index.html': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'], '/generator.js': ['generator.js', 'text/javascript'] };
files['/sync.js'] = ['sync.js', 'text/javascript'];
createServer(async (request, response) => {
  const file = files[new URL(request.url, 'http://localhost').pathname];
  if (!file) { response.writeHead(404).end(); return; }
  try { response.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8` }).end(await readFile(new URL(file[0], import.meta.url))); }
  catch { response.writeHead(500).end(); }
}).listen(4173, '127.0.0.1', () => console.log('Local: http://127.0.0.1:4173'));
