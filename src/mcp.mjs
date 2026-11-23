// Servidor MCP (stdio) para que Claude u otro agente construya el sitio con los mismos bloques del editor.
// Por defecto actúa sobre el proyecto abierto en hubspot-builder; "project" lo cambia.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import * as P from './project.mjs';
import * as St from './store.mjs';
import { CATALOG, PAGE_TEMPLATES, SITE_TEMPLATES, makeBlock } from './blocks.mjs';
import { audit } from './audit.mjs';
import { insert, move, remove, duplicate, find, setStyle, BREAKPOINTS, node, uid } from './model.mjs';
import { ANIMS } from './render.mjs';
import * as Hs from './hubspot-cli.mjs';

const project = z.string().optional().describe('Ruta absoluta del proyecto. Si se omite, el abierto en hubspot-builder.');
const pageRef = z.string().describe('id de la página o su URL (p. ej. "/" o "/contacto")');
const where = z.string().regex(/^(page|header|footer|g:[\w-]+)$/).optional().describe("Árbol: 'page' (por defecto), 'header', 'footer' o 'g:<id>' para un bloque global (ids en list_blocks → globals)");
const treeOf = (site, page, w = 'page') => {
  if (w === 'page') return page.tree;
  const list = w.startsWith('g:') ? site.globals?.[w.slice(2)]?.tree : site[w];
  if (!list) throw new Error(`Árbol no encontrado: ${w}`);
  return list;
};
const ok = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: e.message }] });

function tool(server, name, description, shape, fn) {
  server.registerTool(name, { description, inputSchema: { project, ...shape } }, async (args) => {
    try { return ok(await fn(await P.currentProject(args.project), args)); } catch (e) { return fail(e); }
  });
}

async function resolvePage(root, ref) {
  const pages = await St.listPages(root);
  const p = pages.find((x) => x.id === ref || x.route === ref || x.route === '/' + String(ref).replace(/^\/+/, ''));
  if (!p) throw new Error(`Página no encontrada: ${ref}. Usa list_pages.`);
  return p;
}

// Aplica un cambio a un árbol (página, cabecera o pie) y guarda/regenera.
async function withTree(root, ref, w = 'page', fn) {
  const page = await resolvePage(root, ref);
  const site = await St.loadSite(root);
  const list = treeOf(site, page, w);
  const result = fn(list);
  if (w !== 'page') await St.saveSite(root, site);
  else await St.savePage(root, page);
  return result;
}

// Vista compacta del árbol para que el agente localice ids sin leer todos los estilos.
function outline(list) {
  return list.map((n) => ({
    id: n.id, type: n.type, ...(n.name ? { name: n.name } : {}),
    ...(n.props?.text ? { text: n.props.text.slice(0, 80) } : {}),
    ...(n.children?.length ? { children: outline(n.children) } : {}),
  }));
}

const styleSchema = z.record(z.string(), z.string().nullable()).describe('Propiedades CSS en kebab-case; null las quita. Usa var(--c-primary), var(--c-text), var(--radius)… del tema.');

