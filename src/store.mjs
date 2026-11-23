// Modelo en disco (<proyecto>/.builder) y regeneración del tema de HubSpot (<proyecto>/theme).
import { readFile, writeFile, mkdir, readdir, rm, copyFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import { newPage, slug, uid, walk } from './model.mjs';
import { DEFAULT_THEME } from './render.mjs';
import { header, footer, makeTemplate, SITE_TEMPLATES } from './blocks.mjs';
import { run } from './project.mjs';
import { THEME_DIR, themeFiles, themeImages } from './hubspot.mjs';

const B = (root, ...p) => join(root, '.builder', ...p);
const readJson = async (f, fb) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return fb; } };
async function writeJson(f, data) { await mkdir(dirname(f), { recursive: true }); await writeFile(f, JSON.stringify(data, null, 2) + '\n'); }

export const hasBuilder = (root) => existsSync(B(root, 'site.json'));
// ---------- tema ----------

// Escribe el tema completo en theme/ y borra lo que ya no se genera (la lista queda en .builder/theme-files.json).
// theme/ es del constructor: no se edita a mano.
export async function writeTheme(root, site, pages) {
  site ||= await loadSite(root);
  pages ||= await listPages(root);
  const files = themeFiles(site, pages);
  const dir = join(root, THEME_DIR);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    await mkdir(dirname(abs), { recursive: true });
    const prev = existsSync(abs) ? await readFile(abs, 'utf8') : null;
    if (prev !== content) await writeFile(abs, content);
  }
  const images = themeImages(files);
  for (const f of images) {
    const from = join(root, 'public/uploads', f);
    if (existsSync(from)) { await mkdir(join(dir, 'images'), { recursive: true }); await copyFile(from, join(dir, 'images', f)); }
  }
  const now = [...Object.keys(files), ...images.map((f) => `images/${f}`)];
  const before = await readJson(B(root, 'theme-files.json'), []);
  for (const f of before) if (!now.includes(f) && existsSync(join(dir, f))) await rm(join(dir, f));
  // Carpetas de módulos que quedaron vacías.
  try { for (const d of await readdir(join(dir, 'modules'))) if (!(await readdir(join(dir, 'modules', d))).length) await rm(join(dir, 'modules', d), { recursive: true }); } catch {}
  await writeJson(B(root, 'theme-files.json'), now);
  return { dir, files: now.length };
}

// ---------- sitio ----------

export function defaultSite() {
  return { lang: 'es', name: 'Mi sitio', theme: structuredClone(DEFAULT_THEME), header: [header()], footer: [footer()] };
}

export async function loadSite(root) {
  const site = await readJson(B(root, 'site.json'), null);
  if (!site) throw new Error('Este proyecto aún no usa el constructor visual.');
  // Los menús del pie de sitios anteriores no se pliegan en móvil.
  // Tampoco tienen desplegables: en el pie se abrirían por debajo de la página.
  walk(site.footer || [], (n) => {
    if (n.type !== 'menu') return;
    if (n.props.collapse === undefined) n.props.collapse = 'never';
    if (n.props.flat === undefined) n.props.flat = true;
  });
  return site;
}

export async function saveSite(root, site) {
  await writeJson(B(root, 'site.json'), site);
  await regenerateGlobals(root, site);
  return site;
}

export const regenerateGlobals = (root, site) => writeTheme(root, site);

// ---------- páginas ----------

export async function listPages(root) {
  let names = [];
  try { names = (await readdir(B(root, 'pages'))).filter((f) => f.endsWith('.json')); } catch { return []; }
  const pages = await Promise.all(names.map((f) => readJson(B(root, 'pages', f), null)));
  // Orden del menú: el que fije el usuario (site.pageOrder); las páginas sin colocar van al final, la portada primero.
  const order = (await readJson(B(root, 'site.json'), {})).pageOrder || [];
  const pos = (p) => { const i = order.indexOf(p.id); return i < 0 ? Infinity : i; };
  return pages.filter(Boolean).sort((a, b) => pos(a) - pos(b) || (a.route === '/' ? -1 : b.route === '/' ? 1 : a.route.localeCompare(b.route)));
}

