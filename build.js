import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await build({
  define: { 'import.meta.leagueUrl': JSON.stringify(process.env.LEAGUE_URL ??
    'https://univ-io-league.capable-almanac-101.workers.dev') },
  entryPoints: ['src/app.js'],
  outbase: '.',
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  splitting: true,
  chunkNames: 'assets/[name]-[hash]',
  minify: true,
  legalComments: 'eof',
});
for (const file of ['index.html', 'style.css']) await copyFile(file, 'dist/' + file);
console.log('웹 빌드 완료 · dist/index.html');
