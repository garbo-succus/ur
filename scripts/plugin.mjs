import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const result = await build({ build: { write: false } });
const { output } = Array.isArray(result) ? result[0] : result;
if (output.length !== 1 || output[0].type !== 'chunk')
  throw Error('Expected one bundled plugin module.');
const html = await readFile('plugin/index.html', 'utf8');
const marker = '<!-- bundle -->';
if (html.split(marker).length !== 2)
  throw Error('Expected one bundle marker in plugin/index.html.');
const data = gzipSync(output[0].code).toString('base64');
await writeFile('dist/index.html', html.replace(marker, data));
