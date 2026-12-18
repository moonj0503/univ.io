import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ...['app', 'campus', 'catalog', 'game'].map((name) => ['/src/' + name + '.js', ['src/' + name + '.js', 'text/javascript']]),
]);

const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const entry = files.get(pathname);
  if (!entry) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const content = await readFile(new URL(entry[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': entry[1] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    response.end(content);
  } catch {
    response.writeHead(500).end('Unable to load file');
  }
}).listen(port, '127.0.0.1', () => console.log('대학교 키우기 · http://127.0.0.1:' + port));