export async function startMcp() {
  const server = new McpServer({ name: 'hubspot-builder', version: '0.1.0' });

  server.registerTool('list_projects', { description: 'Proyectos registrados y cuál está abierto.', inputSchema: {} }, async () => ok(await P.listProjects()));
  server.registerTool('open_project', { description: 'Registra una carpeta de proyecto y la marca como abierta.', inputSchema: { path: z.string() } }, async ({ path }) => {
    try { return ok({ path: await P.openProject(path) }); } catch (e) { return fail(e); }
  });

  tool(server, 'project_info', 'Resumen: si usa el constructor, páginas, cuenta de HubSpot y git.', {}, async (root) => {
    const builder = St.hasBuilder(root);
    return {
      root, builder,
      pages: builder ? (await St.listPages(root)).map((p) => ({ id: p.id, route: p.route, title: p.title })) : [],
      theme: 'theme/ (tema de HubSpot generado)',
      hubspotAccount: Hs.hasAccount(root),
      git: await P.gitStatus(root),
    };
  });
  tool(server, 'init_builder', 'Activa el constructor en la carpeta: un sitio en blanco o, con siteTemplate (restaurante, portfolio, negocio), uno completo con tema y páginas.', { siteTemplate: z.enum(SITE_TEMPLATES.map((t) => t.id)).optional() }, (root, a) => St.initBuilder(root, { siteTemplate: a.siteTemplate }));

  tool(server, 'list_blocks', 'Bloques para add_block (incluidos los globales, "global:<id>"), diseños para create_page y animaciones para update_node.anim.', {}, async (root) => ({
    blocks: CATALOG.map((b) => ({ id: b.id, group: b.group, label: b.label })),
    globals: Object.entries((await St.loadSite(root)).globals || {}).map(([id, g]) => ({ block: 'global:' + id, where: 'g:' + id, name: g.name })),
    animations: ANIMS.map(([id, label]) => ({ id, label })),
    templates: PAGE_TEMPLATES.map((t) => ({ id: t.id, label: t.label })),
    breakpoints: BREAKPOINTS.map((b) => ({ id: b.id, media: b.media })),
  }));
  tool(server, 'list_pages', 'Páginas del constructor.', {}, async (root) => (await St.listPages(root)).map((p) => ({ id: p.id, route: p.route, title: p.title, draft: !!p.draft })));
  tool(server, 'get_page', 'Árbol de una página. detail=false (por defecto) devuelve un esquema con ids, tipos y textos; true, el modelo completo con props y estilos.', { page: pageRef, detail: z.boolean().optional() }, async (root, a) => {
    const p = await resolvePage(root, a.page);
    if (a.detail) return p;
    const site = await St.loadSite(root);
    return { id: p.id, route: p.route, title: p.title, tree: outline(p.tree), header: outline(site.header), footer: outline(site.footer) };
  });
  tool(server, 'get_node', 'Un bloque completo (props, estilos por tamaño, hijos).', { page: pageRef, node_id: z.string(), where }, async (root, a) => {
    const page = await resolvePage(root, a.page);
    const site = await St.loadSite(root);
    const hit = find(treeOf(site, page, a.where), a.node_id);
    if (!hit) throw new Error('Bloque no encontrado');
    return hit.node;
  });
  tool(server, 'create_page', 'Crea una página (en HubSpot, una plantilla de página con sus secciones como módulos arrastrables) con un diseño de inicio (list_blocks → templates).', {
    route: z.string(), title: z.string(), template: z.string().optional(),
  }, async (root, a) => {
    const p = await St.createPage(root, a);
    return { id: p.id, route: p.route, tree: outline(p.tree) };
  });
  tool(server, 'reorder_pages', 'Fija el orden de las páginas (el del menú automático). pages: ids o URLs en el orden deseado; las que falten van al final.', { pages: z.array(z.string()) }, async (root, a) => {
    const ids = [];
    for (const ref of a.pages) ids.push((await resolvePage(root, ref)).id);
    const site = await St.loadSite(root);
    site.pageOrder = ids;
    await St.saveSite(root, site);
    return (await St.listPages(root)).map((p) => p.route);
  });
  tool(server, 'delete_page', 'Borra una página del constructor y su plantilla generada.', { page: pageRef }, async (root, a) => { await St.deletePage(root, (await resolvePage(root, a.page)).id); return 'Borrada'; });
  tool(server, 'update_page_settings', 'Título, URL, descripción, indexación, borrador, si sale en el menú automático (menu), imagen al compartir (ogImage) y cabecera/pie de una página.', {
    page: pageRef, title: z.string().optional(), route: z.string().optional(), description: z.string().optional(),
    noindex: z.boolean().optional(), draft: z.boolean().optional(), menu: z.boolean().optional(), ogImage: z.string().optional(), header: z.boolean().optional(), footer: z.boolean().optional(),
  }, async (root, a) => {
    const p = await resolvePage(root, a.page);
    for (const k of ['title', 'route', 'description', 'noindex', 'draft', 'header', 'footer', 'ogImage']) if (a[k] !== undefined) p[k] = a[k];
    if (a.menu !== undefined) { if (a.menu) delete p.menu; else p.menu = false; }
    const saved = await St.savePage(root, p);
    return { id: saved.id, route: saved.route, title: saved.title };
  });

  tool(server, 'add_block', 'Añade un bloque del catálogo. Sin parent_id va a la raíz del árbol; index omitido = al final.', {
    page: pageRef, block: z.string(), parent_id: z.string().optional(), index: z.number().int().optional(), where,
  }, async (root, a) => withTree(root, a.page, a.where, (list) => {
    const n = makeBlock(a.block);
    insert(list, a.parent_id || null, a.index ?? null, n);
    return { id: n.id, tree: outline([n]) };
  }));
  tool(server, 'update_node', 'Cambia un bloque: props (texto, html con <strong>/<em>/<u>/<a>/<br> para texto con formato, href, src, alt, level, items, bind, collapse del menú, collection/fields/limit/base de posts…), estilos por tamaño (styles.desktop / tablet / phone), atributos (id, class) o nombre.', {
    page: pageRef, node_id: z.string(), where,
    props: z.record(z.string(), z.any()).optional(),
    styles: z.object({ desktop: styleSchema.optional(), tablet: styleSchema.optional(), phone: styleSchema.optional(), hover: styleSchema.optional() }).optional().describe('hover = estilos al pasar el ratón'),
    anim: z.object({ type: z.string(), duration: z.number().optional(), delay: z.number().optional(), from: z.string().optional(), stagger: z.number().optional(), intensity: z.number().optional(), code: z.string().optional() }).nullable().optional().describe('Animación (list_blocks → animations); null la quita. code: GSAP propio con el, gsap, ScrollTrigger'),
    attrs: z.record(z.string(), z.string().nullable()).optional(),
    name: z.string().optional(),
  }, async (root, a) => withTree(root, a.page, a.where, (list) => {
    const hit = find(list, a.node_id);
    if (!hit) throw new Error('Bloque no encontrado');
    const n = hit.node;
    if (a.props) Object.assign(n.props, a.props);
    for (const [bp, decls] of Object.entries(a.styles || {})) for (const [k, v] of Object.entries(decls || {})) setStyle(n, bp, k, v);
    for (const [k, v] of Object.entries(a.attrs || {})) { if (v === null) delete n.attrs[k]; else n.attrs[k] = v; }
    if (a.name !== undefined) n.name = a.name || undefined;
    if (a.anim === null) delete n.anim; else if (a.anim) n.anim = a.anim;
    return n;
  }));
  tool(server, 'move_node', 'Mueve un bloque dentro del mismo árbol. parent_id omitido = raíz.', { page: pageRef, node_id: z.string(), parent_id: z.string().optional(), index: z.number().int().optional(), where }, (root, a) =>
    withTree(root, a.page, a.where, (list) => { move(list, a.node_id, a.parent_id || null, a.index ?? null); return 'Movido'; }));
  tool(server, 'make_global', 'Convierte un bloque en bloque global reutilizable: lo sustituye por una instancia y devuelve "global:<id>" para añadirlo en otras páginas con add_block.', { page: pageRef, node_id: z.string(), name: z.string(), where }, async (root, a) => {
    const page = await resolvePage(root, a.page);
    const site = await St.loadSite(root);
    const hit = find(treeOf(site, page, a.where), a.node_id);
    if (!hit) throw new Error('Bloque no encontrado');
    const ref = uid();
    site.globals ||= {};
    site.globals[ref] = { name: a.name, tree: [hit.node] };
    hit.list.splice(hit.index, 1, node('global', { ref }));
    await St.saveSite(root, site);
    if ((a.where || 'page') === 'page') await St.savePage(root, page);
    return { block: 'global:' + ref, where: 'g:' + ref };
  });
  tool(server, 'duplicate_node', 'Duplica un bloque justo después de sí mismo.', { page: pageRef, node_id: z.string(), where }, (root, a) =>
    withTree(root, a.page, a.where, (list) => ({ id: duplicate(list, a.node_id).id })));
  tool(server, 'delete_node', 'Borra un bloque y su contenido.', { page: pageRef, node_id: z.string(), where }, (root, a) =>
    withTree(root, a.page, a.where, (list) => { remove(list, a.node_id); return 'Borrado'; }));

  tool(server, 'get_theme', 'Tema del sitio (colores, fuentes, redondeo, ancho máximo), nombre e idioma.', {}, async (root) => {
    const s = await St.loadSite(root);
    return { name: s.name, lang: s.lang, theme: s.theme };
  });
  tool(server, 'set_site_settings', 'Datos de HubSpot del sitio: hubspot.name = carpeta del tema en el Administrador de diseño (por defecto, el nombre del sitio); hubspot.account = cuenta de la CLI a la que se sube (vacía: la predeterminada). SEO, idiomas, cookies y redirecciones se gestionan en HubSpot.', {
    hubspot: z.object({ name: z.string().optional(), account: z.string().optional() }),
  }, async (root, a) => {
    const s = await St.loadSite(root);
    s.hubspot = { ...(s.hubspot || {}), ...a.hubspot };
    await St.saveSite(root, s);
    return { hubspot: s.hubspot };
  });

  tool(server, 'set_theme', 'Cambia el tema: colors {primary, secondary, text, muted, background, surface}, fonts {heading, body}, radius, maxWidth, name, lang.', {
    colors: z.record(z.string(), z.string()).optional(), fonts: z.object({ heading: z.string().optional(), body: z.string().optional() }).optional(),
    radius: z.string().optional(), maxWidth: z.string().optional(), name: z.string().optional(), lang: z.string().optional(),
  }, async (root, a) => {
    const s = await St.loadSite(root);
    Object.assign(s.theme.colors, a.colors || {});
    Object.assign(s.theme.fonts, a.fonts || {});
    if (a.radius) s.theme.radius = a.radius;
    if (a.maxWidth) s.theme.maxWidth = a.maxWidth;
    if (a.name) s.name = a.name;
    if (a.lang) s.lang = a.lang;
    await St.saveSite(root, s);
    return s.theme;
  });

  tool(server, 'list_files', 'Archivos de un directorio del proyecto (por defecto theme, el tema generado).', { dir: z.string().optional() }, (root, a) => P.listFiles(root, a.dir || 'theme'));
  tool(server, 'read_file', 'Lee un archivo del proyecto (ruta relativa).', { file: z.string() }, (root, a) => P.readProjectFile(root, a.file));
  tool(server, 'write_file', 'Escribe un archivo del proyecto. No edites los archivos generados por el constructor (se sobrescriben): usa las herramientas de bloques.', { file: z.string(), content: z.string() }, async (root, a) => {
    if (/^theme\//.test(a.file)) throw new Error('theme/ lo genera el constructor: cámbialo con update_node / add_block.');
    return { file: await P.writeProjectFile(root, a.file, a.content) };
  });
  tool(server, 'audit_site', 'Revisión antes de publicar: texto alternativo, orden de títulos, contraste, enlaces vacíos, descripciones e imágenes pesadas. Cada problema trae page/node para corregirlo.', {}, (root) => audit(root));
  tool(server, 'page_history', 'Versiones anteriores de una página (automáticas y de git). Con kind y ref devuelve esa versión; para restaurarla, guarda su tree con las herramientas de bloques.', { page: z.string(), kind: z.enum(['auto', 'git']).optional(), ref: z.string().optional() }, async (root, a) => {
    const id = (await resolvePage(root, a.page)).id;
    return a.ref ? St.pageVersion(root, { id, kind: a.kind || 'auto', ref: a.ref }) : St.pageHistory(root, { id });
  });
  tool(server, 'check_theme', 'Regenera el tema de HubSpot y lo revisa (JSON, campos de módulos, anotaciones y etiquetas HubL).', {}, (root) => Hs.checkTheme(root));
  tool(server, 'upload_theme', 'Sube el tema a la cuenta de HubSpot conectada (hs upload). Pide permiso al usuario antes. Si no hay cuenta, devuelve el comando para iniciar sesión en Terminal.', {}, (root) => Hs.upload(root));
  tool(server, 'git_status', 'Rama, cambios pendientes y remoto.', {}, (root) => P.gitStatus(root));
  tool(server, 'publish', 'Commit de todos los cambios y push a origin (el hosting despliega desde ahí).', { message: z.string() }, (root, a) => P.publish(root, a));

  await server.connect(new StdioServerTransport());
}
