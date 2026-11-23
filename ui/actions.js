// Acciones de edición compartidas por el lienzo, las capas, los paneles y los atajos.
import { CONTAINERS, insert, move, remove, duplicate, wrap, clone, find, walk, node, uid } from '/shared/model.mjs';
import { makeBlock } from '/shared/blocks.mjs';
import { S, edit, set, locate, trees, undo, redo, save } from './state.js';
import { toast, ask, api } from './lib.js';
import { labelOf } from './canvas.js';

export const listOf = (where) => (where.startsWith('g:') ? S.site.globals[where.slice(2)].tree
  : where === 'header' ? S.site.header : where === 'footer' ? S.site.footer : S.page.tree);

// La raíz de un bloque global se mueve, copia o borra como su instancia en la página (la primera que se encuentre).
export function target(id) {
  const hit = id && locate(id);
  if (!hit || !hit.where.startsWith('g:') || hit.parent) return hit;
  const ref = hit.where.slice(2);
  for (const [where, list] of trees()) {
    let inst = null;
    walk(list, (n) => { if (!inst && n.type === 'global' && n.props.ref === ref) inst = n; });
    if (inst && where !== hit.where) return locate(inst.id);
  }
  return hit;
}

// Un bloque global no puede contenerse a sí mismo.
function loops(n, where) {
  if (!where.startsWith('g:')) return false;
  let bad = false;
  walk([n], (x) => { if (x.type === 'global' && x.props.ref === where.slice(2)) bad = true; });
  return bad;
}
const LOOP = 'Un bloque global no puede ir dentro de sí mismo';

export async function makeGlobal(id = S.selected) {
  const hit = id && locate(id);
  if (!hit) return;
  if (hit.where.startsWith('g:')) return toast('Este bloque ya forma parte de un bloque global', true);
  if (hit.node.type === 'global') return toast('Ya es un bloque global', true);
  const name = await ask('Nombre del bloque global (p. ej. «Llamada a la acción»)', hit.node.name || '');
  if (!name) return;
  const ref = uid();
  const inst = node('global', { ref });
  edit(() => {
    S.site.globals ||= {};
    S.site.globals[ref] = { name, tree: [hit.node] };
    hit.list.splice(hit.index, 1, inst);
  }, { site: true });
  set({ selected: inst.id });
  toast(`«${name}» es ahora un bloque global: añádelo a otras páginas desde Añadir`);
}

export function detachGlobal(id = S.selected) {
  const hit = id && locate(id);
  const g = hit && S.site.globals?.[hit.node.props.ref];
  if (!g) return;
  const copies = g.tree.map(clone);
  edit(() => hit.list.splice(hit.index, 1, ...copies), { site: hit.where !== 'page' });
  set({ selected: copies[0]?.id ?? null });
}

export function deleteGlobal(ref) {
  const g = S.site.globals?.[ref];
  if (!g || !confirm(`¿Eliminar el bloque global «${g.name}» del sitio? Desaparecerá de todas las páginas que lo usan.`)) return;
  edit(() => {
    delete S.site.globals[ref];
    for (const [, list] of trees()) {
      const ids = [];
      walk(list, (n) => { if (n.type === 'global' && n.props.ref === ref) ids.push(n.id); });
      ids.forEach((i) => remove(list, i));
    }
  }, { site: true });
  set({ selected: null });
}

// Dónde cae un bloque añadido con clic: dentro del contenedor seleccionado, tras el bloque seleccionado o al final.
export function defaultDrop() {
  const hit = S.selected && locate(S.selected);
  if (!hit) return { where: 'page', parentId: null, index: null };
  if (CONTAINERS.has(hit.node.type) && hit.node.type !== 'component') return { where: hit.where, parentId: hit.node.id, index: null };
  return { where: hit.where, parentId: hit.parent?.id ?? null, index: hit.index + 1 };
}

// Secciones guardadas (biblioteca personal): se cargan una vez y se insertan como copia con ids nuevos.
export let savedSections = [];
export const loadSections = async () => { savedSections = await api('sections'); set({}); return savedSections; };
export async function saveSection(id = S.selected) {
  const hit = target(id);
  if (!hit) return;
  const name = await ask('Nombre de la sección guardada', labelOf(hit.node));
  if (!name) return;
  // Los bloques globales se guardan como copia normal: en otro proyecto no existirían.
  const inline = (n) => {
    const g = n.type === 'global' && S.site.globals?.[n.props.ref];
    if (g) return node('container', {}, (g.tree || []).map((c) => inline(clone(c))), {}, { name: g.name });
    n.children = (n.children || []).map(inline);
    return n;
  };
  await api('sections/save', { name, node: inline(clone(hit.node)) });
  await loadSections();
  toast(`Guardada en Añadir → Mis secciones (disponible en todos tus proyectos)`);
}
export async function deleteSection(id) {
  await api('sections/delete', { id });
  await loadSections();
}

