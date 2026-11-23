// Paneles de la izquierda: Añadir, Capas, Páginas y Tema.
import { useLayoutEffect, useState } from 'preact/hooks';
import { CONTAINERS } from '/shared/model.mjs';
import { FONTS } from '/shared/render.mjs';
import { S, useStore, set, edit, locate, trees, openPage, refreshPages, save, reloadFromDisk } from './state.js';
import { addBlock, moveNode, removeNode, duplicateNode, wrapNode, copyNode, pasteNode, hasClipboard, makeGlobal, deleteGlobal, savedSections, loadSections, saveSection, deleteSection } from './actions.js';
import { drag, labelOf, guessFields } from './canvas.js';
import { html, api, attempt, toast, ask, fileToDataUrl } from './lib.js';

let catalog = null;
export const loadCatalog = async () => (catalog ||= await api('catalog'));

// ---------- Añadir ----------

function GlobalsList({ q }) {
  const s = useStore();
  const list = Object.entries(s.site.globals || {}).filter(([, g]) => !q || g.name.toLowerCase().includes(q.toLowerCase()));
  return html`
    <h4 class="group">Bloques globales</h4>
    ${list.length ? html`<ul class="list">
      ${list.map(([ref, g]) => html`
        <li key=${ref} draggable="true" title="Arrastra al lienzo o haz clic para añadir"
          onDragStart=${(e) => { drag.kind = 'block'; drag.id = 'global:' + ref; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', ref); }}
          onDragEnd=${() => { drag.kind = drag.id = null; }}
          onClick=${() => addBlock('global:' + ref)}>
          <span aria-hidden="true">◆</span><span class="grow">${g.name}</span>
          <button class="ghost small" title="Eliminar del sitio" aria-label=${'Eliminar ' + g.name} onClick=${(e) => { e.stopPropagation(); deleteGlobal(ref); }}>✕</button>
        </li>`)}
    </ul>` : html`<p class="hint">Selecciona cualquier bloque o sección y pulsa «Hacer global» en Capas. Después podrás ponerlo en varias páginas: lo que cambies se aplica en todas.</p>`}`;
}

function SavedList({ q }) {
  useStore();
  useLayoutEffect(() => { loadSections().catch(() => {}); }, []);
  const list = savedSections.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  return html`
    <h4 class="group">Mis secciones</h4>
    ${list.length ? html`<ul class="list">
      ${list.map((x) => html`
        <li key=${x.id} draggable="true" title="Arrastra al lienzo o haz clic para añadir una copia"
          onDragStart=${(e) => { drag.kind = 'block'; drag.id = 'saved:' + x.id; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', x.id); }}
          onDragEnd=${() => { drag.kind = drag.id = null; }}
          onClick=${() => addBlock('saved:' + x.id)}>
          <span aria-hidden="true">▣</span><span class="grow">${x.name}</span>
          <button class="ghost small" title="Borrar de mis secciones" aria-label=${'Borrar ' + x.name} onClick=${(e) => { e.stopPropagation(); if (confirm(`¿Borrar «${x.name}» de tus secciones?`)) attempt(() => deleteSection(x.id)); }}>✕</button>
        </li>`)}
    </ul>` : html`<p class="hint">Clic derecho en un bloque del lienzo → «Guardar como sección». Queda aquí, en todos tus proyectos.</p>`}`;
}

export function AddPanel() {
  const [cat, setCat] = useState(catalog);
  const [q, setQ] = useState('');
  useLayoutEffect(() => { loadCatalog().then(setCat); }, []);
  if (!cat) return null;
  const groups = {};
  for (const b of cat.blocks) if (!q || b.label.toLowerCase().includes(q.toLowerCase())) (groups[b.group] ||= []).push(b);
  return html`
    <div class="panel-body">
      <input class="search" placeholder="Buscar bloque…" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Buscar bloque" />
      <p class="hint">Arrastra un bloque al lienzo, o haz clic para añadirlo tras la selección.</p>
      <${GlobalsList} q=${q} />
      <${SavedList} q=${q} />
      ${Object.entries(groups).map(([g, list]) => html`
        <h4 class="group">${g}</h4>
        <div class=${'blocks' + (g === 'Secciones' ? ' wide' : '')}>
          ${list.map((b) => html`
            <button class="block" draggable="true" title=${b.label}
              onDragStart=${(e) => { drag.kind = 'block'; drag.id = b.id; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', b.id); }}
              onDragEnd=${() => { drag.kind = drag.id = null; }}
              onClick=${() => addBlock(b.id)}>
              <span class="block-icon" aria-hidden="true">${b.icon}</span><span>${b.label}</span>
            </button>`)}
        </div>`)}
    </div>`;
}

