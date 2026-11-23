// Panel derecho: Estilo (por tamaño de pantalla), Contenido del bloque y Página.
import { useState, useLayoutEffect } from 'preact/hooks';
import { setStyle, styleAt, BREAKPOINTS, node } from '/shared/model.mjs';
import { ICONS, ANIMS, menuItems, POPUP_TRIGGERS, langName } from '/shared/render.mjs';
import { S, useStore, set, edit, locate, save, refreshPages, openPage } from './state.js';
import { removeNode, target, detachGlobal, deleteGlobal } from './actions.js';
import { labelOf, previewAnim, fieldsOf, guessFields } from './canvas.js';
import { html, api, attempt, toast, fileToDataUrl } from './lib.js';

const bpLabel = () => BREAKPOINTS.find((b) => b.id === S.bp).label;

// ---------- controles de estilo ----------

// Dónde se escriben los estilos: el tamaño de pantalla activo, o el estado «al pasar el ratón».
const styleKey = () => (S.styleState === 'hover' ? 'hover' : S.bp);

function useStyle(hit) {
  const get = (prop) => {
    if (S.styleState !== 'hover') return styleAt(hit.node, S.bp, prop);
    const v = hit.node.styles?.hover?.[prop];
    return v != null ? { value: v, from: 'hover' } : { value: '', from: null };
  };
  const put = (prop, value) => edit(() => setStyle(hit.node, styleKey(), prop, value), { key: `${hit.node.id}:${prop}:${styleKey()}`, site: hit.where !== 'page' });
  return { get, put };
}

function bump(value, dir) {
  const m = /^(-?\d*\.?\d+)([a-z%]*)$/i.exec(String(value || '0').trim());
  if (!m) return value;
  return `${Math.round((parseFloat(m[1]) + dir) * 100) / 100}${m[2] || 'px'}`;
}

function Field({ st, prop, label, placeholder, wide }) {
  const { value, from } = st.get(prop);
  const own = from === styleKey();
  return html`
    <label class=${'field' + (wide ? ' wide' : '') + (own ? ' own' : '')} title=${from && !own ? `Heredado de ${BREAKPOINTS.find((b) => b.id === from).label}` : ''}>
      <span>${label}${own ? html`<button type="button" class="reset" title="Quitar en este tamaño" onClick=${() => st.put(prop, '')}>×</button>` : null}</span>
      <input value=${own ? value : ''} placeholder=${own ? '' : value || placeholder || ''}
        onChange=${(e) => st.put(prop, e.target.value.trim())}
        onKeyDown=${(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const v = bump(e.target.value || value, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
          e.target.value = v;
          st.put(prop, v);
        }} />
    </label>`;
}

function Select({ st, prop, label, options, wide }) {
  const { value, from } = st.get(prop);
  const own = from === styleKey();
  return html`
    <label class=${'field' + (wide ? ' wide' : '') + (own ? ' own' : '')}>
      <span>${label}</span>
      <select value=${own ? value : ''} onChange=${(e) => st.put(prop, e.target.value)}>
        <option value="">${value && !own ? `(${value})` : '—'}</option>
        ${options.map(([v, l]) => html`<option value=${v}>${l}</option>`)}
      </select>
    </label>`;
}

function Seg({ st, prop, label, options }) {
  const { value, from } = st.get(prop);
  const own = from === styleKey();
  return html`
    <div class=${'field wide' + (own ? ' own' : '')}>
      <span>${label}</span>
      <div class="seg" role="group" aria-label=${label}>
        ${options.map(([v, l, t]) => html`<button type="button" title=${t || l} aria-pressed=${value === v}
          class=${value === v ? 'on' : ''} onClick=${() => st.put(prop, own && value === v ? '' : v)}>${l}</button>`)}
      </div>
    </div>`;
}

const THEME_COLORS = ['primary', 'secondary', 'text', 'muted', 'background', 'surface'];

function Color({ st, prop, label }) {
  const { value, from } = st.get(prop);
  const own = from === styleKey();
  const theme = S.site.theme.colors;
  const resolved = (/^var\(--c-(\w+)\)$/.exec(value || '') || [])[1];
  const hex = resolved ? theme[resolved] : /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#000000';
  return html`
    <div class=${'field wide' + (own ? ' own' : '')}>
      <span>${label}${own ? html`<button type="button" class="reset" title="Quitar en este tamaño" onClick=${() => st.put(prop, '')}>×</button>` : null}</span>
      <div class="swatches">
        ${THEME_COLORS.map((c) => html`<button type="button" class=${'swatch' + (value === `var(--c-${c})` ? ' on' : '')} title=${'Tema: ' + c}
          style=${{ background: theme[c] }} onClick=${() => st.put(prop, `var(--c-${c})`)}></button>`)}
        <input type="color" value=${hex} onInput=${(e) => st.put(prop, e.target.value)} aria-label=${label} />
        <input class="grow" value=${own ? value : ''} placeholder=${own ? '' : value} onChange=${(e) => st.put(prop, e.target.value.trim())} aria-label=${label + ' (código)'} />
      </div>
    </div>`;
}

function Box({ st, kind }) {
  const sides = [['top', '↑'], ['right', '→'], ['bottom', '↓'], ['left', '←']];
  return html`<div class="box4">${sides.map(([s, l]) => html`<${Field} st=${st} prop=${`${kind}-${s}`} label=${l} placeholder="0" />`)}</div>`;
}

function Group({ title, children, open: initial = true }) {
  return html`<details class="group-box" open=${initial}><summary>${title}</summary><div class="grid2">${children}</div></details>`;
}

const SHADOWS = [
  ['none', 'Ninguna'],
  ['0 1px 3px rgba(0,0,0,.12)', 'Suave'],
  ['0 6px 20px rgba(0,0,0,.12)', 'Media'],
  ['0 20px 50px rgba(0,0,0,.18)', 'Fuerte'],
];