export function addBlock(blockId, drop = defaultDrop()) {
  const saved = blockId.startsWith('saved:') && savedSections.find((x) => x.id === blockId.slice(6));
  if (blockId.startsWith('saved:') && !saved) return toast('Esa sección ya no existe', true);
  const n = saved ? clone(saved.node) : makeBlock(blockId);
  if (loops(n, drop.where)) return toast(LOOP, true);
  try {
    edit(() => insert(listOf(drop.where), drop.parentId, drop.index, n), { site: drop.where !== 'page' });
    set({ selected: n.id });
  } catch (e) { toast(e.message, true); }
}

export function moveNode(id, drop) {
  const src = target(id);
  if (!src) return;
  id = src.node.id;
  if (loops(src.node, drop.where)) return toast(LOOP, true);
  try {
    edit(() => {
      if (src.where === drop.where) move(listOf(drop.where), id, drop.parentId, drop.index);
      else {
        const target = listOf(drop.where);
        if (drop.parentId && !find(target, drop.parentId)) throw new Error('Destino no válido');
        remove(src.tree, id);
        insert(target, drop.parentId, drop.index, src.node);
      }
    }, { site: src.where !== 'page' || drop.where !== 'page' });
    set({ selected: id });
  } catch (e) { toast(e.message, true); }
}

export function removeNode(id = S.selected) {
  const hit = target(id);
  if (!hit) return;
  id = hit.node.id;
  edit(() => remove(hit.tree, id), { site: hit.where !== 'page' });
  set({ selected: hit.parent?.id ?? null });
}

export function duplicateNode(id = S.selected) {
  const hit = target(id);
  if (!hit) return;
  id = hit.node.id;
  let c;
  edit(() => { c = duplicate(hit.tree, id); }, { site: hit.where !== 'page' });
  set({ selected: c.id });
}

export function wrapNode(id = S.selected, type = 'container') {
  const hit = target(id);
  if (!hit) return;
  id = hit.node.id;
  let w;
  edit(() => {
    w = wrap(hit.tree, id, type);
    Object.assign(w.styles.desktop, { display: 'flex', 'flex-direction': 'column', gap: '16px' });
  }, { site: hit.where !== 'page' });
  set({ selected: w.id });
}

export function moveSibling(id, dir) {
  const hit = target(id);
  if (!hit) return;
  const to = hit.index + dir;
  if (to < 0 || to >= hit.list.length) return;
  edit(() => { hit.list.splice(hit.index, 1); hit.list.splice(to, 0, hit.node); }, { site: hit.where !== 'page' });
}

// El portapapeles se guarda en el navegador para que sobreviva al cambio de página y a recargar.
const CLIP = 'hubspot-builder:clipboard';
export function hasClipboard() { try { return !!localStorage.getItem(CLIP); } catch { return false; } }
export function copyNode(id = S.selected) {
  const hit = target(id);
  if (!hit) return;
  try { localStorage.setItem(CLIP, JSON.stringify(hit.node)); } catch { toast('No se pudo copiar', true); return; }
  toast('Copiado: abre otra página y pulsa Pegar (⌘V)');
  set({});
}
export function pasteNode() {
  let clipboard = null;
  try { clipboard = JSON.parse(localStorage.getItem(CLIP)); } catch {}
  if (!clipboard) return toast('No hay nada copiado', true);
  const drop = defaultDrop();
  const n = clone(clipboard);
  if (loops(n, drop.where)) return toast(LOOP, true);
  try {
    edit(() => insert(listOf(drop.where), drop.parentId, drop.index, n), { site: drop.where !== 'page' });
    set({ selected: n.id });
  } catch (e) { toast(e.message, true); }
}

const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function handleKey(e) {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { if (typing(e.target)) return; e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
  if (typing(e.target)) return;
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateNode(); }
  else if (mod && e.key.toLowerCase() === 'c') copyNode();
  else if (mod && e.key.toLowerCase() === 'v') pasteNode();
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (S.selected) { e.preventDefault(); removeNode(); } }
  else if (e.key === 'Escape') {
    const hit = S.selected && locate(S.selected);
    set({ selected: hit?.parent?.id ?? null, menu: null });
  } else if (S.selected && e.key.startsWith('Arrow') && !mod) {
    // ⌥↑/⌥↓ mueve el bloque; ↑/↓ elige el anterior/siguiente, ← el padre y → el primer hijo.
    const hit = target(S.selected);
    if (!hit) return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (dir && e.altKey) return moveSibling(S.selected, dir);
    if (dir) { const sib = hit.list[hit.index + dir]; if (sib) set({ selected: sib.id }); return; }
    if (e.key === 'ArrowLeft' && hit.parent) set({ selected: hit.parent.id });
    if (e.key === 'ArrowRight' && hit.node.children?.length) set({ selected: hit.node.children[0].id });
  }
}