// ---------- Capas ----------

function LayerRow({ n, depth, where }) {
  const s = useStore();
  const [open, setOpen] = useState(depth < 2);
  const [over, setOver] = useState(null);
  const kids = n.children || [];
  const container = CONTAINERS.has(n.type);
  const zone = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    return container && y > 0.25 && y < 0.75 ? 'in' : y < 0.5 ? 'before' : 'after';
  };
  const target = (z) => {
    const hit = locate(n.id);
    if (z === 'in') return { where, parentId: n.id, index: null };
    return { where, parentId: hit.parent?.id ?? null, index: hit.index + (z === 'after' ? 1 : 0) };
  };
  return html`
    <li>
      <div class=${'layer' + (s.selected === n.id ? ' active' : '') + (over ? ' drop-' + over : '')}
        style=${{ paddingLeft: 8 + depth * 14 + 'px' }}
        draggable="true"
        onDragStart=${(e) => { e.stopPropagation(); drag.kind = 'node'; drag.id = n.id; e.dataTransfer.setData('text/plain', n.id); }}
        onDragEnd=${() => { drag.kind = drag.id = null; }}
        onDragOver=${(e) => { if (!drag.kind || drag.id === n.id) return; e.preventDefault(); setOver(zone(e)); }}
        onDragLeave=${() => setOver(null)}
        onDrop=${(e) => {
          e.preventDefault(); e.stopPropagation(); setOver(null);
          const t = target(zone(e));
          if (drag.kind === 'block') addBlock(drag.id, t); else if (drag.id) moveNode(drag.id, t);
          drag.kind = drag.id = null;
        }}
        onClick=${() => set({ selected: n.id })}>
        <button class="twist" aria-label=${open ? 'Contraer' : 'Expandir'} style=${{ visibility: kids.length ? 'visible' : 'hidden' }}
          onClick=${(e) => { e.stopPropagation(); setOpen(!open); }}>${open ? '▾' : '▸'}</button>
        <span class="layer-name">${labelOf(n)}</span>
        ${n.type === 'rawtext' || n.type === 'heading' || n.type === 'text' ? html`<span class="layer-sub">${(n.props.text || '').slice(0, 24)}</span>` : null}
      </div>
      ${open && kids.length ? html`<ul>${kids.map((k) => html`<${LayerRow} key=${k.id} n=${k} depth=${depth + 1} where=${where} />`)}</ul>` : null}
    </li>`;
}

export function LayersPanel() {
  const s = useStore();
  const names = { header: 'Cabecera (global)', page: 'Página', footer: 'Pie (global)' };
  const sel = s.selected && locate(s.selected);
  return html`
    <div class="panel-body">
      <div class="layer-actions">
        ${sel ? html`
          <button class="ghost" title="Copiar para pegar en esta u otra página (⌘C)" onClick=${() => copyNode()}>Copiar</button>
          <button class="ghost" title="Duplicar (⌘D)" onClick=${() => duplicateNode()}>Duplicar</button>
          <button class="ghost" title="Envolver en un contenedor" onClick=${() => wrapNode()}>Envolver</button>
          <button class="ghost" title="Guardar en Mis secciones, para usarla en cualquier proyecto" onClick=${() => saveSection()}>Guardar sección</button>
          ${!sel.where.startsWith('g:') && sel.node.type !== 'global' ? html`<button class="ghost" title="Convertir en bloque global, reutilizable en varias páginas" onClick=${() => makeGlobal()}>Hacer global</button>` : null}
          <button class="ghost danger" title="Borrar (⌫)" onClick=${() => removeNode()}>Borrar</button>` : null}
        ${hasClipboard() ? html`<button class="ghost" title="Pegar tras la selección, o al final de la página (⌘V)" onClick=${pasteNode}>Pegar</button>` : null}
      </div>
      ${trees().map(([where, list]) => html`
        <h4 class="group">${where.startsWith('g:') ? `◆ Global: ${s.site.globals[where.slice(2)].name}` : names[where]}</h4>
        <ul class="layers"
          onDragOver=${(e) => { if (drag.kind && !list.length) e.preventDefault(); }}
          onDrop=${(e) => { if (list.length) return; e.preventDefault(); const t = { where, parentId: null, index: null }; if (drag.kind === 'block') addBlock(drag.id, t); else if (drag.id) moveNode(drag.id, t); drag.kind = drag.id = null; }}>
          ${list.length ? list.map((n) => html`<${LayerRow} key=${n.id} n=${n} depth=${0} where=${where} />`) : html`<li class="muted small pad">Vacío: arrastra un bloque aquí.</li>`}
        </ul>`)}
    </div>`;
}

// ---------- Páginas ----------

let pageDrag = null;

