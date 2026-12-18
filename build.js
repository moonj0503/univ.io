import { mkdir, readFile, writeFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const dataModule = (source) => 'data:text/javascript;base64,' + Buffer.from(source, 'utf8').toString('base64');

const catalog = dataModule(await read('./src/catalog.js'));
const game = dataModule((await read('./src/game.js')).replace('./catalog.js', catalog));
const campus = dataModule((await read('./src/campus.js')).replace('./catalog.js', catalog).replace('./game.js', game));
const app = (await read('./src/app.js'))
  .replace('./catalog.js', catalog).replace('./game.js', game).replace('./campus.js', campus);
const css = await read('./style.css');
const markup = (await read('./index.html'))
  .replace('<link rel="stylesheet" href="./style.css">', () => '<style>\n' + css + '\n</style>')
  .replace('<script type="module" src="./src/app.js"></script>', () => '<script type="module">\n' + app + '\n</script>');

await mkdir(new URL('./dist/', import.meta.url), { recursive: true });
await writeFile(new URL('./dist/index.html', import.meta.url), markup, 'utf8');
console.log('Standalone game: dist/index.html');
