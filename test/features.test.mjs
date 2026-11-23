// Generador del tema de HubSpot, revisión y plantillas de sitio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { node } from '../src/model.mjs';
import { makeBlock } from '../src/blocks.mjs';
import { themeFiles, moduleOf, hubl } from '../src/hubspot.mjs';
import { validate } from '../src/hubspot-cli.mjs';
import * as St from '../src/store.mjs';

const site = () => St.defaultSite();
const page = (route, tree, extra = {}) => ({ id: route.replace(/\W/g, '') || 'home', route, title: route, tree, ...extra });

test('tema: archivos JSON válidos, anotaciones, dnd_area y campos que existen', () => {
  const files = themeFiles(site(), [page('/', [makeBlock('hero'), makeBlock('features'), makeBlock('contact')])]);
  assert.deepEqual(validate(files), []);
  for (const f of ['theme.json', 'fields.json', 'css/main.css', 'templates/layouts/base.html', 'templates/home.html', 'templates/blog-listing.html', 'templates/blog-post.html', 'templates/system/404.html', 'modules/site-header.module/meta.json']) assert.ok(files[f], f);
  assert.match(files['templates/home.html'], /templateType: page[\s\S]*\{% dnd_area "main"[\s\S]*\{% dnd_module path="\.\.\/modules\/seccion-/);
  assert.match(files['css/main.css'], /--c-primary:\{\{ theme\.colors\.primary\.color \}\}/);
  const theme = JSON.parse(files['fields.json']);
  assert.deepEqual(theme.map((g) => g.name), ['colors', 'fonts', 'layout']);
  // El formulario usa los de HubSpot.
  const form = Object.entries(files).find(([f, c]) => f.endsWith('module.html') && c.includes('{% form'));
  assert.ok(form, 'módulo con formulario de HubSpot');
});

test('módulos: secciones iguales comparten módulo y cada página lleva sus textos', () => {
  const a = makeBlock('cta'), b = makeBlock('cta');
  b.children[0].children[0].props.text = 'Otro título';
  const ma = moduleOf(a), mb = moduleOf(b);
  assert.equal(ma.name, mb.name);
  assert.equal(mb.values.heading_1, 'Otro título');
  const c = makeBlock('cta');
  c.styles.desktop.background = '#000';
  assert.notEqual(moduleOf(c).name, ma.name);
  const files = themeFiles(site(), [page('/', [a]), page('/otra', [b])]);
  assert.equal(Object.keys(files).filter((f) => f.startsWith('modules/seccion-') && f.endsWith('meta.json')).length, 1);
  assert.match(files['templates/otra.html'], /heading_1="Otro título"/);
});

test('HubL: los textos no pueden cerrar etiquetas ni inyectar código', () => {
  assert.equal(hubl('a "b" %} {{ x }}'), '"a &quot;b&quot; %&#125; &#123;&#123; x &#125;&#125;"');
  assert.equal(hubl({ a: { b: 1 } }), '{ "a": { "b": 1 } }');
  const files = themeFiles(site(), [page('/', [node('section', {}, [node('heading', { text: 'Hola %} {% x', level: 1 })])])]);
  assert.deepEqual(validate(files), []);
});

test('revisión: detecta campos que no existen y etiquetas sin cerrar', () => {
  const errs = validate({
    'modules/x.module/fields.json': '[{"name":"a"}]',
    'modules/x.module/module.html': '{{ module.a }}{{ module.b }}',
    'templates/p.html': '<!--\n  templateType: page\n-->{% dnd_area "m" %}',
    'theme.json': '{',
  });
  assert.equal(errs.length, 3);
});

test('revisión: contraste WCAG y problemas de una página', async () => {
  const { contrast, audit } = await import('../src/audit.mjs');
  assert.equal(Math.round(contrast('#000', '#fff')), 21);
  const root = await mkdtemp(join(tmpdir(), 'hb-audit-'));
  await St.initBuilder(root, {});
  const home = (await St.listPages(root))[0];
  home.tree = [node('heading', { text: 'A', level: 1 }), node('heading', { text: 'B', level: 3 }), node('image', { src: '/x.png', alt: '' }), node('text', { text: 'gris' }, [], { color: '#999', background: '#aaa' })];
  await St.savePage(root, home);
  const msgs = (await audit(root)).map((r) => r.msg).join('\n');
  assert.match(msgs, /Salto de nivel de título: de H1 a H3/);
  assert.match(msgs, /Imagen sin texto alternativo/);
  assert.match(msgs, /Poco contraste/);
  await rm(root, { recursive: true, force: true });
});

test('plantillas de sitio, tema en disco, borrar página e historial', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hb-tpl-'));
  const r = await St.initBuilder(root, { siteTemplate: 'restaurante' });
  assert.equal(r.site.theme.fonts.heading, 'Playfair Display');
  const pages = await St.listPages(root);
  assert.deepEqual(pages.map((p) => p.route).sort(), ['/', '/carta', '/reservas']);
  assert.ok(existsSync(join(root, 'theme/templates/carta.html')));
  const carta = pages.find((p) => p.route === '/carta');
  carta.title = 'Carta nueva';
  await St.savePage(root, carta);
  assert.match(await readFile(join(root, 'theme/templates/carta.html'), 'utf8'), /label: "Carta nueva"/);
  const h = await St.pageHistory(root, { id: carta.id });
  assert.equal(h.length, 1);
  assert.equal((await St.pageVersion(root, { id: carta.id, kind: 'auto', ref: h[0].ref })).title, 'Carta');
  await St.deletePage(root, carta.id);
  assert.ok(!existsSync(join(root, 'theme/templates/carta.html')));
  await rm(root, { recursive: true, force: true });
});