export function PagesPanel() {
  const s = useStore();
  const [cat, setCat] = useState(catalog);
  const [form, setForm] = useState(null);
  const [over, setOver] = useState(null);
  useLayoutEffect(() => { loadCatalog().then(setCat); }, []);
  // El orden se guarda en el sitio (site.pageOrder): lo usa el menú automático. Se puede deshacer.
  const reorder = (from, to) => {
    if (from < 0 || to < 0 || to >= s.pages.length || from === to) return;
    const ids = s.pages.map((p) => p.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    edit(() => { s.site.pageOrder = ids; }, { site: true });
    s.pages = ids.map((id) => s.pages.find((p) => p.id === id));
  };
  const create = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    attempt(async () => {
      await save();
      const p = await api('bpage/create', f);
      await refreshPages();
      await openPage(p.id);
      setForm(null);
    });
  };
  return html`
    <div class="panel-body">
      <ul class="list">
        ${s.pages.map((p, i) => html`
          <li key=${p.id} class=${(s.page?.id === p.id ? 'active' : '') + (over?.id === p.id ? ' drop-' + over.z : '')}
            draggable="true" title="Arrastra para cambiar el orden del menú"
            onDragStart=${(e) => { pageDrag = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); }}
            onDragEnd=${() => { pageDrag = null; setOver(null); }}
            onDragOver=${(e) => { if (!pageDrag || pageDrag === p.id) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setOver({ id: p.id, z: e.clientY < r.top + r.height / 2 ? 'before' : 'after' }); }}
            onDragLeave=${() => setOver(null)}
            onDrop=${(e) => { e.preventDefault(); const from = s.pages.findIndex((x) => x.id === pageDrag); let to = i + (over?.z === 'after' ? 1 : 0); if (from < to) to--; reorder(from, to); pageDrag = null; setOver(null); }}
            onClick=${() => attempt(() => openPage(p.id))}>
            <span class="drag-handle" aria-hidden="true">⠿</span>
            <span class="grow">${p.title}</span><span class="muted small">${p.entry ? p.route.replace(/\/$/, '') + '/…' : p.route}${p.draft ? ' · borrador' : ''}</span>
            <span class="order-btns">
              <button class="ghost small" title="Subir en el menú" aria-label=${'Subir ' + p.title} disabled=${i === 0} onClick=${(e) => { e.stopPropagation(); reorder(i, i - 1); }}>↑</button>
              <button class="ghost small" title="Bajar en el menú" aria-label=${'Bajar ' + p.title} disabled=${i === s.pages.length - 1} onClick=${(e) => { e.stopPropagation(); reorder(i, i + 1); }}>↓</button>
            </span>
          </li>`)}
      </ul>
      <p class="hint">Cada página es una plantilla de HubSpot con sus secciones como módulos arrastrables. El menú del sitio se configura en HubSpot (Ajustes → Contenido → Menús).</p>
      ${form === true ? html`
        <form class="stack card" onSubmit=${create}>
          <label>Título<input name="title" required autofocus /></label>
          <label>URL<input name="route" required placeholder="contacto" /></label>
          <label>Diseño de inicio
            <select name="template">${cat?.templates.map((t) => html`<option value=${t.id}>${t.label}</option>`)}</select>
          </label>
          <div class="row"><button>Crear página</button><button type="button" class="secondary" onClick=${() => setForm(null)}>Cancelar</button></div>
        </form>` : form === null ? html`<button class="full" onClick=${() => setForm(true)}>+ Nueva página</button>` : null}
    </div>`;
}

// ---------- Tema ----------

const COLOR_NAMES = { primary: 'Principal', secondary: 'Secundario', text: 'Texto', muted: 'Texto suave', background: 'Fondo', surface: 'Superficie' };

export function ThemePanel() {
  const s = useStore();
  const t = s.site.theme;
  const upd = (fn, key) => edit(fn, { site: true, key });
  return html`
    <div class="panel-body stack">
      <label>Nombre del sitio<input value=${s.site.name || ''} onInput=${(e) => upd(() => { s.site.name = e.target.value; }, 'site-name')} /></label>
      <h4 class="group">Colores</h4>
      ${Object.keys(COLOR_NAMES).map((k) => html`
        <label class="color-row">${COLOR_NAMES[k]}
          <span class="pick"><input type="color" value=${t.colors[k]} onInput=${(e) => upd(() => { t.colors[k] = e.target.value; }, 'c-' + k)} aria-label=${COLOR_NAMES[k]} />
          <input value=${t.colors[k]} onChange=${(e) => upd(() => { t.colors[k] = e.target.value; })} aria-label=${COLOR_NAMES[k] + ' (código)'} /></span>
        </label>`)}
      <h4 class="group">Tipografía</h4>
      ${[['heading', 'Títulos'], ['body', 'Texto']].map(([k, l]) => html`
        <label>${l}<select value=${t.fonts[k]} onChange=${(e) => upd(() => { t.fonts[k] = e.target.value; })}>
          ${FONTS.map((f) => html`<option value=${f}>${f}</option>`)}</select></label>`)}
      <h4 class="group">Forma</h4>
      <label>Redondeo<input value=${t.radius} onChange=${(e) => upd(() => { t.radius = e.target.value; })} /></label>
      <label>Ancho máximo del contenido<input value=${t.maxWidth} onChange=${(e) => upd(() => { t.maxWidth = e.target.value; })} /></label>
      <label>Idioma (código)<input value=${s.site.lang || 'es'} onChange=${(e) => upd(() => { s.site.lang = e.target.value; })} /></label>
    </div>`;
}

