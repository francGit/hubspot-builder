// Lienzo: iframe del mismo origen que pinta el modelo y permite seleccionar, editar texto y arrastrar.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { renderList, cssFor, themeCss, googleFontsHref, richHtml, alternatesOf } from '/shared/render.mjs';
import { CONTAINERS, BREAKPOINTS, walk } from '/shared/model.mjs';
import { S, useStore, set, edit, locate, trees } from './state.js';
import { addBlock, moveNode, handleKey } from './actions.js';
import { html, toast, ask, api } from './lib.js';

// Lo que se está arrastrando, compartido con el panel «Añadir» y las capas.
export const drag = { kind: null, id: null };

const TEXT_TYPES = new Set(['heading', 'text', 'button', 'link', 'rawtext']);
const LABELS = {
  section: 'Sección', container: 'Contenedor', columns: 'Columnas', heading: 'Título', text: 'Texto', image: 'Imagen',
  button: 'Botón', link: 'Enlace', list: 'Lista', divider: 'Separador', spacer: 'Espacio', icon: 'Icono', video: 'Vídeo',
  map: 'Mapa', gallery: 'Galería', faq: 'FAQ', menu: 'Menú', form: 'Formulario', element: 'Elemento', rawtext: 'Texto',
  component: 'Componente', code: 'Código', global: 'Bloque global', scene3d: 'Escena 3D',
  popup: 'Ventana emergente', posts: 'Lista de entradas', entrycontent: 'Contenido de la entrada', search: 'Buscador', langswitch: 'Idiomas',
};
export const labelOf = (n) => n.name || (n.type === 'global' ? `◆ ${S.site?.globals?.[n.props.ref]?.name || 'Bloque global'}` : null) || (n.type === 'element' ? `<${n.props.tag}>` : n.type === 'component' ? n.props.name : LABELS[n.type] || n.type);

const EDITOR_CSS = `
body{min-height:100vh}
a,button,summary,input,textarea{cursor:default}
.ab-empty{min-height:90px;outline:1px dashed #94a3b8;outline-offset:-1px;position:relative}
.ab-empty::after{content:'Arrastra bloques aquí';position:absolute;inset:0;display:grid;place-items:center;color:#94a3b8;font:12px system-ui;pointer-events:none}
.ab-locked{position:relative;min-height:44px;outline:1px dashed #a78bfa;outline-offset:-1px}
.ab-locked::before{content:attr(data-label);position:absolute;top:0;left:0;background:#a78bfa;color:#fff;font:11px/16px system-ui;padding:0 6px;z-index:1}
#ab-root:empty{min-height:70vh;display:grid;place-items:center}
#ab-root:empty::after{content:'Página vacía: arrastra un bloque desde el panel «Añadir»';color:#94a3b8;font:15px system-ui}
.ab-ov{position:absolute;pointer-events:none;z-index:2147483646;box-sizing:border-box;display:none}
#ab-hover{outline:1px solid #818cf8}
#ab-sel{outline:2px solid #f43f5e}
.ab-tag{position:absolute;top:-19px;left:-2px;color:#fff;font:11px/19px system-ui;padding:0 6px;border-radius:3px 3px 0 0;white-space:nowrap}
#ab-hover .ab-tag{background:#818cf8} #ab-sel .ab-tag{background:#f43f5e}
#ab-line{background:#22c55e;z-index:2147483647}
#ab-box{outline:2px dashed #22c55e;background:rgba(34,197,94,.08)}
[contenteditable]{outline:2px solid #f59e0b!important;cursor:text!important}
#ab-tools{position:absolute;z-index:2147483647;display:none;gap:2px;padding:3px;background:#18191c;border-radius:7px;box-shadow:0 6px 20px rgba(0,0,0,.3)}
#ab-tools button{all:unset;cursor:pointer!important;color:#fff;font:600 13px/1 system-ui;min-width:26px;height:26px;display:grid;place-items:center;border-radius:5px;padding:0 4px}
#ab-tools button:hover{background:#f43f5e}
.ab-note{color:#94a3b8;font:14px system-ui}
.ab-popup-edit::before{content:attr(data-label);position:absolute;top:-28px;left:-6px;font:600 11px system-ui;color:#7c3aed}
`;

