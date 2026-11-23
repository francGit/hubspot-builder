// Modelo → HTML y CSS. Lo usan el generador de .astro (mode 'astro') y el lienzo (mode 'canvas').
// En modo lienzo cada nodo lleva data-id y los bloques que no se pueden pintar muestran un aviso.
import { BREAKPOINTS, walk } from './model.mjs';

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
export const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
export const safeUrl = (u) => (/^\s*(javascript|data|vbscript):/i.test(String(u ?? '')) && !/^\s*data:image\//i.test(String(u)) ? '#' : String(u ?? ''));
const lines = (s) => esc(s).replace(/\n/g, '<br />');

// Texto con formato: sólo negrita, cursiva, subrayado, enlaces y saltos de línea. Sirve igual en Node y en el navegador.
const RICH = new Set(['strong', 'b', 'em', 'i', 'u', 'a', 'br']);
export function richHtml(src) {
  let out = '';
  const stack = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(String(src ?? '')))) {
    if (m[4] !== undefined) { out += m[4].replace(/>/g, '&gt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;').replace(/&(?![#a-zA-Z0-9]+;)/g, '&amp;'); continue; }
    if (m[0] === '<') { out += '&lt;'; continue; }
    const close = !!m[1];
    let tag = m[2].toLowerCase();
    if (tag === 'div' || tag === 'p') { if (!close && out) out += '<br />'; continue; }
    if (!RICH.has(tag)) continue;
    if (tag === 'br') { out += '<br />'; continue; }
    if (close) {
      const i = stack.lastIndexOf(tag);
      if (i < 0) continue;
      while (stack.length > i) out += `</${stack.pop()}>`;
      continue;
    }
    if (tag === 'a') {
      const href = /href\s*=\s*("([^"]*)"|'([^']*)')/i.exec(m[3]);
      const url = href ? (href[2] ?? href[3]).replace(/&amp;/g, '&') : '#';
      const blank = /target\s*=\s*["']?_blank/i.test(m[3]);
      out += `<a href="${escAttr(safeUrl(url))}"${blank ? ' target="_blank" rel="noopener"' : ''}>`;
    } else out += `<${tag}>`;
    stack.push(tag);
  }
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}
const textOf = (p) => (p.html ? richHtml(p.html) : lines(p.text));

// ---------- contenido dinámico (colecciones de Astro) ----------
// En el .astro la entrada es una variable (entry); en el lienzo se pinta con una entrada de ejemplo.
const field = (f) => `entry.data[${JSON.stringify(String(f))}]`;
const bound = (n, ctx) => n.props?.bind && ctx.entry !== undefined;
function boundValue(n, ctx) {
  const v = ctx.entry?.data?.[n.props.bind];
  if (v == null) return '';
  if (typeof v === 'object' && v.src) return v.src;
  if (/^\d{4}-\d{2}-\d{2}/.test(String(v)) && n.props.bind !== 'title') return new Date(v).toLocaleDateString(ctx.lang || 'es', { dateStyle: 'long', timeZone: 'UTC' });
  return String(v);
}

export const ICONS = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  heart: '<path d="M12 21s-7-4.4-9.3-9A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 9.3 6c-2.3 4.6-9.3 9-9.3 9z"/>',
  'arrow-right': '<path d="M5 12h14M13 5l7 7-7 7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  phone: '<path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  'map-pin': '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a5 5 0 0 0 8 0M9 9h.01M15 9h.01"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
  whatsapp: '<path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 1c-1-.5-2.5-2-3-3l1-1-1-2z"/>',
};

// Imagen o icono con enlace (p. ej. el logo que lleva al inicio).
export const linked = (p, inner) => (p.href ? `<a href="${escAttr(safeUrl(p.href))}"${p.label || p.alt ? ` aria-label="${escAttr(p.label || p.alt)}"` : ''}${/^https?:/i.test(p.href) ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>` : inner);

const VOID = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'area', 'col', 'embed', 'track', 'wbr']);

export function attrString(n, ctx, extraClass) {
  const out = [];
  const cls = [`b-${n.id}`, extraClass, typeof n.attrs?.class === 'string' ? n.attrs.class : null].filter(Boolean).join(' ');
  out.push(`class="${escAttr(cls)}"`);
  for (const [k, v] of Object.entries(n.attrs || {})) {
    if (k === 'class' || !/^[A-Za-z_:@][\w:.@-]*$/.test(k)) continue;
    if (v && typeof v === 'object' && 'expr' in v) {
      if (ctx.mode === 'astro') out.push(`${k}={${v.expr}}`);
    } else if (v === true) out.push(k);
    else out.push(`${k}="${escAttr(v)}"`);
  }
  const anim = n.anim?.type;
  if (anim && CSS_ANIMS.has(anim)) out.push(`data-anim="${anim}"`);
  if (anim && anim.startsWith('g-')) {
    const { type, code, ...opts } = n.anim;
    out.push(`data-gsap="${escAttr(anim)}"`, `data-gsap-opts="${escAttr(JSON.stringify(opts))}"`);
  }
  if (ctx.mode === 'canvas') out.push(`data-id="${n.id}"`);
  return ' ' + out.join(' ');
}

