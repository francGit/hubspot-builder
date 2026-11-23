// Modelo → tema de HubSpot (HubL): theme.json, campos del tema, CSS, layout, partials, plantillas con dnd_area y módulos.
// Cada bloque de nivel superior de una página es un módulo; sus textos, imágenes y enlaces son campos editables en HubSpot.
import { renderList, cssFor, esc, escAttr, attrString, richHtml, linked, DEFAULT_THEME, FONTS, ANIM_SCRIPT, POSTS_CSS, PROSE_CSS } from './render.mjs';
import { clone, slug } from './model.mjs';

export const THEME_DIR = 'theme';
export const MARK = 'hubspot-builder: archivo generado';

export const themeName = (site) => (site.hubspot?.name || slug(site.name || 'mi-tema').replace(/\//g, '-') || 'mi-tema').slice(0, 60);

// ---------- HubL ----------

// Valor JSON → literal de HubL para los parámetros de dnd_module. Las comillas dobles del texto pasan a &quot;.
export function hubl(v) {
  if (v == null) return '""';
  // Las llaves pasan a entidades: un texto con «%}» o «}}» no puede cerrar la etiqueta ni inyectar HubL.
  if (typeof v === 'string') return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '&quot;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;').replace(/\r?\n/g, ' ')}"`;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return `[${v.map(hubl).join(', ')}]`;
  return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${hubl(x)}`).join(', ')} }`;
}