export async function loadPage(root, id) {
  if (!/^[\w-]+$/.test(id || '')) throw new Error('Página no válida');
  const p = await readJson(B(root, 'pages', id + '.json'), null);
  if (!p) throw new Error('Página no encontrada');
  return p;
}

export async function savePage(root, page) {
  if (!/^[\w-]+$/.test(page.id || '')) throw new Error('Página no válida');
  page.route = '/' + slug(page.route);
  const pages = await listPages(root);
  const clash = pages.find((p) => p.id !== page.id && p.route === page.route);
  if (clash) throw new Error(`La URL ${page.route} ya la usa «${clash.title}»`);
  const prev = pages.find((p) => p.id === page.id);
  if (prev) await snapshot(root, prev);
  await writeJson(B(root, 'pages', page.id + '.json'), page);
  await writeTheme(root, null, [...pages.filter((p) => p.id !== page.id), page]);
  return page;
}

export async function createPage(root, { route, title, template = 'blank' }) {
  return savePage(root, newPage({ route, title: title || route, tree: makeTemplate(template) }));
}

export async function deletePage(root, id) {
  await loadPage(root, id);
  await rm(B(root, 'pages', id + '.json'));
  await writeTheme(root);
}

// ---------- historial ----------

// Antes de guardar, la versión anterior queda en .builder/history/<id>/ (como mucho una cada 2 minutos y 40 por página).
// Además, las versiones publicadas con git. history/ no se sube al repositorio.
const HISTORY_GAP = 2 * 60_000;
const HISTORY_MAX = 40;
async function snapshot(root, page) {
  const dir = B(root, 'history', page.id);
  await mkdir(dir, { recursive: true });
  if (!existsSync(B(root, '.gitignore'))) await writeFile(B(root, '.gitignore'), 'history/\n');
  const list = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  const last = list.length ? Number(list[list.length - 1].slice(0, -5)) : 0;
  if (Date.now() - last < HISTORY_GAP) return;
  await writeJson(join(dir, `${Date.now()}.json`), page);
  for (const f of list.slice(0, Math.max(0, list.length + 1 - HISTORY_MAX))) await rm(join(dir, f));
}
export async function pageHistory(root, { id }) {
  await loadPage(root, id);
  const out = [];
  try {
    for (const f of await readdir(B(root, 'history', id))) if (f.endsWith('.json')) out.push({ kind: 'auto', ref: f.slice(0, -5), at: Number(f.slice(0, -5)) });
  } catch {}
  const git = await run('git', ['log', '-n', '30', '--format=%H%x09%at%x09%s', '--', `.builder/pages/${id}.json`], root);
  if (git.code === 0) for (const l of git.out.trim().split('\n').filter(Boolean)) {
    const [ref, at, ...msg] = l.split('\t');
    out.push({ kind: 'git', ref, at: Number(at) * 1000, label: msg.join('\t') });
  }
  return out.sort((a, b) => b.at - a.at);
}
export async function pageVersion(root, { id, kind, ref }) {
  await loadPage(root, id);
  if (kind === 'git') {
    if (!/^[0-9a-f]{7,40}$/.test(ref)) throw new Error('Versión no válida');
    const r = await run('git', ['show', `${ref}:.builder/pages/${id}.json`], root);
    if (r.code !== 0) throw new Error('No se encontró esa versión en git');
    return JSON.parse(r.out);
  }
  if (!/^\d+$/.test(ref)) throw new Error('Versión no válida');
  return readJson(B(root, 'history', id, `${ref}.json`), null);
}

// ---------- inicio ----------

