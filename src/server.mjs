// Servidor local del constructor: interfaz web + API JSON. Sólo escucha en 127.0.0.1.
import { audit } from './audit.mjs';
import * as Hs from './hubspot-cli.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import * as P from './project.mjs';
import * as St from './store.mjs';
import { CATALOG, PAGE_TEMPLATES } from './blocks.mjs';

const UI_DIR = fileURLToPath(new URL('../ui/', import.meta.url));
// Módulos que comparten servidor y navegador, y dependencias de la UI sin paso de build.
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SHARED = {
  '/shared/model.mjs': here('./model.mjs'),
  '/shared/render.mjs': here('./render.mjs'),
  '/shared/blocks.mjs': here('./blocks.mjs'),
  '/vendor/preact.mjs': here('../node_modules/preact/dist/preact.mjs'),
  '/vendor/hooks.mjs': here('../node_modules/preact/hooks/dist/hooks.mjs'),
  '/vendor/htm.mjs': here('../node_modules/htm/dist/htm.module.js'),
};
// Librerías del lienzo para previsualizar efectos y escenas 3D.
const VENDOR_DIRS = {
};
const PUBLIC_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

async function body(req) {
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 25e6) throw new Error('Petición demasiado grande'); }
  return raw ? JSON.parse(raw) : {};
}