function StylePanel({ hit }) {
  const st = useStyle(hit);
  const display = st.get('display').value;
  return html`
    <div class="panel-body">
      <div class="seg full-seg" role="group" aria-label="Estado">
        <button type="button" class=${S.styleState !== 'hover' ? 'on' : ''} aria-pressed=${S.styleState !== 'hover'} onClick=${() => set({ styleState: 'normal' })}>Normal</button>
        <button type="button" class=${S.styleState === 'hover' ? 'on' : ''} aria-pressed=${S.styleState === 'hover'} onClick=${() => set({ styleState: 'hover' })}>Al pasar el ratón</button>
      </div>
      ${S.styleState === 'hover'
        ? html`<p class="hint">Estilos que se aplican <strong>al pasar el ratón</strong> (en todas las pantallas), con una transición suave. Prueba color, fondo, sombra u opacidad.</p>`
        : html`<p class="hint">Editando en <strong>${bpLabel()}</strong>. ${S.bp === 'desktop' ? 'Tablet y móvil heredan estos valores.' : 'Sólo afecta a este tamaño y a los menores.'}</p>`}
      ${S.styleState === 'hover' ? html`<${Group} title="Transformar al pasar el ratón">
        <${Select} st=${st} prop="transform" label="Movimiento" options=${[['translateY(-4px)', 'Elevar'], ['scale(1.05)', 'Agrandar'], ['scale(.97)', 'Encoger'], ['rotate(-2deg)', 'Girar']]} wide />
      <//>` : null}
      <${Group} title="Diseño">
        <${Seg} st=${st} prop="display" label="Mostrar" options=${[['block', 'Bloque'], ['flex', 'Flex'], ['grid', 'Rejilla'], ['none', 'Oculto']]} />
        ${display.includes('flex') ? html`
          <${Seg} st=${st} prop="flex-direction" label="Dirección" options=${[['row', '→ Fila'], ['column', '↓ Columna']]} />
          <${Select} st=${st} prop="justify-content" label="Repartir" options=${[['flex-start', 'Inicio'], ['center', 'Centro'], ['flex-end', 'Final'], ['space-between', 'Separados'], ['space-around', 'Alrededor']]} />
          <${Select} st=${st} prop="align-items" label="Alinear" options=${[['stretch', 'Estirar'], ['flex-start', 'Inicio'], ['center', 'Centro'], ['flex-end', 'Final']]} />
          <${Select} st=${st} prop="flex-wrap" label="Saltar línea" options=${[['nowrap', 'No'], ['wrap', 'Sí']]} />` : null}
        ${display.includes('grid') ? html`
          <${Select} st=${st} prop="grid-template-columns" label="Columnas" options=${[1, 2, 3, 4, 5, 6].map((n) => [`repeat(${n}, 1fr)`, String(n)])} />
          <${Select} st=${st} prop="align-items" label="Alinear" options=${[['stretch', 'Estirar'], ['start', 'Inicio'], ['center', 'Centro'], ['end', 'Final']]} />` : null}
        ${display.includes('flex') || display.includes('grid') ? html`<${Field} st=${st} prop="gap" label="Separación" placeholder="0" />` : null}
      <//>
      <${Group} title="Espaciado interior (padding)"><${Box} st=${st} kind="padding" /><//>
      <${Group} title="Margen exterior (margin)"><${Box} st=${st} kind="margin" /><//>
      <${Group} title="Tamaño">
        <${Field} st=${st} prop="width" label="Ancho" placeholder="auto" />
        <${Field} st=${st} prop="max-width" label="Ancho máx." placeholder="none" />
        <${Field} st=${st} prop="height" label="Alto" placeholder="auto" />
        <${Field} st=${st} prop="min-height" label="Alto mín." placeholder="0" />
      <//>
      <${Group} title="Tipografía">
        <${Select} st=${st} prop="font-family" label="Fuente" options=${[['var(--font-heading)', 'Títulos del tema'], ['var(--font-body)', 'Texto del tema'], ['Georgia, serif', 'Serif'], ['ui-monospace, monospace', 'Monoespaciada']]} />
        <${Field} st=${st} prop="font-size" label="Tamaño" placeholder="16px" />
        <${Select} st=${st} prop="font-weight" label="Grosor" options=${[['300', 'Fino'], ['400', 'Normal'], ['500', 'Medio'], ['600', 'Seminegrita'], ['700', 'Negrita'], ['800', 'Extra']]} />
        <${Field} st=${st} prop="line-height" label="Interlineado" placeholder="1.6" />
        <${Field} st=${st} prop="letter-spacing" label="Espaciado letras" placeholder="0" />
        <${Select} st=${st} prop="text-transform" label="Mayúsculas" options=${[['none', 'Normal'], ['uppercase', 'MAYÚSCULAS'], ['capitalize', 'Capitalizar']]} />
        <${Seg} st=${st} prop="text-align" label="Alineación" options=${[['left', '⟸', 'Izquierda'], ['center', '⇔', 'Centro'], ['right', '⟹', 'Derecha'], ['justify', '☰', 'Justificado']]} />
        <${Seg} st=${st} prop="font-style" label="Estilo" options=${[['normal', 'Normal'], ['italic', 'Cursiva']]} />
        <${Color} st=${st} prop="color" label="Color del texto" />
      <//>
      <${Group} title="Fondo">
        <${Color} st=${st} prop="background-color" label="Color de fondo" />
        <${BgImage} st=${st} />
      <//>
      <${Group} title="Borde" open=${false}>
        <${Field} st=${st} prop="border-width" label="Grosor" placeholder="0" />
        <${Select} st=${st} prop="border-style" label="Tipo" options=${[['none', 'Ninguno'], ['solid', 'Sólido'], ['dashed', 'Discontinuo'], ['dotted', 'Punteado']]} />
        <${Color} st=${st} prop="border-color" label="Color del borde" />
        <${Field} st=${st} prop="border-radius" label="Redondeo" placeholder="0" wide />
      <//>
      <${Group} title="Efectos" open=${false}>
        <${Select} st=${st} prop="box-shadow" label="Sombra" options=${SHADOWS} wide />
        <${Field} st=${st} prop="opacity" label="Opacidad" placeholder="1" />
        <${Select} st=${st} prop="overflow" label="Desborde" options=${[['visible', 'Visible'], ['hidden', 'Recortar'], ['auto', 'Scroll']]} />
        <${Select} st=${st} prop="object-fit" label="Ajuste imagen" options=${[['cover', 'Cubrir'], ['contain', 'Contener'], ['fill', 'Estirar']]} />
        <${Select} st=${st} prop="position" label="Posición" options=${[['static', 'Normal'], ['relative', 'Relativa'], ['sticky', 'Fija al hacer scroll']]} />
        <${Field} st=${st} prop="top" label="Desde arriba" placeholder="auto" />
      <//>
      ${S.styleState !== 'hover' ? html`<${AnimPanel} hit=${hit} />` : null}
    </div>`;
}

// ---------- animación ----------

const FROM_OPTS = [['up', 'Desde abajo'], ['down', 'Desde arriba'], ['left', 'Desde la izquierda'], ['right', 'Desde la derecha'], ['zoom', 'Zoom'], ['fade', 'Sólo aparecer']];
const INTENSITY = { 'g-parallax': ['Desplazamiento (%)', 20], 'g-pin': ['Duración fijado (% de pantalla)', 100], 'g-float': ['Altura (px)', 15] };

function AnimPanel({ hit }) {
  const n = hit.node;
  const a = n.anim || {};
  const put = (k, v, key = false) => edit(() => {
    n.anim ||= {};
    if (v === '' || v == null || Number.isNaN(v)) delete n.anim[k]; else n.anim[k] = v;
    if (!n.anim.type) delete n.anim;
  }, { key: key ? `${n.id}:anim:${k}` : null, site: hit.where !== 'page' });
  const num = (k, label, placeholder, step = 0.1) => html`<label class="field"><span>${label}</span><input type="number" min="0" step=${step} value=${a[k] ?? ''} placeholder=${placeholder} onInput=${(e) => put(k, e.target.value === '' ? '' : Number(e.target.value), true)} /></label>`;
  const t = a.type || '';
  return html`
    <${Group} title="Animación" open=${!!t}>
      <label class="field wide"><span>Efecto</span>
        <select value=${t} onChange=${(e) => put('type', e.target.value)}>
          <option value="">Ninguno</option>
          <optgroup label="Al aparecer en pantalla">${ANIMS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</optgroup>
        </select>
      </label>
      ${t && t !== 'g-custom' && t !== 'g-pin' ? html`${num('duration', 'Duración (s)', t === 'g-spin' ? '8' : t === 'g-float' || t === 'g-counter' ? '2' : '0.8')}${num('delay', 'Retraso (s)', '0')}` : null}
      ${['g-stagger', 'g-text', 'g-scrub'].includes(t) ? html`<label class="field"><span>Entrada</span><select value=${a.from || 'up'} onChange=${(e) => put('from', e.target.value)}>${FROM_OPTS.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select></label>` : null}
      ${['g-stagger', 'g-text'].includes(t) ? num('stagger', 'Entre elementos (s)', t === 'g-text' ? '0.06' : '0.15', 0.01) : null}
      ${INTENSITY[t] ? num('intensity', INTENSITY[t][0], String(INTENSITY[t][1]), 1) : null}
      ${t === 'g-counter' ? html`<p class="hint wide-hint">Pon un número en el texto del bloque (p. ej. «+250 clientes»): contará desde 0.</p>` : null}
      ${t === 'g-stagger' ? html`<p class="hint wide-hint">Úsalo en un contenedor o columnas: sus hijos aparecen uno detrás de otro.</p>` : null}
      ${t === 'g-custom' ? html`<label class="field wide"><span>Código GSAP (variables: el, gsap, ScrollTrigger)</span>
        <textarea class="code" rows="7" value=${a.code || ''} placeholder=${"gsap.from(el, {\n  x: -100, opacity: 0, duration: 1,\n  scrollTrigger: { trigger: el, start: 'top 80%' }\n});"} onInput=${(e) => put('code', e.target.value, true)}></textarea></label>` : null}
      ${t ? html`<button type="button" class="secondary small wide-btn" onClick=${() => previewAnim(n)}>▶ Ver animación</button>` : null}
    <//>`;
}

function BgImage({ st }) {
  const { value } = st.get('background-image');
  const url = (/url\("?([^")]+)"?\)/.exec(value || '') || [])[1] || '';
  return html`
    <div class="field wide">
      <span>Imagen de fondo</span>
      <${ImagePicker} value=${url} onChange=${(src) => {
        st.put('background-image', src ? `url("${src}")` : '');
        if (src) { st.put('background-size', 'cover'); st.put('background-position', 'center'); }
      }} />
    </div>`;
}