// Prepara el constructor en una carpeta: sitio por defecto (o una plantilla de sitio completa) y su tema.
export async function initBuilder(root, { template = 'blank', siteTemplate = null } = {}) {
  if (hasBuilder(root)) return { site: await loadSite(root), failed: [] };
  const site = defaultSite();
  site.name = basename(root);
  site.header[0].children[0].children[0].props.text = site.name;
  const full = SITE_TEMPLATES.find((t) => t.id === siteTemplate);
  if (full) Object.assign(site.theme.colors, full.theme.colors), Object.assign(site.theme.fonts, full.theme.fonts);
  await writeJson(B(root, 'site.json'), site);
  if (!existsSync(B(root, '.gitignore'))) await writeFile(B(root, '.gitignore'), 'history/\n');
  const pages = full ? full.pages.map((t) => newPage({ route: t.route, title: t.title, tree: t.make() })) : [newPage({ route: '/', title: 'Inicio', tree: makeTemplate(template) })];
  for (const p of pages) await writeJson(B(root, 'pages', p.id + '.json'), p);
  await writeTheme(root, site);
  return { site, failed: [] };
}

// ---------- imágenes ----------

const IMG = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif']);
const MODELS = new Set(['.glb', '.gltf']);

// Las imágenes se guardan en WebP (máx. 2000 px) con versiones de 480, 960 y 1440 px para srcset.
const RASTER = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif']);
const WIDTHS = [480, 960, 1440];
const VARIANT = /-(\d+)w\.webp$/;
let sharpLib;
const sharp = async () => (sharpLib ||= (await import('sharp')).default);
async function writeOptimized(root, base, buf) {
  const S = await sharp();
  const img = S(buf, { animated: false }).rotate();
  const { width = 0 } = await img.metadata();
  const main = Math.min(width || 2000, 2000);
  const dir = join(root, 'public/uploads');
  await mkdir(dir, { recursive: true });
  await S(buf).rotate().resize({ width: main, withoutEnlargement: true }).webp({ quality: 80 }).toFile(join(dir, `${base}.webp`));
  for (const w of WIDTHS) if (w < main) await S(buf).rotate().resize({ width: w }).webp({ quality: 78 }).toFile(join(dir, `${base}-${w}w.webp`));
  return { src: `/uploads/${base}.webp`, srcset: srcsetOf(`${base}.webp`, (await readdir(dir)), main) };
}
function srcsetOf(file, files, mainWidth) {
  const base = file.replace(/\.webp$/, '');
  const ws = files.map((f) => f.startsWith(base + '-') && VARIANT.exec(f.slice(base.length))?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  if (!ws.length) return '';
  return [...ws.map((w) => `/uploads/${base}-${w}w.webp ${w}w`), mainWidth ? `/uploads/${file} ${mainWidth}w` : ''].filter(Boolean).join(', ');
}

export async function uploadImage(root, { name, data }) {
  const ext = extname(name || '').toLowerCase();
  if (!IMG.has(ext) && !MODELS.has(ext)) throw new Error('Formato no admitido: usa una imagen o un modelo .glb/.gltf');
  const base = `${slug(basename(name, ext)).replace(/\//g, '-') || 'imagen'}-${uid()}`;
  const buf = Buffer.from(String(data).replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.length > 15 * 1024 * 1024) throw new Error('El archivo supera 15 MB');
  if (RASTER.has(ext)) {
    try { return await writeOptimized(root, base, buf); } catch {} // si no se puede leer, se guarda tal cual
  }
  await mkdir(join(root, 'public/uploads'), { recursive: true });
  await writeFile(join(root, 'public/uploads', base + ext), buf);
  return { src: `/uploads/${base}${ext}` };
}

// Optimiza una imagen ya subida: crea su WebP y sus tamaños, cambia todas las referencias del sitio y borra el original.
export async function optimizeMedia(root, { src }) {
  const abs = uploadPath(root, src);
  const ext = extname(abs).toLowerCase();
  if (!RASTER.has(ext)) throw new Error('Sólo se optimizan PNG, JPG, WebP y AVIF');
  const file = basename(abs);
  const base = ext === '.webp' ? file.slice(0, -5) + '-o' : file.slice(0, -ext.length);
  const before = (await stat(abs)).size;
  const out = await writeOptimized(root, base, await readFile(abs)).catch(() => { throw new Error(`No se pudo leer «${basename(abs)}»: el archivo parece dañado.`); });
  const after = (await stat(join(root, 'public', out.src))).size;
  // Las referencias en el modelo (JSON) se cambian como texto: la ruta es única.
  // Los bloques Imagen que la usan ganan además sus tamaños (srcset).
  const addSrcset = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.type === 'image' && o.props?.src === out.src && out.srcset) o.props.srcset = out.srcset;
    for (const v of Object.values(o)) addSrcset(v);
  };
  const swap = async (f) => {
    const t = await readFile(f, 'utf8');
    if (!t.includes(src)) return;
    const data = JSON.parse(t.split(src).join(out.src));
    addSrcset(data);
    await writeJson(f, data);
  };
  await swap(B(root, 'site.json'));
  for (const f of await readdir(B(root, 'pages'))) if (f.endsWith('.json')) await swap(B(root, 'pages', f));
  const alts = await readJson(B(root, 'media.json'), {});
  if (alts[src]) { alts[out.src] = alts[src]; delete alts[src]; await writeJson(B(root, 'media.json'), alts); }
  await rm(abs);
  await regenerateGlobals(root);
  return { ...out, before, after };
}