function videoEmbed(url) {
  const yt = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(url || '');
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vi = /vimeo\.com\/(?:video\/)?(\d+)/.exec(url || '');
  if (vi) return `https://player.vimeo.com/video/${vi[1]}`;
  return null;
}

export function renderNode(n, ctx) {
  // Otro generador (el tema de HubSpot) puede pintar a su manera los bloques que quiera.
  if (ctx.hook) { const h = ctx.hook(n, ctx); if (h != null) return h; }
  const p = n.props || {};
  const a = (extra) => attrString(n, ctx, extra);
  const kids = () => renderList(n.children || [], ctx);
  switch (n.type) {
    case 'section': return `<section${a()}>${kids()}</section>`;
    case 'popup': {
      // En el lienzo se ve en su sitio para editarlo; en la web es un <dialog> que se abre según su disparador.
      if (ctx.mode === 'canvas') return `<div${a('ab-popup-edit')} data-label="${escAttr('Ventana emergente · ' + (POPUP_TRIGGERS[p.trigger] || ''))}">${kids()}</div>`;
      const data = ` id="popup-${n.id}" data-trigger="${escAttr(p.trigger || 'load')}" data-delay="${Number(p.delay) || 0}"${p.once !== false ? ' data-once="1"' : ''}`;
      return `<dialog${a('ab-popup')}${data} aria-label="${escAttr(p.label || 'Aviso')}"><button type="button" class="ab-popup-close" aria-label="Cerrar" onclick="this.closest('dialog').close()">×</button>${kids()}</dialog>`;
    }
    case 'container': {
      const tag = ['div', 'header', 'footer', 'nav', 'main', 'article', 'aside'].includes(p.tag) ? p.tag : 'div';
      return `<${tag}${a()}>${kids()}</${tag}>`;
    }
    case 'columns': return `<div${a()}>${kids()}</div>`;
    case 'heading': {
      const l = Math.min(6, Math.max(1, Number(p.level) || 2));
      if (bound(n, ctx)) return ctx.mode === 'astro' ? `{${field(p.bind)} != null && <h${l}${a()}>{ab_fmt(${field(p.bind)})}</h${l}>}` : `<h${l}${a()}>${esc(boundValue(n, ctx))}</h${l}>`;
      return `<h${l}${a()}>${textOf(p)}</h${l}>`;
    }
    case 'text':
      if (bound(n, ctx)) return ctx.mode === 'astro' ? `{${field(p.bind)} != null && <p${a()}>{ab_fmt(${field(p.bind)})}</p>}` : `<p${a()}>${esc(boundValue(n, ctx)) || `<span class="ab-note">(campo «${esc(p.bind)}» vacío)</span>`}</p>`;
      return `<p${a()}>${textOf(p)}</p>`;
    case 'image':
      if (bound(n, ctx)) {
        if (ctx.mode === 'astro') return `{${field(p.bind)} && <img${a()} src={ab_src(${field(p.bind)})} alt={${JSON.stringify(String(p.alt || ''))} || entry.data.title || ''} loading="lazy" />}`;
        return `<img${a()} src="${escAttr(safeUrl(boundValue(n, ctx)))}" alt="${escAttr(p.alt)}" loading="lazy" />`;
      }
      // Con versiones de varios tamaños (subidas optimizadas), el navegador elige la más ligera que le basta.
      return linked(p, `<img${a()} src="${escAttr(safeUrl(p.src))}"${p.srcset ? ` srcset="${escAttr(p.srcset)}" sizes="${escAttr(p.sizes || '(max-width: 1200px) 100vw, 1200px')}"` : ''} alt="${escAttr(p.alt)}" loading="lazy" decoding="async" />`);
    case 'entrycontent':
      if (ctx.mode === 'astro') return ctx.entry !== undefined ? `<div${a('ab-prose')}><Content /></div>` : '';
      return `<div${a('ab-prose')}>${ctx.entry ? (ctx.entry.html || `<p>${esc((ctx.entry.body || '').slice(0, 600))}…</p>`) : '<p><em>Aquí va el contenido de cada entrada. Sólo funciona en una plantilla de entradas.</em></p>'}</div>`;
    case 'posts': {
      const v = `ab_posts_${n.id}`;
      const base = (p.base || '/' + (p.collection || 'blog')).replace(/\/+$/, '');
      const f = p.fields || {};
      if (!p.collection) return ctx.mode === 'canvas' ? `<div${a('ab-locked')} data-label="Lista de entradas: elige una colección en Contenido"></div>` : '';
      // Etiquetas de cada tarjeta: enlazan a su página si la lista principal las crea.
      const tagBase = p.tagPages && ctx.page ? `${(ctx.page.route || '/').replace(/\/+$/, '')}/etiqueta` : '';
      const isMain = ctx.main === n || (ctx.mode === 'canvas' && (p.paginate || p.tagPages));
      if (ctx.mode === 'astro') {
        const d = (k) => `e.data[${JSON.stringify(String(f[k]))}]`;
        const tags = f.tags ? `{(${d('tags')} || []).length > 0 && <ul class="ab-post-tags">{${d('tags')}.map((t) => <li>${tagBase ? `<a href={\`${tagBase}/\${ab_tag(t)}/\`}>{t}</a>` : '{t}'}</li>)}</ul>}\n` : '';
        const heading = isMain && ctx.variant === 'tag' ? `<p class="ab-posts-tag">Etiqueta: <strong>{ab_tagName}</strong> · <a href=${JSON.stringify((ctx.page.route || '/').replace(/\/+$/, '') + '/')}>ver todas</a></p>\n` : '';
        const pager = isMain ? `\n{(ab_prev || ab_next) && <nav class="ab-pager" aria-label="Más entradas">{ab_prev ? <a href={ab_prev}>← Más recientes</a> : <span></span>}{ab_next && <a href={ab_next}>Más antiguas →</a>}</nav>}` : '';
        return `${heading}<div${a('ab-posts')}>{${v}.map((e) => (
<article class="ab-post">
${f.image ? `{${d('image')} && <img src={ab_src(${d('image')})} alt="" loading="lazy" />}\n` : ''}<div class="ab-post-body">
${f.date ? `{${d('date')} && <time datetime={new Date(${d('date')}).toISOString()}>{ab_fmt(new Date(${d('date')}))}</time>}\n` : ''}<h3><a href={\`${base}/\${e.id}/\`}>{${d('title')}}</a></h3>
${f.excerpt ? `{${d('excerpt')} && <p>{${d('excerpt')}}</p>}\n` : ''}${tags}</div>
</article>))}</div>${pager}`;
      }
      const items = (ctx.collections?.[p.collection] || []).slice(0, Number(p.limit) || 6);
      if (!items.length) return `<div${a('ab-posts')}><p class="ab-note">${ctx.collections?.[p.collection] ? 'La colección no tiene entradas.' : 'Cargando entradas…'}</p></div>`;
      const val = (e, k) => { const x = f[k] && e.data?.[f[k]]; return x && typeof x === 'object' && x.src ? x.src : x; };
      const chips = (e) => { const t = f.tags && e.data?.[f.tags]; return Array.isArray(t) && t.length ? `<ul class="ab-post-tags">${t.map((x) => `<li>${tagBase ? `<a href="#">${esc(x)}</a>` : esc(x)}</li>`).join('')}</ul>` : ''; };
      const more = isMain && p.paginate && (ctx.collections?.[p.collection] || []).length > (Number(p.limit) || 6) ? '<nav class="ab-pager"><span></span><a href="#">Más antiguas →</a></nav>' : '';
      return `<div${a('ab-posts')}>${items.map((e) => `<article class="ab-post">${val(e, 'image') ? `<img src="${escAttr(safeUrl(val(e, 'image')))}" alt="" />` : ''}<div class="ab-post-body">${val(e, 'date') ? `<time>${esc(new Date(val(e, 'date')).toLocaleDateString(ctx.lang || 'es', { dateStyle: 'long', timeZone: 'UTC' }))}</time>` : ''}<h3><a href="${escAttr(base + '/' + e.id + '/')}">${esc(val(e, 'title') || e.id)}</a></h3>${val(e, 'excerpt') ? `<p>${esc(val(e, 'excerpt'))}</p>` : ''}${chips(e)}</div></article>`).join('')}</div>${more}`;
    }
    case 'button':
    case 'link': {
      const target = p.newTab ? ' target="_blank" rel="noopener"' : '';
      return `<a${a()} href="${escAttr(safeUrl(p.href || '#'))}"${target}>${esc(p.text)}</a>`;
    }
    case 'list': {
      const tag = p.ordered ? 'ol' : 'ul';
      return `<${tag}${a()}>${(p.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</${tag}>`;
    }
    case 'divider': return `<hr${a()} />`;
    case 'spacer': return `<div${a()} aria-hidden="true"></div>`;
    case 'icon': {
      const path = ICONS[p.icon] || ICONS.star;
      return linked(p, `<svg${a()} viewBox="0 0 24 24" width="${Number(p.size) || 32}" height="${Number(p.size) || 32}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`);
    }
    case 'video': {
      const embed = videoEmbed(p.url);
      if (embed) return `<div${a()}><iframe src="${escAttr(embed)}" title="${escAttr(p.title || 'Vídeo')}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen style="width:100%;aspect-ratio:16/9;border:0"></iframe></div>`;
      return `<div${a()}><video src="${escAttr(safeUrl(p.url))}" controls style="width:100%"></video></div>`;
    }
    case 'map': {
      const src = `https://www.google.com/maps?q=${encodeURIComponent(p.query || 'Madrid')}&output=embed`;
      return `<div${a()}><iframe src="${escAttr(src)}" title="Mapa" loading="lazy" style="width:100%;height:100%;min-height:inherit;border:0"></iframe></div>`;
    }
    case 'gallery':
      return `<div${a()}>${(p.images || []).map((i) => `<img src="${escAttr(safeUrl(i.src))}" alt="${escAttr(i.alt)}" loading="lazy" />`).join('')}</div>`;
    case 'faq':
      return `<div${a()}>${(p.items || []).map((i) => `<details><summary>${esc(i.q)}</summary><p>${lines(i.a)}</p></details>`).join('')}</div>`;
    case 'search': {
      // Buscador con Pagefind: el índice se crea al compilar (npm run build). En astro dev aún no existe.
      const ph = escAttr(p.placeholder || 'Buscar en el sitio…');
      if (ctx.mode === 'canvas') return `<div${a('ab-search')}><input type="search" placeholder="${ph}" disabled /></div>`;
      return `<div${a('ab-search')} data-ab-search data-placeholder="${ph}"></div>`;
    }
    case 'langswitch': {
      if (ctx.mode === 'astro' && ctx.global) return `<nav${a('ab-langs')} aria-label="Idioma">{(Astro.props.alternates || []).map((x) => <a href={x.href} hreflang={x.lang} lang={x.lang} aria-current={x.current ? 'page' : undefined}>{x.label}</a>)}</nav>`;
      const alts = ctx.alternates || [];
      return `<nav${a('ab-langs')} aria-label="Idioma">${alts.map((x) => `<a href="${escAttr(x.href)}" hreflang="${escAttr(x.lang)}" lang="${escAttr(x.lang)}"${x.current ? ' aria-current="page"' : ''}>${esc(x.label)}</a>`).join('') || (ctx.mode === 'canvas' ? '<span class="ab-note">Sin traducciones de esta página</span>' : '')}</nav>`;
    }
    case 'menu': {
      // En la cabecera y el pie (un solo archivo para todos los idiomas) se genera un menú por idioma.
      const langs = siteLangs(ctx.site);
      if (p.auto && ctx.mode === 'astro' && ctx.global && langs.length > 1) {
        return langs.map((l) => `{Astro.props.lang === ${JSON.stringify(l)} && <Fragment>${renderNode(n, { ...ctx, global: false, lang: l })}</Fragment>}`).join('');
      }
      let items = p.auto ? menuItems(ctx.pages, ctx.lang, ctx.site?.lang) : p.items || [];
      if (p.flat) items = items.flatMap((i) => [i, ...(i.children || [])].map(({ children, ...x }) => x));
      const link = (i) => `<a href="${escAttr(safeUrl(i.href))}"${/^https?:/i.test(i.href || '') ? ' target="_blank" rel="noopener"' : ''}>${esc(i.label)}</a>`;
      const links = items.map((i) => (i.children?.length ? `<div class="ab-sub">${link(i)}<div class="ab-sub-menu">${i.children.map(link).join('')}</div></div>` : link(i))).join('');
      const collapse = ['phone', 'tablet'].includes(p.collapse ?? 'phone') ? (p.collapse ?? 'phone') : null;
      if (!collapse) return `<nav${a('ab-menu')}>${links}</nav>`;
      const toggle = "var n=this.parentElement;n.classList.toggle('ab-open');this.setAttribute('aria-expanded',n.classList.contains('ab-open'))";
      return `<nav${a(`ab-menu ab-collapse-${collapse}`)}><button type="button" class="ab-burger" aria-label="Abrir menú" aria-expanded="false" onclick="${escAttr(toggle)}"><span></span><span></span><span></span></button><div class="ab-menu-links">${links}</div></nav>`;
    }
    case 'form': {
      const netlify = p.provider === 'netlify' ? ` data-netlify="true" name="${escAttr(p.formName || 'contacto')}"` : '';
      const action = p.provider === 'netlify' ? '' : ` action="${escAttr(safeUrl(p.action || ''))}"`;
      const fields = (p.fields || []).map((f) => {
        const id = `${n.id}-${f.name}`;
        const req = f.required ? ' required' : '';
        const control = f.type === 'textarea'
          ? `<textarea id="${id}" name="${escAttr(f.name)}" rows="5"${req}></textarea>`
          : `<input id="${id}" name="${escAttr(f.name)}" type="${escAttr(f.type || 'text')}"${req} />`;
        return `<label for="${id}">${esc(f.label)}</label>${control}`;
      }).join('');
      const hidden = p.provider === 'netlify' ? `<input type="hidden" name="form-name" value="${escAttr(p.formName || 'contacto')}" />` : '';
      return `<form${a()} method="post"${action}${netlify}>${hidden}${fields}<button type="submit">${esc(p.submit || 'Enviar')}</button></form>`;
    }
    case 'element': {
      const tag = /^[a-z][a-z0-9-]*$/i.test(p.tag || '') ? p.tag : 'div';
      if (VOID.has(tag.toLowerCase())) return `<${tag}${a()} />`;
      return `<${tag}${a()}>${kids()}</${tag}>`;
    }
    case 'global': {
      const g = ctx.site?.globals?.[p.ref];
      const seen = ctx.seen || [];
      if (!g || seen.includes(p.ref)) return ctx.mode === 'canvas' ? `<div${a('ab-locked')} data-label="Bloque global no encontrado"></div>` : '';
      return `<div${a()}>${renderList(g.tree || [], { ...ctx, seen: [...seen, p.ref] })}</div>`;
    }
    case 'scene3d': {
      const { code, ...opts } = p;
      return `<div${a()} data-three="${escAttr(JSON.stringify(opts))}"></div>`;
    }
    case 'rawtext': return ctx.mode === 'canvas' ? `<span data-id="${n.id}" class="b-${n.id}">${lines(p.text)}</span>` : esc(p.text);
    case 'component': {
      const name = /^[A-Z][\w.]*$/.test(p.name || '') ? p.name : 'Component';
      if (ctx.mode === 'canvas') {
        const inner = n.children?.length ? kids() : '';
        return `<div data-id="${n.id}" class="b-${n.id} ab-locked" data-label="Componente ${escAttr(name)}">${inner}</div>`;
      }
      const attrs = p.attrs ? ' ' + p.attrs : '';
      return n.children?.length ? `<${name}${attrs}>${kids()}</${name}>` : `<${name}${attrs} />`;
    }
    case 'code': {
      if (ctx.mode === 'astro') return p.code || '';
      const plain = p.code && !/[{}]|<[A-Z]|<script|<style/.test(p.code);
      return plain
        ? `<div data-id="${n.id}" class="b-${n.id} ab-code">${p.code}</div>`
        : `<div data-id="${n.id}" class="b-${n.id} ab-locked" data-label="Código">${esc((p.code || '').slice(0, 160))}</div>`;
    }
    default: return `<!-- bloque desconocido: ${esc(n.type)} -->`;
  }
}

// Con texto en línea entre hermanos no se insertan saltos: Astro descarta el espacio final de cada línea.
export const renderList = (list, ctx) => list.map((n) => renderNode(n, ctx)).join(list.some((n) => n.type === 'rawtext') ? '' : '\n');

// ---------- CSS ----------

const cleanValue = (v) => String(v).replace(/[;{}<>]/g, '').trim();
const PROP = /^-?[a-z][a-z-]*$/;

function block(selector, decls) {
  const body = Object.entries(decls || {}).filter(([k, v]) => PROP.test(k) && cleanValue(v) !== '').map(([k, v]) => `${k}:${cleanValue(v)}`).join(';');
  return body ? `${selector}{${body}}` : '';
}

// Recorre un árbol entrando también en los bloques globales que use (una vez cada uno).
export function walkDeep(list, site, fn, seen = new Set()) {
  walk(list, (n) => {
    fn(n);
    const g = n.type === 'global' && site?.globals?.[n.props?.ref];
    if (g && !seen.has(n.props.ref)) { seen.add(n.props.ref); walkDeep(g.tree || [], site, fn, seen); }
  });
}

const secs = (v, d) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? `${x}s` : d; };

