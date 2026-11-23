// Modelo de página del constructor. JS puro: lo usan el servidor, el MCP y el navegador.
// Una página es { id, route, title, description, noindex, draft, header, footer, tree, css? }.
// Un nodo es { id, type, name?, props, attrs, styles: { desktop, tablet, phone }, children }.

export const BREAKPOINTS = [
  { id: 'desktop', label: 'Escritorio', width: 1200, media: null },
  { id: 'tablet', label: 'Tablet', width: 768, media: '(max-width: 1024px)' },
  { id: 'phone', label: 'Móvil', width: 390, media: '(max-width: 640px)' },
];

// Tipos que admiten hijos arrastrados dentro.
export const CONTAINERS = new Set(['section', 'container', 'columns', 'element', 'component', 'popup']);

export const uid = () => Math.random().toString(36).slice(2, 9);

export function node(type, props = {}, children = [], desktop = {}, extra = {}) {
  return { id: uid(), type, props, attrs: {}, styles: { desktop: { ...desktop }, tablet: {}, phone: {} }, children, ...extra };
}

export function clone(n) {
  const c = structuredClone(n);
  walk([c], (x) => { x.id = uid(); });
  return c;
}

// Recorre en profundidad; fn(nodo, padre, índice, lista). Si devuelve false, no baja a los hijos.
export function walk(list, fn, parent = null) {
  list.forEach((n, i) => {
    if (fn(n, parent, i, list) !== false && n.children?.length) walk(n.children, fn, n);
  });
}

export function find(list, id) {
  let hit = null;
  walk(list, (n, parent, index, siblings) => {
    if (hit) return false;
    if (n.id === id) hit = { node: n, parent, index, list: siblings };
  });
  return hit;
}

export function contains(n, id) {
  let yes = false;
  walk([n], (x) => { if (x.id === id) yes = true; });
  return yes;
}

export function childList(list, parentId) {
  if (!parentId) return list;
  const p = find(list, parentId);
  if (!p) throw new Error('Contenedor no encontrado');
  if (!CONTAINERS.has(p.node.type)) throw new Error(`Un bloque «${p.node.type}» no admite elementos dentro`);
  p.node.children ||= [];
  return p.node.children;
}

export function insert(list, parentId, index, n) {
  const target = childList(list, parentId);
  target.splice(index == null ? target.length : Math.max(0, Math.min(index, target.length)), 0, n);
  return n;
}

export function remove(list, id) {
  const hit = find(list, id);
  if (!hit) throw new Error('Bloque no encontrado');
  hit.list.splice(hit.index, 1);
  return hit.node;
}

export function move(list, id, parentId, index) {
  const hit = find(list, id);
  if (!hit) throw new Error('Bloque no encontrado');
  if (parentId && contains(hit.node, parentId)) throw new Error('No se puede mover un bloque dentro de sí mismo');
  const target = childList(list, parentId);
  // Si se mueve dentro de la misma lista hacia delante, el índice se desplaza al quitarlo.
  if (target === hit.list && index != null && index > hit.index) index--;
  hit.list.splice(hit.index, 1);
  target.splice(index == null ? target.length : Math.max(0, Math.min(index, target.length)), 0, hit.node);
  return hit.node;
}

export function duplicate(list, id) {
  const hit = find(list, id);
  if (!hit) throw new Error('Bloque no encontrado');
  const c = clone(hit.node);
  hit.list.splice(hit.index + 1, 0, c);
  return c;
}

export function wrap(list, id, type = 'container') {
  const hit = find(list, id);
  if (!hit) throw new Error('Bloque no encontrado');
  const w = node(type, {}, [hit.node]);
  hit.list[hit.index] = w;
  return w;
}

// Estilos: escribir una propiedad en un tamaño; valor vacío la elimina.
export function setStyle(n, breakpoint, prop, value) {
  n.styles ||= { desktop: {}, tablet: {}, phone: {} };
  const s = (n.styles[breakpoint] ||= {});
  if (value === '' || value == null) delete s[prop];
  else s[prop] = String(value);
}

// Valor efectivo en un tamaño (móvil hereda de tablet, que hereda de escritorio).
export function styleAt(n, breakpoint, prop) {
  const order = BREAKPOINTS.map((b) => b.id);
  for (let i = order.indexOf(breakpoint); i >= 0; i--) {
    const v = n.styles?.[order[i]]?.[prop];
    if (v != null) return { value: v, from: order[i] };
  }
  return { value: '', from: null };
}

export function slug(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9/]+/g, '-').replace(/\/+/g, '/').replace(/(^[-/]+|[-/]+$)/g, '');
}

export function routeFile(route) {
  const r = slug(route);
  return r ? `src/pages/${r}.astro` : 'src/pages/index.astro';
}

// Plantilla de entradas de una colección: una página dinámica bajo su prefijo (p. ej. /blog/mi-articulo).
export function entryFile(route) {
  const r = slug(route);
  return `src/pages/${r ? r + '/' : ''}[...slug].astro`;
}
export const fileOfPage = (page) => (page.entry ? entryFile(page.route) : routeFile(page.route));

export function newPage({ route = '/', title = 'Página', tree = [] } = {}) {
  const r = '/' + slug(route);
  return { id: uid(), route: r, title, description: '', noindex: false, draft: false, header: true, footer: true, tree };
}
