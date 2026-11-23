// Revisión antes de publicar: accesibilidad (alt, títulos, contraste, enlaces) y rendimiento (imágenes pesadas).
import { listPages, loadSite, listMedia } from './store.mjs';

// ---------- contraste (WCAG) ----------
function rgb(c) {
  c = String(c || '').trim().toLowerCase();
  if (c === 'white') return [255, 255, 255];
  if (c === 'black') return [0, 0, 0];
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    if (h.length === 8 && parseInt(h.slice(6, 8), 16) < 200) return null; // transparente: no se puede juzgar
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (m) { const v = m[1].split(/[ ,/]+/).map(Number); return v.length > 3 && v[3] < 0.8 ? null : v.slice(0, 3); }
  return null;
}
const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a, b) {
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return null;
  const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}
const resolve = (v, theme) => {
  const m = /^var\(--c-([a-z]+)\)$/.exec(String(v || '').trim());
  return m ? theme.colors[m[1]] : v;
};
// Color de fondo de una propiedad «background» (sólo si es un color liso).
const bgOf = (st, theme) => { const v = resolve(st['background-color'] || st.background, theme); return rgb(v) ? v : null; };
const plain = (s) => String(s || '').replace(/<[^>]*>/g, '').trim();

// ---------- revisión ----------
export async function audit(root) {
  const site = await loadSite(root);
  const theme = site.theme;
  const pages = (await listPages(root)).filter((p) => !p.draft);
  const out = [];
  const add = (level, where, msg, extra = {}) => out.push({ level, ...where, msg, ...extra });

  const tc = contrast(theme.colors.text, theme.colors.background);
  if (tc && tc < 4.5) add('error', { area: 'theme' }, `El color del texto y el fondo del tema tienen poco contraste (${tc.toFixed(1)}:1; mínimo 4,5:1).`);
  const mc = contrast(theme.colors.muted, theme.colors.background);
  if (mc && mc < 4.5) add('warn', { area: 'theme' }, `El color secundario («muted») se lee mal sobre el fondo (${mc.toFixed(1)}:1; mínimo 4,5:1).`);

  // Recorre un árbol con el fondo y el color heredados.
  const check = (tree, where, headings) => {
    const visit = (n, bg, fg) => {
      const st = n.styles?.desktop || {};
      const nbg = bgOf(st, theme) || bg;
      const nfg = st.color ? resolve(st.color, theme) : fg;
      const at = { ...where, node: n.id };
      const p = n.props || {};
      if (n.type === 'image' && !p.bind && !String(p.alt || '').trim()) add('error', at, 'Imagen sin texto alternativo (alt): descríbela en Contenido del bloque.');
      if (n.type === 'gallery') for (const [i, im] of (p.images || []).entries()) if (!String(im.alt || '').trim()) { add('error', at, `Galería: la imagen ${i + 1} no tiene texto alternativo.`); break; }
      if ((n.type === 'button' || n.type === 'link') && (!p.href || p.href === '#')) add('warn', at, `El ${n.type === 'button' ? 'botón' : 'enlace'} «${plain(p.text) || 'sin texto'}» no lleva a ninguna parte.`);
      if ((n.type === 'button' || n.type === 'link') && !plain(p.text)) add('error', at, 'Botón o enlace sin texto: un lector de pantalla no sabría qué hace.');
      if (n.type === 'form') add('info', at, 'En HubSpot, elige el formulario en el campo «Formulario» del módulo: los campos dibujados aquí son sólo una muestra.');
      if (n.type === 'heading' && headings && !p.bind) headings.push({ level: Number(p.level) || 2, node: n.id, text: plain(p.text) });
      if (['heading', 'text', 'button', 'link', 'list'].includes(n.type) && (st.color || bgOf(st, theme))) {
        const r = contrast(nfg, nbg);
        const big = n.type === 'heading' && (Number(p.level) || 2) <= 2;
        if (r && r < (big ? 3 : 4.5)) add('error', at, `Poco contraste entre el texto y su fondo (${r.toFixed(1)}:1; mínimo ${big ? '3' : '4,5'}:1).`);
      }
      for (const c of n.children || []) visit(c, nbg, nfg);
    };
    for (const n of tree) visit(n, theme.colors.background, theme.colors.text);
  };
  check(site.header || [], { area: 'header' });
  check(site.footer || [], { area: 'footer' });

  for (const page of pages) {
    const where = { page: page.id, route: page.route, title: page.title };
    if (!page.entry && !page.noindex && !String(page.description || '').trim()) add('warn', where, 'Falta la descripción de la página (la muestran Google y las redes al compartir).');
    const headings = [];
    check(page.tree || [], where, page.entry ? null : headings);
    if (page.entry || page.layout === false) continue;
    const h1 = headings.filter((h) => h.level === 1);
    if (!h1.length) add('warn', where, 'La página no tiene título principal (H1).');
    if (h1.length > 1) add('warn', { ...where, node: h1[1].node }, `Hay ${h1.length} títulos H1: lo normal es uno por página.`);
    let prev = 0;
    for (const h of headings) {
      if (prev && h.level > prev + 1) add('warn', { ...where, node: h.node }, `Salto de nivel de título: de H${prev} a H${h.level} («${h.text.slice(0, 40)}»).`);
      prev = h.level;
    }
  }

  // Imágenes pesadas que se usan en el sitio.
  for (const m of await listMedia(root)) {
    if (!m.uses) continue;
    if (m.size > 400_000) add('warn', { area: 'media', src: m.src }, `«${m.name}» pesa ${Math.round(m.size / 1024)} KB${m.optimizable && !m.optimized ? ': optimízala en Medios' : ''}.`);
    else if (m.optimizable && !m.optimized) add('info', { area: 'media', src: m.src }, `«${m.name}» se puede convertir a WebP con varios tamaños (Medios → Optimizar).`);
  }
  if (!site.seo?.url) add('info', { area: 'seo' }, 'Sin la dirección pública del sitio no se crean sitemap.xml ni las URL canónicas (Sitio → SEO).');
  return out;
}