export async function listUploads(root) {
  try {
    return (await readdir(join(root, 'public/uploads'))).filter((f) => IMG.has(extname(f).toLowerCase())).map((f) => `/uploads/${f}`);
  } catch { return []; }
}

// Biblioteca: cada archivo de public/uploads con su tamaño, su texto alternativo y cuántas veces lo usa el sitio.
const uploadPath = (root, src) => {
  const name = String(src || '').replace(/^\/uploads\//, '');
  if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) throw new Error('Archivo no válido');
  return join(root, 'public/uploads', name);
};
export async function listMedia(root) {
  let files = [];
  try { files = await readdir(join(root, 'public/uploads')); } catch { return []; }
  const alts = await readJson(B(root, 'media.json'), {});
  let model = '';
  try { model = await readFile(B(root, 'site.json'), 'utf8'); } catch {}
  try { for (const f of await readdir(B(root, 'pages'))) model += await readFile(B(root, 'pages', f), 'utf8'); } catch {}
  const out = [];
  for (const f of files) {
    const ext = extname(f).toLowerCase();
    if ((!IMG.has(ext) && !MODELS.has(ext)) || VARIANT.test(f)) continue; // los tamaños van con su imagen
    const src = `/uploads/${f}`;
    const st = await stat(join(root, 'public/uploads', f));
    let width = 0;
    if (RASTER.has(ext)) try { width = (await (await sharp())(join(root, 'public/uploads', f)).metadata()).width || 0; } catch {}
    const srcset = ext === '.webp' ? srcsetOf(f, files, width) : '';
    out.push({ src, name: f, size: st.size, at: st.mtimeMs, width, srcset, optimized: !!srcset || (ext === '.webp' && width <= 480), optimizable: RASTER.has(ext), alt: alts[src] || '', uses: model.split(src).length - 1, model: MODELS.has(ext) });
  }
  return out.sort((a, b) => b.at - a.at);
}
export async function setMediaAlt(root, { src, alt }) {
  uploadPath(root, src);
  const alts = await readJson(B(root, 'media.json'), {});
  if (alt) alts[src] = alt; else delete alts[src];
  await writeJson(B(root, 'media.json'), alts);
  return { src, alt };
}
export async function deleteMedia(root, { src }) {
  await rm(uploadPath(root, src));
  // Con la imagen se van sus tamaños.
  const base = basename(src).replace(/\.webp$/, '');
  for (const f of await readdir(join(root, 'public/uploads'))) if (f.startsWith(base + '-') && VARIANT.test(f) && f.slice(base.length).match(/^-\d+w\.webp$/)) await rm(join(root, 'public/uploads', f));
  const alts = await readJson(B(root, 'media.json'), {});
  delete alts[src];
  await writeJson(B(root, 'media.json'), alts);
  return { src };
}