// ---------- imágenes ----------

export function ImagePicker({ value, onChange }) {
  const [list, setList] = useState(null);
  const upload = (e) => attempt(async () => {
    const file = e.target.files[0];
    if (!file) return;
    const { src, srcset } = await api('upload', { name: file.name, data: await fileToDataUrl(file) });
    onChange(src, '', srcset);
    toast(srcset ? 'Imagen optimizada (WebP en varios tamaños) y subida' : 'Imagen subida a public/uploads');
  });
  return html`
    <div class="stack-s">
      ${value ? html`<img class="thumb" src=${value} alt="" />` : null}
      <div class="row">
        <label class="button secondary small">Subir…<input type="file" accept="image/*" hidden onChange=${upload} /></label>
        <button type="button" class="secondary small" onClick=${() => attempt(async () => setList(list ? null : (await api('media')).filter((m) => !m.model)))}>Biblioteca</button>
        ${value ? html`<button type="button" class="ghost small" onClick=${() => onChange('')}>Quitar</button>` : null}
      </div>
      ${list ? html`<div class="library">${list.length ? list.map((m) => html`<button type="button" title=${m.alt || m.name} onClick=${() => { onChange(m.src, m.alt, m.srcset); setList(null); }}><img src=${m.src} alt="" /></button>`) : html`<span class="muted small">Aún no hay imágenes.</span>`}</div>` : null}
      <input value=${value} placeholder="o pega una URL" onChange=${(e) => onChange(e.target.value.trim())} aria-label="URL de la imagen" />
    </div>`;
}