// Texto con formato → HTML para un campo richtext (atributos con comilla simple: el valor va entre comillas dobles).
const richValue = (p) => `<p>${p.html ? richHtml(p.html) : esc(p.text).replace(/\n/g, '<br />')}</p>`.replace(/"/g, "'");
const plain = (p) => String(p.html ? p.html.replace(/<[^>]*>/g, '') : p.text ?? '').replace(/\s+/g, ' ').trim();
const linkValue = (href, newTab) => ({ url: { type: 'EXTERNAL', href: href || '#' }, open_in_new_tab: !!newTab, no_follow: false });
// Las imágenes subidas viajan con el tema (images/); las de fuera, tal cual.
const imgSrc = (src) => (/^\/uploads\//.test(src || '') ? 'theme:' + src.slice('/uploads/'.length) : src || '');

// ---------- de bloque a campos ----------

// Lo que se puede editar en HubSpot: tipo de bloque → campo de módulo.
const LABELS = { heading: 'Título', text: 'Texto', image: 'Imagen', button: 'Botón', link: 'Enlace', list: 'Lista', gallery: 'Galería', faq: 'Preguntas', video: 'Vídeo', map: 'Mapa', form: 'Formulario', menu: 'Menú' };
const DROPPED = new Set(['popup', 'posts', 'entrycontent', 'langswitch', 'scene3d']);
// Props que son contenido (campos) y no diseño: no cuentan para saber si dos secciones son el mismo módulo.
const CONTENT = new Set(['text', 'html', 'href', 'src', 'srcset', 'sizes', 'alt', 'items', 'images', 'url', 'title', 'query', 'fields', 'action', 'submit', 'newTab', 'provider', 'formName', 'placeholder']);

function fieldOf(n, name, label) {
  const p = n.props || {};
  switch (n.type) {
    case 'heading': return [{ name, label, type: 'text', default: plain(p) }, plain(p)];
    case 'text': return [{ name, label, type: 'richtext', default: richValue(p) }, richValue(p)];
    case 'image': { const v = { src: imgSrc(p.src), alt: p.alt || '', loading: 'lazy' }; return [{ name, label, type: 'image', responsive: true, resizable: true, default: v }, v]; }
    case 'button':
    case 'link': {
      const v = { text: plain(p), link: linkValue(p.href, p.newTab) };
      return [{ name, label, type: 'group', children: [{ name: 'text', label: 'Texto', type: 'text', default: v.text }, { name: 'link', label: 'Enlace', type: 'link', supported_types: ['EXTERNAL', 'CONTENT', 'FILE', 'EMAIL_ADDRESS'], default: v.link }], default: v }, v];
    }
    case 'list': { const v = (p.items || []).map(String); return [{ name, label, type: 'text', occurrence: { min: 0, max: null, default: v.length }, default: v }, v]; }
    case 'gallery': {
      const v = (p.images || []).map((i) => ({ src: imgSrc(i.src), alt: i.alt || '', loading: 'lazy' }));
      return [{ name, label, type: 'image', occurrence: { min: 0, max: null, default: v.length }, default: v }, v];
    }
    case 'faq': {
      const v = (p.items || []).map((i) => ({ q: String(i.q || ''), a: String(i.a || '') }));
      return [{ name, label, type: 'group', occurrence: { min: 0, max: null, default: v.length }, children: [{ name: 'q', label: 'Pregunta', type: 'text', default: '' }, { name: 'a', label: 'Respuesta', type: 'text', default: '' }], default: v }, v];
    }
    case 'video': return [{ name, label: label + ' (URL de YouTube o Vimeo)', type: 'text', default: p.url || '' }, p.url || ''];
    case 'map': return [{ name, label: label + ' (dirección)', type: 'text', default: p.query || '' }, p.query || ''];
    case 'form': return [{ name, label, type: 'form', default: { response_type: 'inline', message: '¡Gracias! Te responderemos pronto.' } }, undefined];
    case 'menu': return [{ name, label, type: 'menu', help_text: 'Vacío: el menú principal del sitio (Ajustes → Contenido → Menús).' }, undefined];
    default: return null;
  }
}

const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

// Huella del diseño de un árbol: estructura, estilos y props que no son contenido.
function fingerprint(n) {
  const props = Object.fromEntries(Object.entries(n.props || {}).filter(([k]) => !CONTENT.has(k)));
  return JSON.stringify([n.type, props, n.styles || {}, n.attrs || {}, n.anim || null, (n.children || []).map(fingerprint)]);
}

// Prepara un árbol como módulo: ids estables (b-<módulo>-<k>), campos y los valores de esta instancia.
export function moduleOf(tree, name = null) {
  const fp = fingerprint(tree);
  name ||= 'seccion-' + hash(fp);
  const t = clone(tree);
  const fields = [];
  const values = {};
  const count = {};
  let k = 0;
  const visit = (n) => {
    n.id = `${name}-${k++}`;
    const f = !DROPPED.has(n.type) && LABELS[n.type] && fieldOf(n, '', '');
    if (f) {
      count[n.type] = (count[n.type] || 0) + 1;
      const fname = `${n.type}_${count[n.type]}`;
      const [def, value] = fieldOf(n, fname, `${LABELS[n.type]} ${count[n.type]}`);
      n.hs = fname;
      fields.push(def);
      if (value !== undefined) values[fname] = value;
    }
    (n.children || []).forEach(visit);
  };
  visit(t);
  const firstHeading = fields.find((f) => f.name.startsWith('heading_'))?.default;
  const label = tree.name || (firstHeading ? firstHeading.slice(0, 40) : LABELS[tree.type] || 'Sección');
  return { name, fp, tree: t, fields, values, label };
}

// Cómo se pinta en HubL cada bloque con campo. El resto lo pinta render.mjs tal cual.
function hook(themeDir) {
  return (n, ctx) => {
    if (DROPPED.has(n.type)) return `<!-- ${esc(n.type)}: no disponible en HubSpot -->`;
    if (n.type === 'search') {
      return `<form${attrString(n, ctx, 'ab-search')} action="/hs-search-results" role="search"><input type="search" name="term" aria-label="Buscar" placeholder="${escAttr(n.props?.placeholder || 'Buscar en el sitio…')}" /></form>`;
    }
    const f = n.hs;
    if (!f) return null;
    const a = (extra) => attrString(n, ctx, extra);
    const m = `module.${f}`;
    const img = (v, attrs) => `{% set ab_src = ${v}.src %}{% if ab_src is string_startingwith "theme:" %}{% set ab_src = get_asset_url("/${themeDir}/images/" ~ ab_src|replace("theme:", "")) %}{% endif %}{% if ab_src %}<img${attrs} src="{{ ab_src }}" alt="{{ ${v}.alt }}" loading="lazy" decoding="async" />{% endif %}`;
    switch (n.type) {
      case 'heading': { const l = Math.min(6, Math.max(1, Number(n.props.level) || 2)); return `<h${l}${a()}>{{ ${m} }}</h${l}>`; }
      case 'text': return `<div${a()}>{{ ${m} }}</div>`;
      case 'image': return linked(n.props, img(m, a()));
      case 'button':
      case 'link': return `<a${a()} href="{{ ${m}.link.url.href|escape_attr }}"{% if ${m}.link.open_in_new_tab %} target="_blank" rel="noopener"{% endif %}>{{ ${m}.text }}</a>`;
      case 'list': { const tag = n.props.ordered ? 'ol' : 'ul'; return `<${tag}${a()}>{% for item in ${m} %}<li>{{ item }}</li>{% endfor %}</${tag}>`; }
      case 'gallery': return `<div${a()}>{% for item in ${m} %}${img('item', '')}{% endfor %}</div>`;
      case 'faq': return `<div${a()}>{% for item in ${m} %}<details><summary>{{ item.q }}</summary><p>{{ item.a }}</p></details>{% endfor %}</div>`;
      case 'video':
        return `<div${a()}>{% set ab_v = ${m}|regex_replace("^.*(?:youtube\\\\.com/(?:watch\\\\?v=|embed/|shorts/)|youtu\\\\.be/)([\\\\w-]{6,}).*$", "https://www.youtube-nocookie.com/embed/$1")|regex_replace("^.*vimeo\\\\.com/(?:video/)?(\\\\d+).*$", "https://player.vimeo.com/video/$1") %}{% if ab_v %}<iframe src="{{ ab_v }}" title="Vídeo" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen style="width:100%;aspect-ratio:16/9;border:0"></iframe>{% endif %}</div>`;
      case 'map': return `<div${a()}><iframe src="https://www.google.com/maps?q={{ ${m}|urlencode }}&output=embed" title="Mapa" loading="lazy" style="width:100%;height:100%;min-height:inherit;border:0"></iframe></div>`;
      case 'form':
        return `<div${a('ab-form')}>{% form form_to_use="{{ ${m}.form_id }}" response_response_type="{{ ${m}.response_type }}" response_message="{{ ${m}.message }}" response_redirect_id="{{ ${m}.redirect_id }}" response_redirect_url="{{ ${m}.redirect_url }}" %}</div>`;
      case 'menu': {
        const p = n.props || {};
        const link = (v) => `<a href="{{ ${v}.url }}"{% if ${v}.activeNode %} aria-current="page"{% endif %}>{{ ${v}.label }}</a>`;
        const items = p.flat
          ? `{% for item in ab_menu.children %}${link('item')}{% for c in item.children %}${link('c')}{% endfor %}{% endfor %}`
          : `{% for item in ab_menu.children %}{% if item.children %}<div class="ab-sub">${link('item')}<div class="ab-sub-menu">{% for c in item.children %}${link('c')}{% endfor %}</div></div>{% else %}${link('item')}{% endif %}{% endfor %}`;
        const open = `{% set ab_menu = menu(${m} or "default") %}`;
        const collapse = ['phone', 'tablet'].includes(p.collapse ?? 'phone') ? (p.collapse ?? 'phone') : null;
        if (!collapse) return `${open}<nav${a('ab-menu')}>${items}</nav>`;
        const toggle = "var n=this.parentElement;n.classList.toggle('ab-open');this.setAttribute('aria-expanded',n.classList.contains('ab-open'))";
        return `${open}<nav${a(`ab-menu ab-collapse-${collapse}`)}><button type="button" class="ab-burger" aria-label="Abrir menú" aria-expanded="false" onclick="${escAttr(toggle)}"><span></span><span></span><span></span></button><div class="ab-menu-links">${items}</div></nav>`;
      }
      default: return null;
    }
  };
}

// ---------- archivos ----------

// Las anotaciones son YAML: el texto va entre comillas para que «:» o «#» no lo rompan.
const annot = (o) => `<!--\n${Object.entries(o).map(([k, v]) => `  ${k}: ${k === 'label' ? JSON.stringify(String(v)) : v}`).join('\n')}\n-->\n`;
const json = (v) => JSON.stringify(v, null, 2) + '\n';

function moduleFiles(mod, site, themeDir, { label, global = false } = {}) {
  const ctx = { mode: 'hubl', site, pages: [], lang: site.lang || 'es', hook: hook(themeDir) };
  const dir = `modules/${mod.name}.module`;
  return {
    [`${dir}/meta.json`]: json({ label: label || mod.label, css_assets: [], external_js: [], global, help_text: '', host_template_types: ['PAGE', 'BLOG_POST', 'BLOG_LISTING'], js_assets: [], other_assets: [], smart_type: 'NOT_SMART', tags: [], is_available_for_new_content: true }),
    [`${dir}/fields.json`]: json(mod.fields),
    [`${dir}/module.html`]: `{# ${MARK} #}\n${renderList([mod.tree], ctx)}\n`,
    [`${dir}/module.css`]: cssFor([mod.tree], site) + '\n',
  };
}

const templateName = (page) => (page.route === '/' ? 'home' : page.route.slice(1).replace(/\//g, '-'));

function themeFields(theme) {
  const c = { ...DEFAULT_THEME.colors, ...(theme.colors || {}) };
  const font = (f) => (FONTS.includes(f) && f !== 'Sistema' ? { font: f, font_set: 'GOOGLE' } : { font: 'Arial', font_set: 'DEFAULT' });
  const px = (v, d) => Number.parseFloat(v) || d;
  const COLOR_LABELS = { primary: 'Principal', secondary: 'Secundario', text: 'Texto', muted: 'Texto suave', background: 'Fondo', surface: 'Superficie' };
  return [
    { type: 'group', name: 'colors', label: 'Colores', children: Object.entries(c).map(([k, v]) => ({ type: 'color', name: k, label: COLOR_LABELS[k] || k, default: { color: v, opacity: 100 } })) },
    { type: 'group', name: 'fonts', label: 'Fuentes', children: [{ type: 'font', name: 'heading', label: 'Títulos', load_external_fonts: true, default: font(theme.fonts?.heading) }, { type: 'font', name: 'text', label: 'Texto', load_external_fonts: true, default: font(theme.fonts?.body) }] },
    { type: 'group', name: 'layout', label: 'Diseño', children: [
      { type: 'number', name: 'radius', label: 'Redondeo de esquinas', suffix: 'px', min: 0, max: 48, default: px(theme.radius, 10) },
      { type: 'number', name: 'max_width', label: 'Ancho máximo del contenido', suffix: 'px', min: 600, max: 2000, default: px(theme.maxWidth, 1140) },
    ] },
  ];
}

// CSS base: el del lienzo, con los valores leídos de los campos del tema (editables en HubSpot).
function mainCss(site) {
  const c = Object.keys({ ...DEFAULT_THEME.colors, ...(site.theme?.colors || {}) });
  const vars = c.map((k) => `--c-${k}:{{ theme.colors.${k}.color }}`).join(';');
  return `/* ${MARK} */
:root{${vars};--font-heading:"{{ theme.fonts.heading.font }}", system-ui, sans-serif;--font-body:"{{ theme.fonts.text.font }}", system-ui, sans-serif;--radius:{{ theme.layout.radius }}px;--max-width:{{ theme.layout.max_width }}px}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;font-family:var(--font-body);color:var(--c-text);background:var(--c-background);line-height:1.6}
h1,h2,h3,h4,h5,h6{font-family:var(--font-heading);line-height:1.2;margin:0}
p{margin:0}
img{max-width:100%;height:auto;display:block}
a{color:var(--c-primary)}
nav a{text-decoration:none}
details{border-bottom:1px solid #e5e7eb;padding:14px 0}
summary{cursor:pointer;font-weight:600}
details p{margin-top:8px;color:var(--c-muted)}
/* Rejilla de HubSpot: cada sección ocupa todo el ancho y pone su propio espacio. */
.row-fluid{width:100%}
.row-fluid [class*="span"]{width:100%;min-height:1px}
.dnd-section{padding:0}
.dnd-section > .row-fluid{max-width:none;margin:0}
/* Formularios de HubSpot con el aspecto del tema. */
.hs-form{display:grid;gap:10px}
.hs-form fieldset{max-width:none!important}
.hs-form label{font-weight:600;font-size:.9em}
.hs-form input:not([type=submit]):not([type=checkbox]):not([type=radio]),.hs-form textarea,.hs-form select{font:inherit;padding:10px 12px;border:1px solid #d1d5db;border-radius:calc(var(--radius) / 2);width:100%!important}
.hs-form .hs-button,.hs-form input[type=submit]{font:inherit;cursor:pointer;padding:12px 22px;border:0;border-radius:var(--radius);background:var(--c-primary);color:#fff;font-weight:600}
.hs-error-msgs{list-style:none;padding:0;margin:4px 0 0;color:#dc2626;font-size:.85em}
.ab-search input{font:inherit;padding:10px 14px;border:1px solid #d1d5db;border-radius:var(--radius);width:100%}
.ab-wrap{max-width:var(--max-width);margin:0 auto;padding:64px 24px;display:flex;flex-direction:column;gap:32px}
${POSTS_CSS}
${PROSE_CSS}
.ab-pager{display:flex;justify-content:space-between;gap:16px}
.ab-pager a{color:var(--c-primary);font-weight:600;text-decoration:none}
`;
}

function baseLayout(site) {
  return `${annot({ templateType: 'none' })}{# ${MARK} #}
<!doctype html>
<html lang="{{ html_lang }}" {{ html_lang_dir }}>
<head>
  <meta charset="utf-8">
  <title>{{ page_meta.html_title }}</title>
  {% if page_meta.meta_description %}<meta name="description" content="{{ page_meta.meta_description }}">{% endif %}
  {% if site_settings.favicon_src %}<link rel="shortcut icon" href="{{ site_settings.favicon_src }}">{% endif %}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {% set ab_fonts = [theme.fonts.heading, theme.fonts.text]|selectattr("font_set", "equalto", "GOOGLE")|map(attribute="font")|unique %}
  {% if ab_fonts %}<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?{% for f in ab_fonts %}family={{ f|replace(" ", "+") }}:wght@400;500;600;700&{% endfor %}display=swap">{% endif %}
  {{ require_css(get_asset_url("../../css/main.css")) }}
  {% raw %}<script>${ANIM_SCRIPT}</script>{% endraw %}
  {% block head %}{% endblock %}
  {{ standard_header_includes }}
</head>
<body>
  <div class="body-wrapper {{ builtin_body_classes }}">
    {% if not ab_hide_header %}{% global_partial path="../partials/header.html" %}{% endif %}
    <main id="main-content">{% block body %}{% endblock %}</main>
    {% if not ab_hide_footer %}{% global_partial path="../partials/footer.html" %}{% endif %}
  </div>
  {{ standard_footer_includes }}
</body>
</html>
`;
}

const partial = (label, mod) => `${annot({ templateType: 'global_partial', label })}{# ${MARK} #}\n{% module "${mod.replace(/-/g, '_')}" path="../../modules/${mod}" label=${hubl(label)} %}\n`;

function pageTemplate(page, mods) {
  const sets = [page.header === false && '{% set ab_hide_header = true %}', page.footer === false && '{% set ab_hide_footer = true %}'].filter(Boolean).join('\n');
  const sections = mods.map((m) => {
    const params = Object.entries(m.values).map(([k, v]) => ` ${k}=${hubl(v)}`).join('');
    return `  {% dnd_section %}\n    {% dnd_module path="../modules/${m.name}"${params} %}\n    {% end_dnd_module %}\n  {% end_dnd_section %}`;
  }).join('\n');
  return `${annot({ templateType: 'page', isAvailableForNewContent: true, label: page.title.replace(/\n/g, ' ') })}{# ${MARK} #}
{% extends "./layouts/base.html" %}
${sets ? sets + '\n' : ''}{% block body %}
{% dnd_area "main" label="Contenido" %}
${sections}
{% end_dnd_area %}
{% endblock body %}
`;
}

const BLOG_LISTING = `${annot({ templateType: 'blog_listing', isAvailableForNewContent: true, label: 'Blog: lista' })}{# ${MARK} #}
{% extends "./layouts/base.html" %}
{% block body %}
<div class="ab-wrap">
  <h1>{% if tag %}{{ page_meta.html_title }}{% else %}{{ group.public_title or "Blog" }}{% endif %}</h1>
  <div class="ab-posts">
  {% for content in contents %}
    <article class="ab-post">
      {% if content.featured_image %}<img src="{{ content.featured_image }}" alt="{{ content.featured_image_alt_text }}" loading="lazy">{% endif %}
      <div class="ab-post-body">
        <time datetime="{{ content.publish_date|format_datetime("yyyy-MM-dd") }}">{{ content.publish_date|format_date("long") }}</time>
        <h3><a href="{{ content.absolute_url }}">{{ content.name }}</a></h3>
        <p>{{ content.post_summary|striptags|truncate(180) }}</p>
        {% if content.tag_list %}<ul class="ab-post-tags">{% for t in content.tag_list %}<li><a href="{{ blog_tag_url(group.id, t.slug) }}">{{ t.name }}</a></li>{% endfor %}</ul>{% endif %}
      </div>
    </article>
  {% endfor %}
  </div>
  {% if last_page_num or next_page_num %}<nav class="ab-pager" aria-label="Más entradas">{% if last_page_num %}<a href="{{ blog_page_link(last_page_num) }}">← Más recientes</a>{% else %}<span></span>{% endif %}{% if next_page_num %}<a href="{{ blog_page_link(next_page_num) }}">Más antiguas →</a>{% endif %}</nav>{% endif %}
</div>
{% endblock body %}
`;

const BLOG_POST = `${annot({ templateType: 'blog_post', isAvailableForNewContent: true, label: 'Blog: artículo' })}{# ${MARK} #}
{% extends "./layouts/base.html" %}
{% block body %}
<article class="ab-wrap" style="max-width:760px">
  <time datetime="{{ content.publish_date|format_datetime("yyyy-MM-dd") }}" style="color:var(--c-muted)">{{ content.publish_date|format_date("long") }}</time>
  <h1>{{ content.name }}</h1>
  {% if content.featured_image %}<img src="{{ content.featured_image }}" alt="{{ content.featured_image_alt_text }}" style="border-radius:var(--radius)">{% endif %}
  <div class="ab-prose">{{ content.post_body }}</div>
  {% if content.tag_list %}<ul class="ab-post-tags">{% for t in content.tag_list %}<li><a href="{{ blog_tag_url(group.id, t.slug) }}">{{ t.name }}</a></li>{% endfor %}</ul>{% endif %}
</article>
{% endblock body %}
`;

const ERROR_404 = `${annot({ templateType: 'error_page', isAvailableForNewContent: true, label: 'Página no encontrada (404)' })}{# ${MARK} #}
{% extends "../layouts/base.html" %}
{% block body %}
<div class="ab-wrap" style="text-align:center;align-items:center">
  <h1>Página no encontrada</h1>
  <p style="color:var(--c-muted)">La página que buscas no existe o ha cambiado de dirección.</p>
  <p><a href="/">Volver al inicio</a></p>
</div>
{% endblock body %}
`;

const SEARCH_RESULTS = `${annot({ templateType: 'search_results_page', isAvailableForNewContent: true, label: 'Resultados de búsqueda' })}{# ${MARK} #}
{% extends "../layouts/base.html" %}
{% block body %}
<div class="ab-wrap">
  <h1>Resultados de búsqueda</h1>
  {% module "search_results" path="@hubspot/search_results" %}
</div>
{% endblock body %}
`;

// Todos los archivos del tema: { ruta relativa a theme/: contenido }.
export function themeFiles(site, pages) {
  const dir = themeName(site);
  const files = {};
  const modules = new Map();
  const add = (mod, opts) => { if (!modules.has(mod.name)) { modules.set(mod.name, mod); Object.assign(files, moduleFiles(mod, site, dir, opts)); } };
  const live = pages.filter((p) => !p.draft && !p.entry && p.layout !== false);
  files['theme.json'] = json({ label: site.name || dir, preview_path: `./templates/${live.some((p) => p.route === '/') ? 'home' : live[0] ? templateName(live[0]) : 'blog-listing'}.html`, enable_domain_stylesheets: false, version: '1.0' });
  files['fields.json'] = json(themeFields(site.theme || DEFAULT_THEME));
  files['css/main.css'] = mainCss(site);
  files['templates/layouts/base.html'] = baseLayout(site);
  const hdr = moduleOf({ id: 'h', type: 'container', props: {}, styles: {}, children: site.header || [] }, 'site-header');
  const ftr = moduleOf({ id: 'f', type: 'container', props: {}, styles: {}, children: site.footer || [] }, 'site-footer');
  add(hdr, { label: 'Cabecera' });
  add(ftr, { label: 'Pie' });
  files['templates/partials/header.html'] = partial('Cabecera', 'site-header');
  files['templates/partials/footer.html'] = partial('Pie', 'site-footer');
  let search = false;
  const walkAll = (l) => l.forEach((n) => { if (n.type === 'search') search = true; walkAll(n.children || []); });
  for (const page of live) {
    walkAll(page.tree || []);
    const mods = (page.tree || []).filter((n) => !DROPPED.has(n.type)).map((n) => moduleOf(n));
    for (const m of mods) add(m);
    files[`templates/${templateName(page)}.html`] = pageTemplate(page, mods);
  }
  walkAll([...(site.header || []), ...(site.footer || [])]);
  files['templates/blog-listing.html'] = BLOG_LISTING;
  files['templates/blog-post.html'] = BLOG_POST;
  files['templates/system/404.html'] = ERROR_404;
  if (search) files['templates/system/search-results.html'] = SEARCH_RESULTS;
  return files;
}

// Imágenes de public/uploads que el tema usa (theme:<archivo>).
export function themeImages(files) {
  const used = new Set();
  for (const c of Object.values(files)) for (const m of String(c).matchAll(/theme:([\w.-]+)/g)) used.add(m[1]);
  return [...used];
}
