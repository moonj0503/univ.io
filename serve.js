import { context } from 'esbuild';

const server = await context({
  entryPoints: ['src/app.js', 'index.html', 'style.css'],
  loader: { '.html': 'copy', '.css': 'copy' },
  outbase: '.',
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  splitting: true,
  chunkNames: 'assets/[name]-[hash]',
});
const { port } = await server.serve({
  servedir: 'dist', host: '127.0.0.1', port: Number(process.env.PORT ?? 4173)
});
console.log('대학교 키우기 · http://127.0.0.1:' + port);
