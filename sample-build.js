import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { parse } from 'yaml';

const read = file => readFileSync(file, 'utf8');
const base = 'sample/theme/components/episode-teaser/';
const component = extension => read(base + 'episode-teaser.' + extension);
const { props } = parse(component('component.yml'));
const css = component('css').replace('cover.svg',
  'data:image/svg+xml;base64,' + readFileSync(base + 'cover.svg').toString('base64'));
const template = component('twig').replace("{{ attributes.addClass('episode-teaser') }}", 'class="episode-teaser"');
mkdirSync('sample/dist', {recursive:true});
for (const file of ['twig.min.js', 'twig.min.js.LICENSE.txt']) {
  copyFileSync('node_modules/twig/' + file, 'sample/dist/' + file);
}
for (const file of ['index.html', 'studio.css', 'studio.js']) copyFileSync('sample/'+file, 'sample/dist/' + file);
writeFileSync('sample/dist/component.js', 'const component = ' + JSON.stringify({props, css, template}));

