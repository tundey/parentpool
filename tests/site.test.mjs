import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const at = f => new URL('../' + f, import.meta.url), read = f => readFileSync(at(f), 'utf8'), sw = read('sw.js'), list = eval(sw.match(/const FILES = (\[[\s\S]*?\]);/)[1]);

test('everything the app loads is saved for offline use', () => {
  for (const f of list.filter(f => f !== './')) assert.ok(existsSync(at(f.split('?')[0])), `${f} is listed in sw.js but missing`);
  for (const f of readdirSync(at('js'))) assert.ok(list.some(x => x.split('?')[0] === 'js/' + f), `js/${f} is not listed in sw.js`);
  for (const [, f] of read('index.html').matchAll(/(?:href|src)="((?:img|css|js|manifest)[^"]*)"/g)) assert.ok(list.includes(f), `${f} is not listed in sw.js`);
  for (const [, f] of (read('js/app.js') + read('css/app.css').replaceAll('../', '')).matchAll(/["'(]((?:img|fonts)\/[\w.-]+\.\w+)/g)) assert.ok(list.includes(f), `${f} is not listed in sw.js`);
});
test('the saved Firebase version is the one the app uses', () => assert.ok(sw.includes(read('js/store-firebase.js').match(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\//)[0])));
test('publishing can mark the version', () => assert.equal(read('js/app.js').split('__BUILD__').length, 2));