// ---------- contenido del bloque ----------

// «Texto | /ruta» por línea; las que empiezan por «-» (o sangradas) cuelgan del enlace anterior.
function parseMenu(text) {
  const items = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    const child = /^\s*-|^\s+/.test(raw) && items.length;
    const [label, href = '#'] = raw.replace(/^\s*-?\s*/, '').split('|').map((x) => x.trim());
    const item = { label, href: href || '#' };
    if (child) (items[items.length - 1].children ||= []).push(item);
    else items.push(item);
  }
  return items;
}

let colNames = null;
function ContentPanel({ hit }) {
  const [cols, setCols] = useState(colNames || []);
  useLayoutEffect(() => { if (hit.node.type === 'posts') api('content').then((c) => { colNames = c.map((x) => x.name); setCols(colNames); }).catch(() => {}); }, [hit.node.type]);
  const n = hit.node;
  const p = n.props;
  const put = (k, v, key = true) => edit(() => { p[k] = v; }, { key: key ? `${n.id}:${k}` : null, site: hit.where !== 'page' });
  const routes = S.pages.map((x) => x.route);
  const Text = ({ k, label, area }) => (area
    ? html`<label>${label}<textarea rows="4" value=${p[k] || ''} onInput=${(e) => put(k, e.target.value)}></textarea></label>`
    : html`<label>${label}<input value=${p[k] || ''} onInput=${(e) => put(k, e.target.value)} /></label>`);
  const Href = () => html`<label>Enlace<input list="ab-routes" value=${p.href || ''} onInput=${(e) => put('href', e.target.value)} placeholder="/contacto o https://…" />
    <datalist id="ab-routes">${routes.map((r) => html`<option value=${r} />`)}</datalist></label>
    <label class="check"><input type="checkbox" checked=${!!p.newTab} onChange=${(e) => put('newTab', e.target.checked, false)} /> Abrir en otra pestaña</label>`;
  // Enlace a un campo de la entrada (sólo en plantillas de entradas).
  const entryCol = S.page?.entry?.collection;
  const Bind = () => (entryCol ? html`<label>Contenido<select value=${p.bind || ''} onChange=${(e) => put('bind', e.target.value || undefined, false)}>
      <option value="">Fijo (lo que escribas)</option>
      ${fieldsOf(entryCol).map((x) => html`<option value=${x}>Campo de la entrada: ${x}</option>`)}</select></label>
    ${p.bind ? html`<p class="hint">Muestra el campo «${p.bind}» de cada entrada. En el lienzo ves el de la primera.</p>` : null}` : null);
  const RichText = () => html`
    ${p.html ? html`<p class="hint">Este texto tiene formato (negrita, enlaces…). Edítalo con doble clic en el lienzo; si lo cambias aquí, el formato se quita.</p>` : html`<p class="hint">Doble clic en el lienzo para escribir con formato: selecciona texto y usa la barra (negrita, cursiva, enlace).</p>`}
    <label>Texto<textarea rows="4" value=${p.text || ''} onInput=${(e) => edit(() => { p.text = e.target.value; delete p.html; }, { key: `${n.id}:text`, site: hit.where !== 'page' })}></textarea></label>`;
  const Lines = ({ k, label }) => html`<label>${label}<textarea rows="5" value=${(p[k] || []).join('\n')} onInput=${(e) => put(k, e.target.value.split('\n'))}></textarea></label>`;

  let body;
  switch (n.type) {
    case 'heading': body = html`${Bind()}${p.bind ? null : RichText()}
      <label>Nivel<select value=${p.level} onChange=${(e) => put('level', Number(e.target.value), false)}>${[1, 2, 3, 4, 5, 6].map((l) => html`<option value=${l}>H${l}${l === 1 ? ' (título principal)' : ''}</option>`)}</select></label>`; break;
    case 'text': body = html`${Bind()}${p.bind ? null : RichText()}`; break;
    case 'rawtext': body = html`${Text({ k: 'text', label: 'Texto', area: true })}`; break;
    case 'button': case 'link': body = html`${Text({ k: 'text', label: 'Texto' })}${Href()}`; break;
    case 'image': body = p.bind ? html`${Bind()}${Text({ k: 'alt', label: 'Texto alternativo (vacío: el título de la entrada)' })}` : html`${Bind()}<${ImagePicker} value=${p.src} onChange=${(v, alt, srcset) => edit(() => { p.src = v; if (srcset) p.srcset = srcset; else delete p.srcset; if (alt && !p.alt) p.alt = alt; }, { site: hit.where !== 'page' })} />${Text({ k: 'alt', label: 'Texto alternativo (accesibilidad y SEO)' })}${Text({ k: 'href', label: 'Enlace al hacer clic (opcional)' })}`; break;
    case 'list': body = html`${Lines({ k: 'items', label: 'Elementos (uno por línea)' })}<label class="check"><input type="checkbox" checked=${!!p.ordered} onChange=${(e) => put('ordered', e.target.checked, false)} /> Numerada</label>`; break;
    case 'icon': body = html`<div class="icons">${Object.keys(ICONS).map((k) => html`<button type="button" title=${k} class=${p.icon === k ? 'on' : ''} onClick=${() => put('icon', k, false)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" dangerouslySetInnerHTML=${{ __html: ICONS[k] }}></svg></button>`)}</div>
      <label>Tamaño (px)<input type="number" value=${p.size} onInput=${(e) => put('size', Number(e.target.value))} /></label>${Text({ k: 'href', label: 'Enlace (opcional)' })}${Text({ k: 'label', label: 'Nombre del enlace para lectores de pantalla' })}`; break;
    case 'video': body = html`${Text({ k: 'url', label: 'URL de YouTube, Vimeo o archivo .mp4' })}${Text({ k: 'title', label: 'Título' })}`; break;
    case 'map': body = html`${Text({ k: 'query', label: 'Dirección o lugar' })}`; break;
    case 'gallery': body = html`
      ${(p.images || []).map((img, i) => html`<div class="gallery-row"><img src=${img.src} alt="" /><input value=${img.alt} placeholder="Texto alternativo" onInput=${(e) => edit(() => { p.images[i].alt = e.target.value; }, { key: n.id + 'alt' + i })} />
        <button type="button" class="ghost small" onClick=${() => edit(() => { p.images.splice(i, 1); })}>×</button></div>`)}
      <${ImagePicker} value="" onChange=${(src) => src && edit(() => { (p.images ||= []).push({ src, alt: '' }); })} />`; break;
    case 'faq': body = html`
      ${(p.items || []).map((it, i) => html`<div class="card stack-s">
        <input value=${it.q} placeholder="Pregunta" onInput=${(e) => edit(() => { p.items[i].q = e.target.value; }, { key: n.id + 'q' + i })} />
        <textarea rows="2" value=${it.a} placeholder="Respuesta" onInput=${(e) => edit(() => { p.items[i].a = e.target.value; }, { key: n.id + 'a' + i })}></textarea>
        <button type="button" class="ghost small" onClick=${() => edit(() => { p.items.splice(i, 1); })}>Quitar</button></div>`)}
      <button type="button" class="secondary" onClick=${() => edit(() => { (p.items ||= []).push({ q: 'Nueva pregunta', a: 'Respuesta' }); })}>+ Pregunta</button>`; break;
    case 'menu': body = html`
      <label>En pantallas pequeñas<select value=${p.collapse ?? 'phone'} onChange=${(e) => put('collapse', e.target.value, false)}>
        <option value="phone">Botón ☰ en móvil</option><option value="tablet">Botón ☰ en tablet y móvil</option><option value="never">Mostrar siempre los enlaces</option></select></label>
      <p class="hint">Cambia a Tablet o Móvil arriba para verlo; en el lienzo el botón ☰ se puede pulsar.</p>
      <label class="check"><input type="checkbox" checked=${!p.flat} onChange=${(e) => put('flat', !e.target.checked, false)} /> Desplegables (si no, todos los enlaces en fila)</label>
      <label class="check"><input type="checkbox" checked=${!!p.auto} onChange=${(e) => edit(() => {
        p.auto = e.target.checked;
        // Al pasar a manual, la lista empieza con las páginas actuales para editarlas.
        if (!p.auto && !(p.items || []).length) p.items = menuItems(S.pages, S.page?.lang || S.site.lang, S.site.lang);
      }, { site: hit.where !== 'page' })} /> Mostrar las páginas del sitio automáticamente</label>
      ${p.auto ? html`<p class="hint">Una página cuya URL cuelga de otra (p. ej. /servicios/web bajo /servicios) sale en su desplegable. Para quitar una página del menú: Página → «Mostrar en el menú».</p>` : html`
        <label>Enlaces (uno por línea: Texto | /ruta)<textarea rows="8" class="code" value=${(p.items || []).flatMap((i) => [`${i.label} | ${i.href}`, ...(i.children || []).map((c) => `  - ${c.label} | ${c.href}`)]).join('\n')}
          onChange=${(e) => put('items', parseMenu(e.target.value), false)}></textarea></label>
        ${S.site.langs?.length ? html`<p class="hint">Con varios idiomas, este menú manual es el mismo en todos: usa el automático para que cambie con el idioma.</p>` : null}
        <p class="hint">Empieza la línea con «-» para meterla en el desplegable del enlace de arriba. Los enlaces que empiezan por https:// se abren en otra pestaña.</p>`}`; break;
    case 'form': body = html`
      <label>Envío<select value=${p.provider} onChange=${(e) => put('provider', e.target.value, false)}>
        <option value="formspree">Formspree (gratis, pega tu URL)</option><option value="netlify">Netlify Forms</option><option value="custom">Otra URL</option>
      </select></label>
      ${p.provider === 'netlify' ? html`${Text({ k: 'formName', label: 'Nombre del formulario' })}` : html`${Text({ k: 'action', label: 'URL de envío' })}`}
      ${Text({ k: 'submit', label: 'Texto del botón' })}
      <h4 class="group">Campos</h4>
      ${(p.fields || []).map((f, i) => html`<div class="card grid2">
        <label>Etiqueta<input value=${f.label} onInput=${(e) => edit(() => { p.fields[i].label = e.target.value; }, { key: n.id + 'fl' + i })} /></label>
        <label>Nombre<input value=${f.name} onInput=${(e) => edit(() => { p.fields[i].name = e.target.value.replace(/[^\w-]/g, ''); }, { key: n.id + 'fn' + i })} /></label>
        <label>Tipo<select value=${f.type} onChange=${(e) => edit(() => { p.fields[i].type = e.target.value; })}>
          ${[['text', 'Texto'], ['email', 'Email'], ['tel', 'Teléfono'], ['number', 'Número'], ['textarea', 'Texto largo']].map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select></label>
        <label class="check"><input type="checkbox" checked=${!!f.required} onChange=${(e) => edit(() => { p.fields[i].required = e.target.checked; })} /> Obligatorio</label>
        <button type="button" class="ghost small" onClick=${() => edit(() => { p.fields.splice(i, 1); })}>Quitar campo</button></div>`)}
      <button type="button" class="secondary" onClick=${() => edit(() => { const k = (p.fields ||= []).length + 1; p.fields.push({ label: 'Campo ' + k, name: 'campo' + k, type: 'text', required: false }); })}>+ Campo</button>`; break;
    case 'container': body = html`<label>Etiqueta HTML<select value=${p.tag || 'div'} onChange=${(e) => put('tag', e.target.value, false)}>
      ${['div', 'header', 'footer', 'nav', 'main', 'article', 'aside'].map((t) => html`<option value=${t}>${t}</option>`)}</select></label>`; break;
    case 'columns': body = html`<label>Número de columnas<select value=${n.children.length} onChange=${(e) => edit(() => {
        const want = Number(e.target.value);
        while (n.children.length < want) n.children.push(node('container', {}, [], { display: 'flex', 'flex-direction': 'column', gap: '16px' }));
        while (n.children.length > want && !n.children[n.children.length - 1].children.length) n.children.pop();
        n.styles.desktop['grid-template-columns'] = `repeat(${n.children.length}, 1fr)`;
      })}>${[1, 2, 3, 4, 5, 6].map((c) => html`<option value=${c}>${c}</option>`)}</select></label>
      <p class="hint">Sólo se quitan columnas vacías.</p>`; break;
    case 'posts': {
      const keys = p.collection ? fieldsOf(p.collection) : [];
      const f = p.fields || {};
      const setCol = (c) => edit(() => {
        p.collection = c;
        p.fields = c ? guessFields(fieldsOf(c)) : {};
        const tpl = S.pages.find((x) => x.entry?.collection === c);
        p.base = tpl ? tpl.route : '/' + c;
      }, { site: hit.where !== 'page' });
      // Al cargar los campos de la colección, rellena los que faltan con una suposición.
      if (p.collection && keys.length && !f.title) setTimeout(() => setCol(p.collection), 0);
      const fieldSel = (k, label) => html`<label>${label}<select value=${f[k] || ''} onChange=${(e) => edit(() => { p.fields = { ...f, [k]: e.target.value }; }, { site: hit.where !== 'page' })}>
        <option value="">— ninguno —</option>${keys.map((x) => html`<option value=${x}>${x}</option>`)}</select></label>`;
      body = html`
        <label>Colección<select value=${p.collection || ''} onChange=${(e) => setCol(e.target.value)}>
          <option value="">Elige…</option>${cols.map((c) => html`<option value=${c}>${c}</option>`)}</select></label>
        ${!cols.length ? html`<p class="hint">Este proyecto no tiene colecciones en src/content. Crea una (p. ej. un blog) para usar este bloque.</p>` : null}
        ${p.collection ? html`
          <label>Número de entradas<input type="number" min="1" max="100" value=${p.limit || 6} onInput=${(e) => put('limit', Number(e.target.value))} /></label>
          <label>URL de cada entrada (prefijo)<input value=${p.base || ''} placeholder=${'/' + p.collection} onChange=${(e) => put('base', e.target.value.trim(), false)} /></label>
          <p class="hint">Cada tarjeta enlaza a <code>${(p.base || '/' + p.collection).replace(/\/+$/, '')}/nombre-de-la-entrada/</code>. ${S.pages.some((x) => x.entry?.collection === p.collection) ? '' : 'Crea una plantilla de entradas en Páginas para que esas URL existan.'}</p>
          <h4 class="group">Qué mostrar</h4>
          ${fieldSel('title', 'Título')}${fieldSel('date', 'Fecha (también ordena)')}${fieldSel('image', 'Imagen')}${fieldSel('excerpt', 'Resumen')}${fieldSel('tags', 'Etiquetas')}
          <h4 class="group">Más páginas</h4>
          <label class="check"><input type="checkbox" checked=${!!p.paginate} onChange=${(e) => put('paginate', e.target.checked || undefined, false)} /> Paginar: ${p.limit || 6} por página, con «Más antiguas →»</label>
          <label class="check"><input type="checkbox" checked=${!!p.tagPages} disabled=${!f.tags} onChange=${(e) => put('tagPages', e.target.checked || undefined, false)} /> Una página por etiqueta</label>
          ${p.paginate || p.tagPages ? html`<p class="hint">Se crean ${[p.paginate && `${(S.page?.route || '/').replace(/\/+$/, '')}/pagina/2/…`, p.tagPages && `${(S.page?.route || '/').replace(/\/+$/, '')}/etiqueta/nombre/`].filter(Boolean).join(' y ')} con el mismo diseño que esta página. Sólo la primera lista de la página.</p>` : null}` : null}`;
      break;
    }
    case 'search':
      body = html`
        <label>Texto de ayuda<input value=${p.placeholder || ''} onInput=${(e) => put('placeholder', e.target.value)} /></label>
        <p class="hint">Busca en todas las páginas del sitio (menos las que no se indexan). El índice lo crea Pagefind al compilar con <code>npm run build</code>; en la vista previa de desarrollo aún no funciona.</p>`;
      break;
    case 'langswitch':
      body = html`<p class="hint">${S.site.langs?.length ? 'Muestra un enlace a cada versión traducida de la página que se está viendo. Ponlo en la cabecera.' : 'Activa otros idiomas en Sitio → Idiomas para que este bloque muestre enlaces.'}</p>`;
      break;
    case 'popup':
      body = html`
        <label>Cuándo se abre<select value=${p.trigger || 'load'} onChange=${(e) => put('trigger', e.target.value, false)}>
          ${Object.entries(POPUP_TRIGGERS).map(([k, l]) => html`<option value=${k}>${l[0].toUpperCase() + l.slice(1)}</option>`)}</select></label>
        ${(p.trigger || 'load') === 'load' ? html`<label>Segundos de espera<input type="number" min="0" value=${p.delay ?? 3} onInput=${(e) => put('delay', Number(e.target.value))} /></label>` : null}
        ${p.trigger !== 'click' ? html`<label class="check"><input type="checkbox" checked=${p.once !== false} onChange=${(e) => put('once', e.target.checked, false)} /> Mostrarla una sola vez a cada visitante</label>` : null}
        <label>Nombre para lectores de pantalla<input value=${p.label || ''} onInput=${(e) => put('label', e.target.value)} /></label>
        <p class="hint">Para abrirla desde un botón o enlace, pon como su enlace <code>#popup-${n.id}</code>.
          <button class="ghost small" onClick=${() => { navigator.clipboard?.writeText('#popup-' + n.id); toast('Enlace copiado'); }}>Copiar</button></p>
        <p class="hint">Ponla en la cabecera o en un bloque global para que salga en todas las páginas. En el lienzo se ve en su sitio; en la web, encima de la página.</p>`;
      break;
    case 'entrycontent':
      body = html`<p class="hint">${S.page?.entry ? 'Aquí se muestra el texto completo (Markdown) de cada entrada. En el lienzo ves el comienzo de la primera.' : 'Este bloque sólo funciona en una plantilla de entradas (Páginas → + Plantilla de entradas).'}</p>`;
      break;
    case 'global': {
      const g = S.site.globals?.[p.ref];
      body = g ? html`
        <p class="hint">Bloque global: lo que cambies dentro se aplica en todas las páginas que lo usan. Para editarlo, haz clic en su contenido en el lienzo.</p>
        <label>Nombre del bloque global<input value=${g.name} onInput=${(e) => edit(() => { g.name = e.target.value; }, { key: 'gname:' + p.ref, site: true })} /></label>
        <button type="button" class="secondary" onClick=${() => detachGlobal(n.id)}>Desvincular: convertir en bloques normales solo aquí</button>
        <button type="button" class="danger" onClick=${() => deleteGlobal(p.ref)}>Eliminar el bloque global del sitio</button>`
        : html`<p class="hint">Este bloque global ya no existe. Puedes borrar esta referencia.</p>`;
      break;
    }
    case 'code': case 'component': body = html`<p class="hint">${n.type === 'component' ? `Componente «${p.name}» del proyecto.` : 'Código del proyecto (expresiones, scripts o componentes).'} Se conserva tal cual; edítalo en tu editor de código. ${n.type === 'component' ? 'Sus hijos sí se editan aquí.' : ''}</p>
      <pre class="log">${p.code || `<${p.name} ${p.attrs || ''}>`}</pre>`; break;
    default: body = null;
  }
  return html`
    <div class="panel-body stack">
      <label>Nombre en capas<input value=${n.name || ''} placeholder=${labelOf({ ...n, name: '' })} onInput=${(e) => edit(() => { n.name = e.target.value || undefined; }, { key: n.id + 'name', site: hit.where !== 'page' })} /></label>
      ${body}
      <details class="group-box"><summary>Avanzado</summary>
        <div class="stack">
          <label>ID (para enlaces #ancla)<input value=${typeof n.attrs?.id === 'string' ? n.attrs.id : ''} onChange=${(e) => edit(() => { if (e.target.value) n.attrs.id = e.target.value.replace(/\s+/g, '-'); else delete n.attrs.id; }, { site: hit.where !== 'page' })} /></label>
          <label>Clases CSS extra<input value=${typeof n.attrs?.class === 'string' ? n.attrs.class : ''} onChange=${(e) => edit(() => { if (e.target.value) n.attrs.class = e.target.value; else delete n.attrs.class; }, { site: hit.where !== 'page' })} /></label>
        </div>
      </details>
      <button type="button" class="danger" onClick=${() => removeNode(n.id)}>Borrar bloque</button>
    </div>`;
}

// ---------- página ----------

// Versiones anteriores de la página: automáticas (cada pocos minutos de edición) y publicadas (git).
function History({ p }) {
  const [list, setList] = useState(null);
  const when = (t) => new Date(t).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
  const restore = (v) => attempt(async () => {
    const old = await api('bpage/version', { id: p.id, kind: v.kind, ref: v.ref });
    if (!old) throw new Error('No se encontró esa versión');
    edit(() => { S.page.tree = old.tree || []; });
    set({ selected: null });
    toast(`Restaurada la versión del ${when(v.at)}. Si no era esa, deshaz (⌘Z).`);
  });
  return html`
    <details class="group-box" onToggle=${(e) => e.target.open && !list && attempt(async () => setList(await api('bpage/history', { id: p.id })))}>
      <summary>Historial de versiones</summary>
      ${list && !list.length ? html`<p class="hint">Aún no hay versiones anteriores: se guarda una cada pocos minutos mientras editas, y otra cada vez que publicas.</p>` : null}
      <ul class="list">${(list || []).map((v) => html`
        <li key=${v.kind + v.ref}><span class="grow small">${when(v.at)}<br /><span class="muted">${v.kind === 'git' ? 'Publicada · ' + (v.label || '') : 'Automática'}</span></span>
          <button class="secondary small" onClick=${() => restore(v)}>Restaurar</button></li>`)}</ul>
    </details>`;
}

function Translations({ p }) {
  useStore();
  const primary = S.site.lang || 'es';
  const group = p.translationOf || p.id;
  const versions = S.pages.filter((x) => x.id === group || x.translationOf === group);
  const create = (lang) => attempt(async () => {
    await save();
    const t = await api('bpage/translate', { id: p.id, lang });
    await refreshPages();
    await openPage(t.id);
    toast(`Copia creada en ${t.route} como borrador: traduce los textos y quita «Borrador» para publicarla`);
  });
  return html`
    <div class="stack-s">
      <span class="small muted">Idioma de esta página: <strong>${langName(p.lang || primary)}</strong>. Traducciones:</span>
      ${[primary, ...S.site.langs].filter((l) => l !== (p.lang || primary)).map((l) => {
        const v = versions.find((x) => (x.lang || primary) === l);
        return html`<div class="row between"><span class="small">${langName(l)}</span>${v
          ? html`<button class="ghost small" onClick=${() => attempt(() => openPage(v.id))}>Abrir ${v.route}${v.draft ? ' (borrador)' : ''}</button>`
          : html`<button class="secondary small" onClick=${() => create(l)}>Crear versión</button>`}</div>`;
      })}
    </div>`;
}

function PagePanel() {
  const s = useStore();
  const p = s.page;
  const put = (k, v, key = true) => edit(() => { p[k] = v; }, { key: key ? 'page:' + k : null });
  const del = () => attempt(async () => {
    if (!confirm(p.route === '/' ? `«${p.title}» es la página de inicio: sin ella la dirección principal del sitio dará error 404 hasta que crees otra con URL «/». ¿Borrarla?` : `¿Borrar la página «${p.title}»? Se borra su archivo generado.`)) return;
    await save();
    await api('bpage/delete', { id: p.id });
    await refreshPages();
    const next = S.pages[0];
    if (next) await openPage(next.id);
    else set({ page: null, selected: null, leftTab: 'pages' });
  });
  // Pasa una página importada a la plantilla del constructor; quita el envoltorio <html>/<body> o el <Layout> propio.
  const useGlobal = () => {
    if (!confirm('La página usará la cabecera y el pie globales en lugar de su plantilla propia. Puedes deshacerlo con ⌘Z. ¿Continuar?')) return;
    edit(() => {
      let t = p.tree;
      for (;;) {
        const roots = t.filter((n) => !(n.type === 'rawtext' && !n.props.text?.trim()));
        const only = roots.length === 1 ? roots[0] : null;
        const tag = only?.tag || only?.props?.tag;
        if (only?.type === 'component' || (only?.type === 'element' && tag === 'html')) { t = only.children || []; continue; }
        if (only?.type === 'element' && tag === 'body') { t = only.children || []; continue; }
        const body = t.find((n) => n.type === 'element' && (n.tag || n.props?.tag) === 'body');
        if (body && t.every((n) => n === body || (n.type === 'element' && (n.tag || n.props?.tag) === 'head') || n.type === 'rawtext' || n.type === 'code')) { t = body.children || []; continue; }
        break;
      }
      p.tree = t;
      delete p.layout;
    });
  };
  return html`
    <div class="panel-body stack">
      <h4 class="group">Ajustes de la página</h4>
      <label>Título (pestaña y buscadores)<input value=${p.title} onInput=${(e) => put('title', e.target.value)} /></label>
      ${p.entry ? html`
        <p class="hint">Plantilla de entradas de «${p.entry.collection}»: genera una página por entrada en <code>${p.route.replace(/\/$/, '')}/nombre-de-la-entrada/</code>. El título y la descripción de cada página salen de la entrada.</p>
        <label>Prefijo de URL de las entradas<input value=${p.route} onChange=${(e) => put('route', e.target.value, false)} /></label>`
        : html`<label>URL<input value=${p.route} disabled=${p.layout === false} onChange=${(e) => put('route', e.target.value, false)} /></label>`}
      ${p.layout === false ? html`
        <p class="hint">Página importada: mantiene su archivo (${p.file}), su URL y su propia plantilla, sin la cabecera ni el pie globales.</p>
        <button type="button" class="secondary" onClick=${useGlobal}>Usar cabecera y pie globales</button>` : null}
      <label>Descripción (resultados de búsqueda)<textarea rows="3" value=${p.description || ''} onInput=${(e) => put('description', e.target.value)}></textarea></label>
      ${p.layout === false ? null : html`<div class="stack-s"><span class="small muted">Imagen al compartir en redes (1200×630). ${p.entry ? 'Vacía: la imagen de cada entrada.' : 'Vacía: la del sitio (Sitio → SEO).'}</span>
        <${ImagePicker} value=${p.ogImage || ''} onChange=${(v) => put('ogImage', v || undefined, false)} /></div>`}
      ${S.site.langs?.length && !p.entry && p.layout !== false ? html`<${Translations} p=${p} />` : null}
      <${History} key=${p.id} p=${p} />
      <label class="check"><input type="checkbox" checked=${!p.noindex} onChange=${(e) => put('noindex', !e.target.checked, false)} /> Visible en buscadores</label>
      <label class="check"><input type="checkbox" checked=${!!p.draft} onChange=${(e) => put('draft', e.target.checked, false)} /> Borrador (no aparece en el menú)</label>
      ${p.entry ? null : html`<label class="check"><input type="checkbox" checked=${p.menu !== false} disabled=${!!p.draft} onChange=${(e) => put('menu', e.target.checked ? undefined : false, false)} /> Mostrar en el menú</label>`}
      ${p.layout !== false ? html`
        <label class="check"><input type="checkbox" checked=${p.header !== false} onChange=${(e) => put('header', e.target.checked, false)} /> Mostrar cabecera global</label>
        <label class="check"><input type="checkbox" checked=${p.footer !== false} onChange=${(e) => put('footer', e.target.checked, false)} /> Mostrar pie global</label>` : null}
      <p class="hint">Selecciona un bloque en el lienzo para editar su estilo y su contenido.</p>
      <button type="button" class="danger" onClick=${del}>Borrar página</button>
    </div>`;
}

export function RightPanel() {
  const s = useStore();
  const hit = s.selected && locate(s.selected);
  if (!hit) return html`<aside class="right"><${PagePanel} /></aside>`;
  const locked = hit.node.type === 'code';
  // Desde la raíz de un bloque global, «Padre» lleva a su instancia en la página.
  const up = hit.parent?.id ?? (target(hit.node.id)?.node.id !== hit.node.id ? target(hit.node.id).node.id : null);
  const tab = locked ? 'content' : s.rightTab;
  return html`
    <aside class="right">
      <div class="right-head">
        <strong>${labelOf(hit.node)}</strong>
        ${hit.where !== 'page' ? html`<span class="badge">${hit.where === 'header' ? 'Cabecera global' : hit.where === 'footer' ? 'Pie global' : '◆ ' + (s.site.globals?.[hit.where.slice(2)]?.name || 'Global')}</span>` : null}
        <button class="ghost small" title="Seleccionar el contenedor padre" disabled=${!up} onClick=${() => set({ selected: up })}>↰ Padre</button>
      </div>
      <nav class="tabs">
        ${!locked ? html`<button class=${tab === 'style' ? 'active' : ''} onClick=${() => set({ rightTab: 'style' })}>Estilo</button>` : null}
        <button class=${tab === 'content' ? 'active' : ''} onClick=${() => set({ rightTab: 'content' })}>Contenido</button>
      </nav>
      ${tab === 'style' ? html`<${StylePanel} key=${hit.node.id} hit=${hit} />` : html`<${ContentPanel} key=${hit.node.id} hit=${hit} />`}
    </aside>`;
}