export function cssFor(list, site) {
  const out = { desktop: [], tablet: [], phone: [] };
  const extra = [];
  let anim = false;
  const needs = {};
  walkDeep(list, site, (n) => {
    if (n.type === 'menu') needs.menu = true;
    if (n.type === 'posts') needs.posts = true;
    if (n.type === 'entrycontent') needs.prose = true;
    if (n.type === 'popup') needs.popup = true;
    if (n.type === 'langswitch') needs.langs = true;
    for (const bp of BREAKPOINTS) {
      const css = block(`.b-${n.id}`, n.styles?.[bp.id]);
      if (css) out[bp.id].push(css);
    }
    const hover = block(`.b-${n.id}:hover`, n.styles?.hover);
    if (hover) {
      if (!n.styles?.desktop?.transition) out.desktop.push(`.b-${n.id}{transition:all .3s ease}`);
      extra.push(hover);
    }
    if (n.anim?.type && CSS_ANIMS.has(n.anim.type)) {
      anim = true;
      out.desktop.push(`.b-${n.id}{--ab-dur:${secs(n.anim.duration, '.7s')};--ab-delay:${secs(n.anim.delay, '0s')}}`);
    }
  });
  return [anim ? ANIM_CSS : '', needs.menu ? MENU_CSS : '', needs.posts ? POSTS_CSS : '', needs.prose ? PROSE_CSS : '', needs.popup ? POPUP_CSS : '', needs.langs ? '.ab-langs a[aria-current]{font-weight:700;text-decoration:none}' : '', ...BREAKPOINTS.map((bp) => {
    const rules = out[bp.id].join('\n');
    if (!rules) return '';
    return bp.media ? `@media ${bp.media}{\n${rules}\n}` : rules;
  }), extra.join('\n')].filter(Boolean).join('\n');
}

