import { test } from 'node:test';
import assert from 'node:assert/strict';
import { node, insert, move, remove, duplicate, wrap, find, setStyle, styleAt } from '../src/model.mjs';
import { renderList, cssFor } from '../src/render.mjs';
import { themeFiles } from '../src/hubspot.mjs';
import { validate } from '../src/hubspot-cli.mjs';
import { CATALOG, PAGE_TEMPLATES } from '../src/blocks.mjs';
import { defaultSite } from '../src/store.mjs';

const tree = () => {
  const a = node('section', {}, [node('heading', { text: 'Hola', level: 1 }), node('text', { text: 'x' })]);
  const b = node('container');
  return [a, b];
};

test('insertar, mover, duplicar, envolver y borrar', () => {
  const t = tree();
  const [a, b] = t;
  const h = a.children[0];
  move(t, h.id, b.id, 0);
  assert.equal(b.children[0].id, h.id);
  assert.equal(a.children.length, 1);
  move(t, a.id, null, 2); // al final de la raíz
  assert.equal(t[1].id, a.id);
  const d = duplicate(t, h.id);
  assert.notEqual(d.id, h.id);
  assert.equal(b.children.length, 2);
  const w = wrap(t, d.id);
  assert.equal(find(t, d.id).parent.id, w.id);
  assert.throws(() => move(t, b.id, w.id, 0), /dentro de sí mismo/);
  assert.throws(() => insert(t, h.id, 0, node('text')), /no admite/);
  remove(t, w.id);
  assert.equal(find(t, d.id), null);
});

test('estilos por tamaño heredan hacia móvil', () => {
  const n = node('text');
  setStyle(n, 'desktop', 'color', 'red');
  setStyle(n, 'tablet', 'font-size', '14px');
  assert.deepEqual(styleAt(n, 'phone', 'color'), { value: 'red', from: 'desktop' });
  assert.deepEqual(styleAt(n, 'phone', 'font-size'), { value: '14px', from: 'tablet' });
  const css = cssFor([n]);
  assert.match(css, new RegExp(`\\.b-${n.id}\\{color:red\\}`));
  assert.match(css, /@media \(max-width: 1024px\)\{\n\.b-\w+\{font-size:14px\}/);
});

test('el render escapa texto, llaves y URLs peligrosas', () => {
  const html = renderList([node('text', { text: '<b>{x}</b>' }), node('link', { text: 'a', href: 'javascript:alert(1)' })], { mode: 'astro' });
  assert.match(html, /&lt;b&gt;&#123;x&#125;&lt;\/b&gt;/);
  assert.match(html, /href="#"/);
  setStyle(node('text'), 'desktop', 'color', 'red;}body{x:y');
});

test('CSS limpia valores que intentan cerrar la regla', () => {
  const n = node('text');
  setStyle(n, 'desktop', 'color', 'red;}body{display:none');
  assert.ok(!cssFor([n]).includes('}body{'));
});

test('todos los bloques y plantillas se generan', () => {
  const site = defaultSite();
  for (const b of CATALOG) assert.ok(renderList([b.make()], { mode: 'canvas', site }).length > 0, b.id);
  // Cada bloque y cada diseño de página da un tema de HubSpot sin errores.
  const pages = [{ id: 'b', route: '/bloques', title: 'Bloques', tree: CATALOG.map((b) => b.make()) }, ...PAGE_TEMPLATES.map((t, i) => ({ id: 'p' + i, route: '/' + t.id, title: 'X "y"', tree: t.make() }))];
  assert.deepEqual(validate(themeFiles(site, pages)), []);
});

test('texto con formato: sólo etiquetas permitidas y enlaces seguros', async () => {
  const { richHtml } = await import('../src/render.mjs');
  assert.equal(richHtml('a <b>b</b> <script>x</script> <a href="javascript:alert(1)" onclick="y">c</a> {z}'), 'a <b>b</b> x <a href="#">c</a> &#123;z&#125;');
  assert.equal(richHtml('<em>sin cerrar'), '<em>sin cerrar</em>');
  assert.equal(richHtml('</strong>x<div>y</div>'), 'x<br />y');
});

test('menú automático: desplegables por URL y páginas ocultas', async () => {
  const { menuItems } = await import('../src/render.mjs');
  const m = menuItems([{ title: 'A', route: '/a' }, { title: 'B', route: '/a/b' }, { title: 'C', route: '/c', menu: false }, { title: 'D', route: '/d', draft: true }]);
  assert.deepEqual(m, [{ label: 'A', href: '/a', children: [{ label: 'B', href: '/a/b', children: [] }] }]);
});