// ---------- Medios ----------

const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
export function MediaPanel() {
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const load = () => api('media').then(setList).catch((e) => toast(e.message, true));
  useLayoutEffect(() => { load(); }, []);
  const upload = (e) => attempt(async () => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const f of files) await api('upload', { name: f.name, data: await fileToDataUrl(f) });
    toast(files.length === 1 ? 'Archivo subido' : `${files.length} archivos subidos`);
    load();
  });
  const setAlt = (m, alt) => attempt(async () => { await api('media/alt', { src: m.src, alt }); m.alt = alt; });
  const del = (m) => {
    const warn = m.uses ? `\n\nSe usa ${m.uses} ${m.uses === 1 ? 'vez' : 'veces'} en el sitio: esos bloques se quedarán sin imagen.` : '';
    if (!confirm(`¿Borrar ${m.name}? No se puede deshacer.${warn}`)) return;
    attempt(async () => { await api('media/delete', { src: m.src }); load(); });
  };
  const pending = (list || []).filter((m) => m.optimizable && !m.optimized);
  const optimize = (items) => attempt(async () => {
    let saved = 0;
    await save(); // las referencias se cambian en disco: lo pendiente se guarda antes
    toast(`Optimizando ${items.length} imagen(es)…`);
    for (const m of items) { const r = await api('media/optimize', { src: m.src }); saved += r.before - r.after; }
    toast(`Listo: ${saved > 0 ? kb(saved) + ' menos' : 'imágenes convertidas'}. Las referencias del sitio se han actualizado.`);
    await reloadFromDisk();
    load();
  });
  const shown = (list || []).filter((m) => !q || (m.name + ' ' + m.alt).toLowerCase().includes(q.toLowerCase()));
  return html`
    <div class="panel-body">
      <label class="button full">Subir imágenes o modelos…<input type="file" multiple accept="image/*,.glb,.gltf" hidden onChange=${upload} /></label>
      ${pending.length ? html`<button class="full secondary" onClick=${() => optimize(pending)}>Optimizar ${pending.length} imagen(es) sin optimizar</button>` : null}
      <input class="search" type="search" placeholder="Buscar…" value=${q} onInput=${(e) => setQ(e.target.value)} />
      ${list && !list.length ? html`<p class="hint">Aún no hay archivos. Lo que subas va a public/uploads.</p>` : null}
      <p class="hint">El texto alternativo se usa al elegir la imagen desde la Biblioteca en un bloque Imagen.</p>
      <ul class="media">
        ${shown.map((m) => html`
          <li key=${m.src}>
            ${m.model ? html`<div class="media-thumb">◈ 3D</div>` : html`<img class="media-thumb" src=${m.src} alt="" loading="lazy" />`}
            <div class="stack-s grow">
              <span class="small media-name" title=${m.name}>${m.name}</span>
              <span class="small muted">${kb(m.size)}${m.width ? ` · ${m.width}px` : ''} · ${m.uses ? `usada ${m.uses}×` : 'sin usar'}${m.optimized ? ' · optimizada' : ''}</span>
              ${m.model ? null : html`<input class="small" value=${m.alt} placeholder="Texto alternativo" aria-label=${'Texto alternativo de ' + m.name} onChange=${(e) => setAlt(m, e.target.value.trim())} />`}
              <div class="row">
                <button class="ghost small" onClick=${() => { navigator.clipboard?.writeText(m.src); toast('Ruta copiada: ' + m.src); }}>Copiar ruta</button>
                ${m.optimizable && !m.optimized ? html`<button class="ghost small" title="Convertir a WebP y crear tamaños para móvil y tablet" onClick=${() => optimize([m])}>Optimizar</button>` : null}
                <button class="ghost small danger" onClick=${() => del(m)}>Borrar</button>
              </div>
            </div>
          </li>`)}
      </ul>
    </div>`;
}