// ---------- idiomas ----------

export const LANG_NAMES = { es: 'Español', en: 'English', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português', ca: 'Català', eu: 'Euskara', gl: 'Galego', nl: 'Nederlands' };
export const langName = (l) => LANG_NAMES[l] || String(l).toUpperCase();
// Idioma principal primero; [] si el sitio sólo tiene uno.
export const siteLangs = (site) => (site?.langs?.length ? [site.lang || 'es', ...site.langs.filter((l) => l !== (site.lang || 'es'))] : []);
// Versiones de una página en cada idioma (la original y sus traducciones publicadas).
export function alternatesOf(page, pages = [], site) {
  if (!siteLangs(site).length || !page || page.entry) return [];
  const group = page.translationOf || page.id;
  const primary = site.lang || 'es';
  return pages.filter((p) => (p.id === group || p.translationOf === group) && (!p.draft || p.id === page.id))
    .map((p) => ({ lang: p.lang || primary, href: p.route, label: langName(p.lang || primary), current: p.id === page.id }))
    .sort((a, b) => siteLangs(site).indexOf(a.lang) - siteLangs(site).indexOf(b.lang));
}

// ---------- menú plegable, lista de entradas y contenido de entrada ----------

// Menú automático: páginas visibles en su orden; una página bajo la ruta de otra (/servicios/web) va en su desplegable.
export function menuItems(pages = [], lang, primary) {
  const shown = pages.filter((x) => !x.draft && !x.entry && x.menu !== false && (!lang || (x.lang || primary || lang) === lang));
  const parentOf = (x) => shown.filter((o) => o !== x && o.route !== '/' && !(o.lang && o.route === '/' + o.lang) && x.route.startsWith(o.route.replace(/\/$/, '') + '/'))
    .sort((a, b) => b.route.length - a.route.length)[0];
  const top = [];
  const byId = new Map();
  for (const x of shown) byId.set(x, { label: x.title, href: x.route, children: [] });
  for (const x of shown) {
    let root = parentOf(x);
    while (root && parentOf(root)) root = parentOf(root); // un solo nivel de desplegable
    (root ? byId.get(root).children : top).push(byId.get(x));
  }
  return top;
}

const collapsed = (c) => `.ab-collapse-${c}{position:relative}
.ab-collapse-${c}>.ab-burger{display:inline-flex}
.ab-collapse-${c}>.ab-menu-links{display:none}
.ab-collapse-${c}.ab-open>.ab-menu-links{display:flex;flex-direction:column;align-items:stretch;gap:4px;position:absolute;top:calc(100% + 8px);right:0;z-index:50;min-width:220px;padding:10px;background:var(--c-background);color:var(--c-text);border-radius:var(--radius);box-shadow:0 12px 32px rgba(0,0,0,.18)}
.ab-collapse-${c}.ab-open>.ab-menu-links>a{padding:8px 10px}`;
export const MENU_CSS = `.ab-menu-links{display:contents}
.ab-burger{display:none;flex-direction:column;justify-content:center;gap:5px;width:40px;height:40px;padding:8px;border:0;background:none;color:inherit;cursor:pointer}
.ab-burger span{display:block;height:2px;background:currentColor;border-radius:2px;transition:transform .2s,opacity .2s}
.ab-open>.ab-burger span:nth-child(1){transform:translateY(7px) rotate(45deg)}
.ab-open>.ab-burger span:nth-child(2){opacity:0}
.ab-open>.ab-burger span:nth-child(3){transform:translateY(-7px) rotate(-45deg)}
.ab-sub{position:relative;display:flex;align-items:center}
.ab-sub>a::after{content:' ▾';font-size:.8em}
.ab-sub-menu{display:none;position:absolute;top:100%;left:-12px;z-index:60;flex-direction:column;gap:2px;min-width:200px;padding:8px;background:var(--c-background);border-radius:var(--radius);box-shadow:0 12px 32px rgba(0,0,0,.16)}
.ab-sub-menu>a{padding:6px 10px;white-space:nowrap}
.ab-sub:hover>.ab-sub-menu,.ab-sub:focus-within>.ab-sub-menu{display:flex}
.ab-open .ab-sub{flex-direction:column;align-items:stretch}
.ab-open .ab-sub>a{padding:8px 10px}
.ab-open .ab-sub-menu{display:flex;position:static;box-shadow:none;min-width:0;padding:0 0 0 14px}
@media (max-width: 1024px){\n${collapsed('tablet')}\n}
@media (max-width: 640px){\n${collapsed('phone')}\n}`;

export const POSTS_CSS = `.ab-posts{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:24px}
.ab-post{display:flex;flex-direction:column;background:var(--c-surface);border-radius:var(--radius);overflow:hidden}
.ab-post img{width:100%;aspect-ratio:16/9;object-fit:cover}
.ab-post-body{padding:18px;display:flex;flex-direction:column;gap:8px}
.ab-post time{font-size:14px;color:var(--c-muted)}
.ab-post h3{margin:0;font-size:20px}
.ab-post h3 a{color:inherit;text-decoration:none}
.ab-post h3 a:hover{color:var(--c-primary)}
.ab-post p{margin:0;color:var(--c-muted)}
.ab-post-tags{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.ab-post-tags li{font-size:13px;padding:2px 10px;border-radius:999px;background:var(--c-background);color:var(--c-muted)}
.ab-post-tags a{color:inherit;text-decoration:none}
.ab-post-tags a:hover{color:var(--c-primary)}
.ab-pager{display:flex;justify-content:space-between;gap:16px;margin-top:32px}
.ab-pager a{color:var(--c-primary);font-weight:600;text-decoration:none}
.ab-posts-tag{margin:0 0 16px;color:var(--c-muted)}`;

export const PROSE_CSS = `.ab-prose{line-height:1.75;font-size:18px}
.ab-prose :is(h2,h3,h4){line-height:1.3;margin:1.6em 0 .6em}
.ab-prose img{max-width:100%;height:auto;border-radius:var(--radius)}
.ab-prose a{color:var(--c-primary)}
.ab-prose pre{overflow:auto;padding:16px;border-radius:var(--radius);background:var(--c-surface)}
.ab-prose blockquote{margin:1.5em 0;padding-left:1em;border-left:3px solid var(--c-primary);color:var(--c-muted)}`;

// ---------- animaciones ----------

export const ANIMS = [['fade', 'Aparecer'], ['fade-up', 'Subir'], ['fade-down', 'Bajar'], ['fade-left', 'Desde la izquierda'], ['fade-right', 'Desde la derecha'], ['zoom', 'Zoom']];
const CSS_ANIMS = new Set(ANIMS.map(([k]) => k));

export const ANIM_CSS = `@media (prefers-reduced-motion:no-preference){
html.ab-anim [data-anim]{opacity:0;transition:opacity var(--ab-dur,.7s) ease var(--ab-delay,0s),transform var(--ab-dur,.7s) ease var(--ab-delay,0s)}
html.ab-anim [data-anim=fade-up]{transform:translateY(40px)}
html.ab-anim [data-anim=fade-down]{transform:translateY(-40px)}
html.ab-anim [data-anim=fade-left]{transform:translateX(-60px)}
html.ab-anim [data-anim=fade-right]{transform:translateX(60px)}
html.ab-anim [data-anim=zoom]{transform:scale(.85)}
html.ab-anim [data-anim].ab-in{opacity:1;transform:none}
}`;

// Script en línea: activa las animaciones de entrada al aparecer cada bloque en pantalla.
export const ANIM_SCRIPT = `(()=>{const d=document.documentElement;if(!('IntersectionObserver'in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('ab-anim');const io=new IntersectionObserver((es)=>{for(const e of es){if(!e.isIntersecting)continue;const el=e.target;io.unobserve(el);el.classList.add('ab-in');const end=(ev)=>{if(ev.target!==el)return;el.removeEventListener('transitionend',end);el.removeAttribute('data-anim');el.classList.remove('ab-in')};el.addEventListener('transitionend',end)}},{rootMargin:'0px 0px -10% 0px'});const run=()=>document.querySelectorAll('[data-anim]').forEach((el)=>io.observe(el));document.readyState==='loading'?document.addEventListener('DOMContentLoaded',run):run()})();`;

// Qué necesita un árbol en el navegador: animaciones CSS, GSAP, three.js y el código propio de cada bloque.
export const POPUP_TRIGGERS = { load: 'al cargar (tras unos segundos)', scroll: 'al bajar media página', exit: 'al ir a salir', click: 'sólo con un enlace' };
// Carga la interfaz de Pagefind en cada [data-ab-search].
export const SEARCH_SCRIPT = `document.addEventListener('DOMContentLoaded', () => {
  const boxes = document.querySelectorAll('[data-ab-search]');
  if (!boxes.length) return;
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/pagefind/pagefind-ui.css'; document.head.append(css);
  const s = document.createElement('script'); s.src = '/pagefind/pagefind-ui.js';
  s.onload = () => boxes.forEach((el, i) => { el.id ||= 'ab-search-' + i; new PagefindUI({ element: '#' + el.id, showImages: false, translations: { placeholder: el.dataset.placeholder, zero_results: 'Sin resultados para [SEARCH_TERM]' } }); });
  s.onerror = () => boxes.forEach((el) => { el.innerHTML = '<p style="opacity:.7">El buscador funciona en el sitio compilado (npm run build).</p>'; });
  document.head.append(s);
});`;

export const POPUP_CSS = `dialog.ab-popup:not([open]){display:none!important}
dialog.ab-popup{position:fixed;max-height:90vh;overflow:auto;box-shadow:0 24px 64px rgba(0,0,0,.3)}
dialog.ab-popup::backdrop{background:rgba(0,0,0,.5)}
.ab-popup-close{position:absolute;top:8px;right:10px;border:0;background:none;font-size:26px;line-height:1;cursor:pointer;color:inherit;opacity:.6}
.ab-popup-close:hover{opacity:1}
.ab-popup-edit{position:relative;outline:2px dashed #a78bfa;outline-offset:6px;margin:32px auto}`;
export const POPUP_SCRIPT = `(()=>{if(window.__abPopup)return;window.__abPopup=1;const seen=(k)=>{try{return localStorage.getItem(k)}catch{return 1}};const mark=(k)=>{try{localStorage.setItem(k,1)}catch{}};const go=()=>{document.querySelectorAll('dialog.ab-popup').forEach((d)=>{const k='ab-popup-'+d.id,t=d.dataset.trigger;const open=()=>{if(d.open||(d.dataset.once&&seen(k)))return;if(d.dataset.once)mark(k);d.showModal()};d.addEventListener('click',(e)=>{if(e.target===d)d.close()});if(t==='load')setTimeout(open,(+d.dataset.delay||0)*1000);if(t==='exit')document.addEventListener('mouseout',(e)=>{if(!e.relatedTarget&&e.clientY<=0)open()});if(t==='scroll')addEventListener('scroll',function f(){if(scrollY>(document.documentElement.scrollHeight-innerHeight)*.5){removeEventListener('scroll',f);open()}},{passive:true})});document.addEventListener('click',(e)=>{const a=e.target.closest&&e.target.closest('a[href^="#popup-"]');if(!a)return;const d=document.getElementById(a.getAttribute('href').slice(1));if(d&&d.showModal&&!d.open){e.preventDefault();d.showModal()}})};document.readyState==='loading'?document.addEventListener('DOMContentLoaded',go):go()})();`;

export function usage(list, site) {
  const u = { css: false, gsap: false, three: false, popup: false, search: false, fx: [], scenes: [] };
  walkDeep(list, site, (n) => {
    if (n.type === 'popup') u.popup = true;
    if (n.type === 'search') u.search = true;
    const t = n.anim?.type;
    if (t && CSS_ANIMS.has(t)) u.css = true;
    if (t && t.startsWith('g-')) { u.gsap = true; if (t === 'g-custom' && n.anim.code) u.fx.push([`b-${n.id}`, n.anim.code]); }
    if (n.type === 'scene3d') { u.three = true; if (n.props?.preset === 'custom' && n.props.code) u.scenes.push([`b-${n.id}`, n.props.code]); }
  });
  return u;
}

// ---------- tema ----------

export const DEFAULT_THEME = {
  colors: { primary: '#4f46e5', secondary: '#0ea5e9', text: '#1f2937', muted: '#6b7280', background: '#ffffff', surface: '#f3f4f6' },
  fonts: { heading: 'Inter', body: 'Inter' },
  radius: '10px',
  maxWidth: '1140px',
};

export const FONTS = ['Inter', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'Playfair Display', 'Merriweather', 'DM Sans', 'Space Grotesk', 'Sistema'];

const fontStack = (f) => (f === 'Sistema' || !f ? 'system-ui, -apple-system, sans-serif' : `"${f.replace(/"/g, '')}", system-ui, sans-serif`);

export function googleFontsHref(theme) {
  const fams = [...new Set([theme.fonts?.heading, theme.fonts?.body])].filter((f) => f && f !== 'Sistema' && FONTS.includes(f));
  if (!fams.length) return null;
  return 'https://fonts.googleapis.com/css2?' + fams.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, '+')}:wght@400;500;600;700`).join('&') + '&display=swap';
}

export function themeCss(theme = DEFAULT_THEME) {
  const c = { ...DEFAULT_THEME.colors, ...(theme.colors || {}) };
  const vars = Object.entries(c).map(([k, v]) => `--c-${k}:${cleanValue(v)}`).join(';');
  return `:root{${vars};--font-heading:${fontStack(theme.fonts?.heading)};--font-body:${fontStack(theme.fonts?.body)};--radius:${cleanValue(theme.radius || '10px')};--max-width:${cleanValue(theme.maxWidth || '1140px')}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;font-family:var(--font-body);color:var(--c-text);background:var(--c-background);line-height:1.6}
h1,h2,h3,h4,h5,h6{font-family:var(--font-heading);line-height:1.2;margin:0}
p{margin:0}
img{max-width:100%;height:auto;display:block}
a{color:var(--c-primary)}
form{display:grid;gap:10px}
form label{font-weight:600;font-size:.9em}
form input,form textarea{font:inherit;padding:10px 12px;border:1px solid #d1d5db;border-radius:calc(var(--radius) / 2);width:100%}
form button{font:inherit;cursor:pointer;justify-self:start;padding:12px 22px;border:0;border-radius:var(--radius);background:var(--c-primary);color:#fff;font-weight:600}
details{border-bottom:1px solid #e5e7eb;padding:14px 0}
summary{cursor:pointer;font-weight:600}
details p{margin-top:8px;color:var(--c-muted)}
nav a{text-decoration:none}`;
}