const BASE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link id="ab-fonts" rel="stylesheet"><style id="ab-theme"></style><style id="ab-css"></style><style>${EDITOR_CSS}</style></head>
<body><div id="ab-root"></div><div id="ab-raw"></div>
<div class="ab-ov" id="ab-hover"><span class="ab-tag"></span></div><div class="ab-ov" id="ab-sel"><span class="ab-tag"></span></div>
<div class="ab-ov" id="ab-line"></div><div class="ab-ov" id="ab-box"></div>
<div id="ab-tools" role="toolbar" aria-label="Formato del texto"><button data-cmd="bold" title="Negrita (⌘B)"><b>B</b></button><button data-cmd="italic" title="Cursiva (⌘I)"><i>I</i></button><button data-cmd="underline" title="Subrayado (⌘U)"><u>U</u></button><button data-cmd="link" title="Enlace (⌘K)">🔗</button><button data-cmd="unlink" title="Quitar enlace">⛓︎̸</button><button data-cmd="removeFormat" title="Quitar formato">✕</button></div></body></html>`;

let editing = null; // id del nodo con texto en edición

function place(doc, ov, el, label) {
  const o = doc.getElementById(ov);
  if (!el || !el.isConnected) { o.style.display = 'none'; return; }
  const r = el.getBoundingClientRect();
  const sx = doc.defaultView.scrollX;
  const sy = doc.defaultView.scrollY;
  Object.assign(o.style, { display: 'block', left: r.left + sx + 'px', top: r.top + sy + 'px', width: r.width + 'px', height: r.height + 'px' });
  if (label !== undefined) o.firstChild.textContent = label;
}

const isRow = (el) => {
  if (!el) return false;
  const cs = el.ownerDocument.defaultView.getComputedStyle(el);
  return (cs.display.includes('flex') && cs.flexDirection.startsWith('row')) || (cs.display.includes('grid') && cs.gridTemplateColumns.split(' ').length > 1);
};

const childEls = (el) => [...el.children].filter((c) => c.dataset?.id);

// Calcula dónde caería lo arrastrado y dibuja el indicador.
function dropAt(doc, e) {
  const line = doc.getElementById('ab-line');
  const box = doc.getElementById('ab-box');
  line.style.display = box.style.display = 'none';
  let el = e.target?.closest?.('[data-id]');
  if (drag.kind === 'node' && el && el.closest(`[data-id="${drag.id}"]`)) el = el.closest(`[data-id="${drag.id}"]`);
  const root = doc.getElementById('ab-root');
  const hit = el && locate(el.dataset.id);
  if (!hit) {
    // Fuera de cualquier bloque: al final de la página.
    const last = childEls(root).filter((c) => locate(c.dataset.id)?.where === 'page').pop();
    if (last) {
      const r = last.getBoundingClientRect();
      Object.assign(line.style, { display: 'block', left: r.left + 'px', top: r.bottom + doc.defaultView.scrollY - 2 + 'px', width: r.width + 'px', height: '4px' });
    }
    return { where: 'page', parentId: null, index: null };
  }
  const n = hit.node;
  const r = el.getBoundingClientRect();
  const sy = doc.defaultView.scrollY;
  const sx = doc.defaultView.scrollX;
  if (CONTAINERS.has(n.type) && (drag.kind !== 'node' || drag.id !== n.id)) {
    const edge = Math.min(10, r.height / 4);
    const kids = childEls(el);
    if (!kids.length || (e.clientY > r.top + edge && e.clientY < r.bottom - edge)) {
      const row = isRow(el);
      let index = kids.length;
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i].getBoundingClientRect();
        if (row ? e.clientX < k.left + k.width / 2 : e.clientY < k.top + k.height / 2) { index = i; break; }
      }
      Object.assign(box.style, { display: 'block', left: r.left + sx + 'px', top: r.top + sy + 'px', width: r.width + 'px', height: r.height + 'px' });
      if (kids.length) {
        const ref = kids[Math.min(index, kids.length - 1)].getBoundingClientRect();
        const at = index < kids.length;
        if (row) Object.assign(line.style, { display: 'block', left: (at ? ref.left : ref.right) + sx - 2 + 'px', top: ref.top + sy + 'px', width: '4px', height: ref.height + 'px' });
        else Object.assign(line.style, { display: 'block', left: ref.left + sx + 'px', top: (at ? ref.top : ref.bottom) + sy - 2 + 'px', width: ref.width + 'px', height: '4px' });
      }
      return { where: hit.where, parentId: n.id, index };
    }
  }
  const row = isRow(el.parentElement);
  const after = row ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
  if (row) Object.assign(line.style, { display: 'block', left: (after ? r.right : r.left) + sx - 2 + 'px', top: r.top + sy + 'px', width: '4px', height: r.height + 'px' });
  else Object.assign(line.style, { display: 'block', left: r.left + sx + 'px', top: (after ? r.bottom : r.top) + sy - 2 + 'px', width: r.width + 'px', height: '4px' });
  return { where: hit.where, parentId: hit.parent?.id ?? null, index: hit.index + (after ? 1 : 0) };
}

const RICH_TYPES = new Set(['heading', 'text']);

function startTextEdit(doc, el) {
  const hit = locate(el.dataset.id);
  if (!hit || !TEXT_TYPES.has(hit.node.type) || hit.node.props.bind) return false;
  const rich = RICH_TYPES.has(hit.node.type);
  editing = hit.node.id;
  el.contentEditable = rich ? 'true' : 'plaintext-only';
  el.draggable = false;
  el.focus();
  const sel = doc.getSelection();
  sel.selectAllChildren(el);
  const single = hit.node.type !== 'text';
  const tools = doc.getElementById('ab-tools');
  let paused = false; // mientras se pide la URL de un enlace, perder el foco no termina la edición
  const showTools = () => {
    if (!rich) return;
    const r = el.getBoundingClientRect();
    const v = doc.defaultView;
    Object.assign(tools.style, { display: 'flex', left: Math.max(4, r.left + v.scrollX) + 'px', top: Math.max(4, r.top + v.scrollY - 40) + 'px' });
  };
  const link = async () => {
    const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    if (!range || range.collapsed) return toast('Selecciona primero el texto que quieres enlazar', true);
    paused = true;
    const url = await ask('Dirección del enlace (p. ej. /contacto o https://…)', 'https://');
    paused = false;
    el.focus();
    sel.removeAllRanges();
    sel.addRange(range);
    if (url) doc.execCommand('createLink', false, url);
  };
  const cmd = (name) => (name === 'link' ? link() : doc.execCommand(name));
  const onTool = (e) => {
    const b = e.target.closest('button[data-cmd]');
    if (!b) return;
    e.preventDefault();
    cmd(b.dataset.cmd);
  };
  const finish = () => {
    if (paused) return;
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('blur', finish);
    el.removeEventListener('paste', onPaste);
    tools.removeEventListener('mousedown', onTool);
    tools.style.display = 'none';
    el.contentEditable = 'false';
    editing = null;
    const h = locate(el.dataset.id);
    if (!h) return set({});
    const text = el.innerText.replace(/\n$/, '');
    if (rich) {
      // Sólo se guarda HTML si hay formato; si no, el texto plano de siempre.
      const html = richHtml(el.innerHTML);
      const plain = !/<(strong|b|em|i|u|a)[\s>]/.test(html);
      const nextHtml = plain ? undefined : html;
      if (h.node.props.text !== text || h.node.props.html !== nextHtml) {
        return edit(() => { h.node.props.text = text; if (nextHtml) h.node.props.html = nextHtml; else delete h.node.props.html; }, { site: h.where !== 'page' });
      }
    } else if (h.node.props.text !== text) return edit(() => { h.node.props.text = text; }, { site: h.where !== 'page' });
    set({});
  };
  const onKey = (e) => {
    e.stopPropagation();
    const mod = e.metaKey || e.ctrlKey;
    if (rich && mod && e.key.toLowerCase() === 'k') { e.preventDefault(); link(); return; }
    if (rich && e.key === 'Enter' && (e.shiftKey || !single)) { e.preventDefault(); doc.execCommand('insertLineBreak'); return; }
    if (e.key === 'Escape' || (e.key === 'Enter' && single)) { e.preventDefault(); el.blur(); }
  };
  // Pegar siempre como texto plano: el formato se pone con la barra.
  const onPaste = (e) => { e.preventDefault(); doc.execCommand('insertText', false, e.clipboardData.getData('text/plain')); };
  el.addEventListener('keydown', onKey);
  el.addEventListener('blur', finish);
  el.addEventListener('paste', onPaste);
  tools.addEventListener('mousedown', onTool);
  showTools();
  return true;
}

function attach(doc) {
  doc.addEventListener('mousemove', (e) => {
    if (drag.kind) return;
    const el = e.target.closest?.('[data-id]');
    if (el && el.dataset.id !== S.selected) {
      const hit = locate(el.dataset.id);
      place(doc, 'ab-hover', el, hit ? labelOf(hit.node) : '');
    } else place(doc, 'ab-hover', null);
  });
  doc.addEventListener('mouseleave', () => place(doc, 'ab-hover', null));
  doc.addEventListener('click', (e) => {
    if (e.target.isContentEditable || e.target.closest?.('#ab-tools')) return;
    e.preventDefault();
    const el = e.target.closest?.('[data-id]');
    set({ selected: el ? el.dataset.id : null, menu: null });
  }, true);
  doc.addEventListener('submit', (e) => e.preventDefault(), true);
  // Clic derecho: selecciona el bloque y abre el menú de acciones (en la ventana del editor, fuera del lienzo).
  doc.addEventListener('contextmenu', (e) => {
    const el = e.target.closest?.('[data-id]');
    if (!el || el.isContentEditable) return;
    e.preventDefault();
    const frame = doc.defaultView.frameElement;
    const r = frame.getBoundingClientRect();
    const k = r.width / frame.offsetWidth || 1;
    set({ selected: el.dataset.id, menu: { x: r.left + e.clientX * k, y: r.top + e.clientY * k } });
  });
  doc.addEventListener('dblclick', (e) => {
    const el = e.target.closest?.('[data-id]');
    if (el && startTextEdit(doc, el)) e.preventDefault();
  });
  doc.addEventListener('keydown', handleKey);
  doc.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[data-id]');
    if (!el || el.isContentEditable) return;
    drag.kind = 'node';
    drag.id = el.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', 'node');
    place(doc, 'ab-hover', null);
  });
  doc.addEventListener('dragover', (e) => {
    if (!drag.kind) return;
    e.preventDefault();
    dropAt(doc, e);
  });
  doc.addEventListener('dragleave', (e) => {
    if (e.relatedTarget) return;
    doc.getElementById('ab-line').style.display = doc.getElementById('ab-box').style.display = 'none';
  });
  doc.addEventListener('drop', (e) => {
    if (!drag.kind) return;
    e.preventDefault();
    const target = dropAt(doc, e);
    doc.getElementById('ab-line').style.display = doc.getElementById('ab-box').style.display = 'none';
    if (drag.kind === 'block') addBlock(drag.id, target);
    else if (drag.kind === 'node' && drag.id) moveNode(drag.id, target);
    drag.kind = drag.id = null;
  });
  doc.addEventListener('dragend', () => { drag.kind = drag.id = null; });
  doc.defaultView.addEventListener('scroll', () => paintOverlays(doc));
  doc.defaultView.addEventListener('resize', () => paintOverlays(doc));
}

function paintOverlays(doc) {
  const sel = S.selected && doc.querySelector(`[data-id="${S.selected}"]`);
  const hit = sel && locate(S.selected);
  place(doc, 'ab-sel', sel, hit ? labelOf(hit.node) : '');
  doc.querySelectorAll('[draggable="true"]').forEach((x) => { if (x !== sel) x.removeAttribute('draggable'); });
  if (sel && !sel.isContentEditable) sel.draggable = true;
}

// ---------- escenas 3D y vista previa de animaciones ----------

let liveDoc = null;
const KEYFRAMES = {
  fade: 'none', 'fade-up': 'translateY(40px)', 'fade-down': 'translateY(-40px)', 'fade-left': 'translateX(-60px)', 'fade-right': 'translateX(60px)', zoom: 'scale(.85)',
};
export async function previewAnim(n) {
  const el = liveDoc?.querySelector(`[data-id="${n.id}"]`);
  const a = n.anim;
  if (!el || !a?.type) return;
  if (KEYFRAMES[a.type]) {
    el.animate([{ opacity: 0, transform: KEYFRAMES[a.type] }, { opacity: 1, transform: 'none' }], { duration: (Number(a.duration) || 0.7) * 1000, delay: (Number(a.delay) || 0) * 1000, easing: 'ease', fill: 'backwards' });
    return;
  }
}

// Entradas de las colecciones que usa el lienzo (listas de entradas y plantillas de entradas).
const collections = {};
const loading = new Set();
// Campos de una colección (unión de las claves de sus entradas); vacío mientras carga.
export function fieldsOf(name) {
  needCollection(name);
  return [...new Set((collections[name] || []).flatMap((e) => Object.keys(e.data || {})))];
}
const pick = (keys, names) => names.find((n) => keys.includes(n)) || '';
export const guessFields = (keys) => ({
  title: pick(keys, ['title', 'name', 'titulo']) || keys[0] || 'title',
  date: pick(keys, ['pubDate', 'date', 'publishDate', 'published', 'fecha']),
  image: pick(keys, ['heroImage', 'image', 'cover', 'thumbnail', 'imagen']),
  excerpt: pick(keys, ['description', 'excerpt', 'summary', 'resumen']),
  tags: pick(keys, ['tags', 'etiquetas', 'categories', 'categorias']),
});
export function needCollection(name) {
  if (!name || collections[name] || loading.has(name)) return;
  loading.add(name);
  api('content/entries', { collection: name })
    .then((list) => { collections[name] = list; })
    .catch(() => { collections[name] = []; })
    .finally(() => { loading.delete(name); set({}); });
}

let lastHtml = '';
function paint(doc) {
  if (!doc?.getElementById('ab-root')) return;
  liveDoc = doc;
  for (const [, list] of trees()) walk(list, (n) => { if (n.type === 'posts') needCollection(n.props.collection); });
  const entryCol = S.page?.entry?.collection;
  if (entryCol) needCollection(entryCol);
  const sample = entryCol ? (collections[entryCol]?.[0] || { data: {} }) : undefined;
  const ctx = { mode: 'canvas', site: S.site, pages: S.pages, collections, lang: S.page?.lang || S.site?.lang || 'es', alternates: alternatesOf(S.page, S.pages, S.site), entry: sample };
  const ts = trees();
  const body = ts.map(([, list]) => renderList(list, ctx)).join('\n');
  doc.getElementById('ab-theme').textContent = themeCss(S.site?.theme);
  const fonts = googleFontsHref(S.site?.theme || {});
  const link = doc.getElementById('ab-fonts');
  if (fonts && link.getAttribute('href') !== fonts) link.setAttribute('href', fonts);
  doc.getElementById('ab-css').textContent = ts.map(([, list]) => cssFor(list, S.site)).join('\n');
  const raw = (S.page?.rawStyles || []).join('\n');
  const rawEl = doc.getElementById('ab-raw');
  if (rawEl.innerHTML !== raw) rawEl.innerHTML = raw;
  if (!editing && body !== lastHtml) {
    lastHtml = body;
    const root = doc.getElementById('ab-root');
    root.innerHTML = body;
    root.querySelectorAll('[data-id]').forEach((el) => {
      const n = locate(el.dataset.id)?.node;
      if (n && CONTAINERS.has(n.type) && n.type !== 'component' && !n.children?.length) el.classList.add('ab-empty');
    });
  }
  paintOverlays(doc);
}

export function Canvas() {
  const s = useStore();
  const frame = useRef(null);
  const wrap = useRef(null);
  const [avail, setAvail] = useState(1000);
  const bp = BREAKPOINTS.find((b) => b.id === s.bp);

  useLayoutEffect(() => {
    const f = frame.current;
    lastHtml = '';
    f.srcdoc = BASE;
    const onLoad = () => { attach(f.contentDocument); lastHtml = ''; paint(f.contentDocument); };
    f.addEventListener('load', onLoad);
    const ro = new ResizeObserver(([e]) => setAvail(e.contentRect.width));
    ro.observe(wrap.current);
    return () => { f.removeEventListener('load', onLoad); ro.disconnect(); };
  }, [s.page?.id]);

  useLayoutEffect(() => { paint(frame.current?.contentDocument); });

  const scale = Math.min(1, (avail - 32) / bp.width);
  return html`
    <div class="canvas-wrap" ref=${wrap}>
      <div class="canvas-size" style=${{ width: bp.width * scale + 'px', height: `calc((100% - 24px))` }}>
        <iframe ref=${frame} class="canvas" title="Lienzo"
          style=${{ width: bp.width + 'px', height: `calc(100% / ${scale})`, transform: `scale(${scale})` }}></iframe>
      </div>
    </div>`;
}