export function startServer({ port = 4319 } = {}) {
  let origin = '';
  const root = () => P.currentProject();

  const routes = {
    'GET /api/projects': async () => ({ ...(await P.listProjects()), home: homedir(), defaultParent: join(homedir(), 'Sites') }),
    'POST /api/projects/open': async (b) => ({ path: await P.openProject(b.path) }),
    'POST /api/projects/create': async (b) => P.createProject(b),
    'POST /api/projects/clone': async (b) => P.cloneProject(b),
    'POST /api/projects/forget': async (b) => { await P.forgetProject(b.path); return {}; },
    'POST /api/projects/close': async () => ({}),
    'POST /api/pick-folder': async (b) => {
      if (process.platform !== 'darwin') throw new Error('El selector de carpetas sólo está disponible en macOS; escribe la ruta.');
      const prompt = String(b.prompt || 'Elige una carpeta').replace(/["\\]/g, '');
      const r = await P.run('osascript', ['-e', `POSIX path of (choose folder with prompt "${prompt}")`], homedir(), { timeout: 10 * 60_000 });
      if (r.code !== 0) return { path: null }; // cancelado
      return { path: r.out.trim().replace(/\/$/, '') };
    },

    'GET /api/site': async () => {
      const r = await root();
      return { hasBuilder: St.hasBuilder(r), site: St.hasBuilder(r) ? await St.loadSite(r) : null };
    },
    'POST /api/site/init': async (b) => St.initBuilder(await root(), b),
    'POST /api/site/save': async (b) => St.saveSite(await root(), b.site),
    'GET /api/bpages': async () => {
      const r = await root();
      return { pages: await St.listPages(r), importable: [] };
    },
    'POST /api/bpage/get': async (b) => St.loadPage(await root(), b.id),
    'POST /api/bpage/save': async (b) => St.savePage(await root(), b.page),
    'POST /api/bpage/create': async (b) => St.createPage(await root(), b),
    'POST /api/bpage/history': async (b) => St.pageHistory(await root(), b),
    'POST /api/bpage/version': async (b) => St.pageVersion(await root(), b),
    'POST /api/bpage/delete': async (b) => { await St.deletePage(await root(), b.id); return {}; },
    'GET /api/catalog': async () => ({ blocks: CATALOG.map(({ make: _m, ...b }) => b), templates: PAGE_TEMPLATES.map(({ make: _m, ...t }) => t) }),
    'POST /api/upload': async (b) => St.uploadImage(await root(), b),
    'GET /api/uploads': async () => St.listUploads(await root()),
    'GET /api/media': async () => St.listMedia(await root()),
    'GET /api/sections': async () => P.listSections(),
    'POST /api/sections/save': async (b) => P.saveSection(b),
    'POST /api/sections/delete': async (b) => P.deleteSection(b),
    'POST /api/media/alt': async (b) => St.setMediaAlt(await root(), b),
    'POST /api/media/delete': async (b) => St.deleteMedia(await root(), b),
    'POST /api/media/optimize': async (b) => St.optimizeMedia(await root(), b),

    'GET /api/files': async () => P.listFiles(await root()),
    'POST /api/file/read': async (b) => ({ file: b.file, content: await P.readProjectFile(await root(), b.file) }),
    'POST /api/file/write': async (b) => ({ file: await P.writeProjectFile(await root(), b.file, b.content) }),

    'GET /api/git': async () => P.gitStatus(await root()),
    'POST /api/git/publish': async (b) => P.publish(await root(), b),
    'POST /api/git/github': async (b) => P.createGithubRepo(await root(), b),
    'POST /api/build': async () => Hs.checkTheme(await root()),
    'GET /api/hubspot': async () => ({ account: Hs.hasAccount(await root()), login: Hs.LOGIN }),
    'POST /api/hubspot/upload': async () => Hs.upload(await root()),
    'GET /api/audit': async () => audit(await root()),
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const host = (req.headers.host || '').split(':')[0];
    if (host !== '127.0.0.1' && host !== 'localhost') { res.writeHead(403).end(); return; }

    if (url.pathname.startsWith('/api/')) {
      // Cabecera propia: un sitio web ajeno no puede enviarla sin CORS, que no se concede.
      if (req.headers['x-astro-builder'] !== '1') { res.writeHead(403).end(); return; }
      const handler = routes[`${req.method} ${url.pathname}`];
      if (!handler) { res.writeHead(404).end(); return; }
      try {
        const data = await handler(req.method === 'POST' ? await body(req) : {});
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(data ?? {}));
      } catch (e) {
        res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }));
      }
      return;
    }

    const shared = SHARED[url.pathname];
    if (shared) {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(await readFile(shared));
      return;
    }
    const dir = Object.keys(VENDOR_DIRS).find((d) => url.pathname.startsWith(d));
    if (dir) {
      const rest = url.pathname.slice(dir.length);
      if (!/^[\w.-]+(\/[\w.-]+)*\.js$/.test(rest) || rest.includes('..')) { res.writeHead(404).end(); return; }
      try { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'max-age=3600' }).end(await readFile(join(VENDOR_DIRS[dir], rest))); } catch { res.writeHead(404).end(); }
      return;
    }
    // Archivos de public/ del proyecto (imágenes subidas, favicon…), para el lienzo y Medios.
    const pub = !url.pathname.startsWith('/vendor/') && decodeURIComponent(url.pathname);
    if (pub && !pub.includes('..') && /^\/[\w./ -]+$/.test(pub) && PUBLIC_TYPES[extname(pub).toLowerCase()]) {
      try {
        const data = await readFile(join(await root(), 'public', pub));
        res.writeHead(200, { 'content-type': PUBLIC_TYPES[extname(pub).toLowerCase()], 'cache-control': 'no-store' }).end(data);
        return;
      } catch {}
    }
    // Manual de uso (docs/manual.md) como página, para el menú Ayuda y el enlace de la pantalla de proyectos.
    if (url.pathname === '/manual' || url.pathname === '/tecnica') {
      const { marked } = await import('marked');
      const md = await readFile(here(`../docs/${url.pathname.slice(1)}.md`), 'utf8');
      const page = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manual de hubspot-builder</title>
<style>body{font:16px/1.65 system-ui,sans-serif;max-width:820px;margin:0 auto;padding:32px 24px 80px;color:#1f2937;background:#fff}h1,h2,h3{line-height:1.25}h2{margin-top:2em;border-bottom:1px solid #e5e7eb;padding-bottom:6px}code{background:#f3f4f6;padding:1px 5px;border-radius:4px}pre{background:#f3f4f6;padding:12px;border-radius:6px;overflow:auto}table{border-collapse:collapse}td,th{border:1px solid #e5e7eb;padding:6px 10px;text-align:left}a{color:#4f46e5}
@media (prefers-color-scheme:dark){body{background:#111214;color:#e5e7eb}code,pre{background:#1f2125}td,th,h2{border-color:#2a2d33}a{color:#a5b4fc}}</style></head><body>${marked.parse(md).replace(/href="(manual|tecnica)\.md"/g, 'href="/$1"')}</body></html>`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page);
      return;
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[\w.-]+(\/[\w.-]+)?$/.test(name) || name.includes('..')) { res.writeHead(404).end(); return; }
    try {
      const data = await readFile(join(UI_DIR, name));
      res.writeHead(200, { 'content-type': TYPES[extname(name)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
    } catch { res.writeHead(404).end(); }
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      origin = `http://127.0.0.1:${server.address().port}`;
      resolve({ server, url: origin + '/' });
    });
  });
}

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
