import { context } from 'esbuild';

const unlimited = process.argv.includes('--unlimited');
const outdir = unlimited ? 'node_modules/.cache/univ-io-sandbox' : 'dist';
const server = await context({
  define: { 'import.meta.unlimitedFunds': String(unlimited) },
  entryPoints: ['src/app.js', 'index.html', 'style.css'],
  loader: { '.html': 'copy', '.css': 'copy' },
  outbase: '.',
  outdir,
  bundle: true,
  format: 'esm',
  splitting: true,
  chunkNames: 'assets/[name]-[hash]',
});
const { port } = await server.serve({
  servedir: outdir, host: '127.0.0.1', port: Number(process.env.PORT ?? (unlimited ? 4188 : 4173))
});
console.log((unlimited ? '무제한 자금 모드' : '대학교 키우기') + ' · http://127.0.0.1:' + port);
