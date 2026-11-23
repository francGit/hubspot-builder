// Estado global del editor: proyecto, sitio, página abierta, selección, historial y guardado.
import { useState, useLayoutEffect } from 'preact/hooks';
import { find, walk } from '/shared/model.mjs';
import { api, toast } from './lib.js';

export const S = {
  screen: 'loading', // loading | projects | editor
  project: null,
  site: null,
  hasBuilder: false,
  pages: [],
  importable: [],
  page: null,
  selected: null,
  hovered: null,
  bp: 'desktop',
  leftTab: 'add',
  rightTab: 'style',
  styleState: 'normal', // normal | hover
  status: 'saved', // saved | saving | error
};

const subs = new Set();
export const emit = () => subs.forEach((f) => f());
export function useStore() {
  const [, force] = useState(0);
  useLayoutEffect(() => { const f = () => force((x) => x + 1); subs.add(f); return () => subs.delete(f); }, []);
  return S;
}
export function set(patch) { Object.assign(S, patch); emit(); }

// ---------- localizar nodos en cabecera, página o pie ----------

export function trees() {
  const out = [];
  if (S.site && S.page?.layout !== false && S.page?.header !== false) out.push(['header', S.site.header]);
  if (S.page) out.push(['page', S.page.tree]);
  if (S.site && S.page?.layout !== false && S.page?.footer !== false) out.push(['footer', S.site.footer]);
  // Bloques globales que aparecen en lo anterior (y dentro de otros globales): se editan en su propio árbol 'g:<id>'.
  const refs = [];
  const scan = (list) => walk(list, (n) => {
    const ref = n.type === 'global' && n.props.ref;
    if (ref && S.site?.globals?.[ref] && !refs.includes(ref)) { refs.push(ref); scan(S.site.globals[ref].tree); }
  });
  out.forEach(([, list]) => scan(list));
  for (const ref of refs) out.push(['g:' + ref, S.site.globals[ref].tree]);
  return out;
}

export function locate(id) {
  for (const [where, list] of trees()) {
    const hit = find(list, id);
    if (hit) return { ...hit, where, tree: list };
  }
  return null;
}

// ---------- historial ----------

let past = [];
let future = [];
let lastKey = null;
let lastTime = 0;
let dirtyPage = false;
let dirtySite = false;
let timer = null;

const snapshot = () => ({ page: structuredClone(S.page), site: structuredClone(S.site) });

// Aplica un cambio. `key` agrupa cambios seguidos (p. ej. al escribir) en un solo paso de deshacer.
export function edit(fn, { key = null, site = false } = {}) {
  const now = Date.now();
  if (!(key && key === lastKey && now - lastTime < 1000)) {
    past.push(snapshot());
    if (past.length > 100) past.shift();
  }
  lastKey = key;
  lastTime = now;
  future = [];
  const before = JSON.stringify(S.site);
  fn();
  dirtyPage = true;
  if (site || JSON.stringify(S.site) !== before) dirtySite = true;
  scheduleSave();
  emit();
}

export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

function restore(snap) {
  S.page = snap.page;
  S.site = snap.site;
  const order = S.site?.pageOrder || [];
  const pos = (p) => { const i = order.indexOf(p.id); return i < 0 ? Infinity : i; };
  S.pages = [...S.pages].sort((a, b) => pos(a) - pos(b));
  if (S.selected && !locate(S.selected)) S.selected = null;
  dirtyPage = dirtySite = true;
  lastKey = null;
  scheduleSave();
  emit();
}
export function undo() { if (past.length) { future.push(snapshot()); restore(past.pop()); } }
export function redo() { if (future.length) { past.push(snapshot()); restore(future.pop()); } }
export function resetHistory() { past = []; future = []; lastKey = null; }

// ---------- guardado automático ----------

function scheduleSave() {
  S.status = 'saving';
  clearTimeout(timer);
  timer = setTimeout(save, 500);
}

export async function save() {
  clearTimeout(timer);
  const page = S.page;
  const site = S.site;
  const doSite = dirtySite;
  const doPage = dirtyPage;
  dirtySite = dirtyPage = false;
  try {
    if (doSite && site) await api('site/save', { site });
    if (doPage && page) {
      const saved = await api('bpage/save', { page });
      if (S.page?.id === saved.id && (saved.route !== S.page.route || saved.file !== S.page.file)) Object.assign(S.page, { route: saved.route, file: saved.file });
      await refreshPages();
    }
    S.status = 'saved';
  } catch (e) {
    S.status = 'error';
    toast(e.message, true);
  }
  emit();
}

export async function refreshPages() {
  const r = await api('bpages');
  S.pages = r.pages;
  S.importable = r.importable;
  emit();
}

export async function openPage(id) {
  await save();
  const page = await api('bpage/get', { id });
  resetHistory();
  set({ page, selected: null, hovered: null });
}

// Recarga desde el disco lo que haya cambiado fuera del editor (p. ej. Claude por MCP),
// sólo si no hay cambios propios pendientes de guardar.
export async function reloadFromDisk() {
  if (S.status !== 'saved' || !S.page || dirtyPage || dirtySite) return;
  const [{ site }, page] = await Promise.all([api('site'), api('bpage/get', { id: S.page.id }).catch(() => null)]);
  if (S.status !== 'saved' || dirtyPage || dirtySite) return;
  const changed = JSON.stringify(site) !== JSON.stringify(S.site) || (page && JSON.stringify(page) !== JSON.stringify(S.page));
  if (!changed) return;
  S.site = site;
  if (page) S.page = page;
  if (S.selected && !locate(S.selected)) S.selected = null;
  resetHistory();
  await refreshPages();
  toast('Cambios recibidos desde fuera del editor');
}
