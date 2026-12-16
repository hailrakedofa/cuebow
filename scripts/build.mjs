import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = name => readFile(join(root, name), 'utf8');
const point = await read('src/point.html');
const page = await read('src/page.html');
const html = page.replaceAll('<symbol id="', '<symbol id="icon-')
  .replace('<!-- POINTS -->', ['A', 'B'].map(letter => point.replaceAll('@', letter)).join(''))
  .replace(/:([a-z]+):/g, (token, name) => !page.includes('<symbol id="' + name + '"') ? token : '<svg class="icon" aria-hidden="true"><use href="#icon-' + name + '"/></svg>');
const modules = await Promise.all(['timing', 'lighthouse', 'map', 'app'].map(name => read('src/' + name + '.mjs')));
const script = '"use strict";\nconst DEMO = ' + JSON.stringify(await read('examples/Last-Light.srt')) + ';\n' +
  modules.map(code => code.replace(/^import .*?;$/gm, '').replace(/^export /gm, '')).join('\n');
if (/<\/script/i.test(script)) throw Error('Unexpected script terminator in source');
const css = await read('src/style.css');
const result = html.replace('/* STYLE */', () => css).replace('/* CODE */', () => script);
const out = join(root, 'Cuebow.html');
if (process.argv.includes('--check')) {
  if (await readFile(out, 'utf8') !== result) throw Error('Cuebow.html is stale; run node scripts/build.mjs');
} else await writeFile(out, result);
console.log('Cuebow.html: ' + Buffer.byteLength(result) + ' bytes');
