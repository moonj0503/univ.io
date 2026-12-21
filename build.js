import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await build({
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
