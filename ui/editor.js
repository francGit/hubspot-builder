// Editor: barra superior, paneles y lienzo. También el panel «Sitio» (revisión y subida a HubSpot).
import { useLayoutEffect, useState } from 'preact/hooks';
import { BREAKPOINTS } from '/shared/model.mjs';
import { S, useStore, set, edit, save, undo, redo, canUndo, canRedo, refreshPages, openPage, reloadFromDisk } from './state.js';
import { handleKey } from './actions.js';
import { Canvas } from './canvas.js';
import { AddPanel, LayersPanel, PagesPanel, ThemePanel, MediaPanel } from './left.js';
import { RightPanel, ImagePicker } from './right.js';
import { ContextMenu } from './contextmenu.js';
import { goProjects } from './projects.js';
import { html, api, attempt, toast, ask } from './lib.js';

// ---------- arranque del proyecto ----------

export async function loadProject() {
  const reg = await api('projects');
  if (!reg.current) return goProjects();
  const { hasBuilder, site } = await api('site');
  set({ screen: 'editor', project: reg.current, hasBuilder, site, page: null, selected: null });
  if (hasBuilder) {
    await refreshPages();
    if (S.pages[0]) await openPage(S.pages[0].id);
  }
}

function Onboarding() {
  const [busy, setBusy] = useState(false);
  const init = (importExisting) => attempt(async () => {
    setBusy(true);
    try {
      const r = await api('site/init', { importExisting, template: 'blank' });
      if (r.failed?.length) toast(`No se pudieron importar: ${r.failed.map((f) => f.file).join(', ')}`, true);
      await loadProject();
    } finally { setBusy(false); }
  });
  return html`
    <div class="onboard card stack">
      <h2>Activa el constructor visual</h2>
      <p>Este proyecto aún no usa bloques. Elige cómo empezar (se guarda una copia de todo lo que se sustituya en <code>.builder/backup</code>):</p>
      <button disabled=${busy} onClick=${() => init(true)}>Importar las páginas existentes</button>
      <p class="hint">Convierte cada página de <code>src/pages</code> en bloques editables. Las partes con lógica o componentes se conservan como bloques de código.</p>
      <button class="secondary" disabled=${busy} onClick=${() => init(false)}>Empezar desde cero</button>
      <p class="hint">Crea un sitio en blanco con cabecera, pie y una página de inicio vacía (sustituye la portada actual).</p>
      <button class="ghost" onClick=${goProjects}>← Volver a proyectos</button>
    </div>`;
}

// ---------- panel Sitio: contenido y publicación ----------

function Modal({ title, children, onClose, onSave, wide }) {
  return html`
    <div class="modal-back" onClick=${(e) => e.target === e.currentTarget && onClose()}>
      <div class=${'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label=${title}>
        <header><strong>${title}</strong><button class="ghost" aria-label="Cerrar" onClick=${onClose}>✕</button></header>
        <div class="modal-body">${children}</div>
        ${onSave ? html`<footer><button class="secondary" onClick=${onClose}>Cancelar</button><button onClick=${onSave}>Guardar</button></footer>` : null}
      </div>
    </div>`;
}

const LEVEL = { error: ['Error', 'bad'], warn: ['Aviso', 'warn'], info: ['Consejo', 'muted'] };
function AuditPanel() {
  const [list, setList] = useState(null);
  const run = () => attempt(async () => { await save(); setList(await api('audit')); });
  const go = (r) => attempt(async () => {
    if (r.page && r.page !== S.page?.id) await openPage(r.page);
    if (r.area === 'media') return set({ leftTab: 'media' });
    if (r.area === 'seo' || r.area === 'theme') return set({ leftTab: r.area === 'theme' ? 'theme' : 'site' });
    set(r.node ? { selected: r.node, rightTab: /contraste/.test(r.msg) ? 'style' : 'content' } : { selected: null });
  });
  const counts = (list || []).reduce((a, r) => ({ ...a, [r.level]: (a[r.level] || 0) + 1 }), {});
  return html`
    <h4 class="group">Revisar antes de publicar</h4>
    <button class="secondary" onClick=${run}>${list ? 'Revisar otra vez' : 'Revisar el sitio'}</button>
    ${list && !list.length ? html`<p class="small">✓ No se ha encontrado ningún problema.</p>` : null}
    ${list?.length ? html`<p class="small">${['error', 'warn', 'info'].filter((l) => counts[l]).map((l) => `${counts[l]} ${LEVEL[l][0].toLowerCase()}${counts[l] > 1 ? (l === 'error' ? 'es' : 's') : ''}`).join(' · ')}</p>
      <ul class="list audit">${list.map((r) => html`
        <li><span class="grow small"><strong class=${LEVEL[r.level][1]}>${LEVEL[r.level][0]}</strong> ${r.route ? html`<code>${r.route}</code> ` : r.area === 'header' ? 'Cabecera: ' : r.area === 'footer' ? 'Pie: ' : ''}${r.msg}</span>
          ${r.area !== 'header' && r.area !== 'footer' || r.node ? html`<button class="ghost small" onClick=${() => go(r)}>Ir</button>` : null}</li>`)}</ul>` : null}`;
}

// Convertir el sitio en app: Mac y Windows con Electron, iOS y Android con Capacitor.
function HubspotPanel({ busy, run, setLog }) {
  const s = useStore();
  const [info, setInfo] = useState(null);
  const [login, setLogin] = useState(null);
  useLayoutEffect(() => { api('hubspot').then(setInfo).catch(() => {}); }, []);
  const def = (s.site.name || 'mi-tema').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const name = s.site.hubspot?.name || def;
  const upd = (v, k = 'name') => edit(() => { s.site.hubspot = { ...(s.site.hubspot || {}), [k]: v || undefined }; }, { site: true });
  const go = () => run('upload', async () => {
    await save();
    setLogin(null);
    toast('Subiendo el tema a HubSpot…');
    const r = await api('hubspot/upload', {});
    setLog(r.log || '');
    if (r.needsLogin) { setLogin(r.login); return; }
    toast(r.ok ? `Tema subido a «${r.dest}»` : r.note || 'No se pudo subir: revisa el registro', !r.ok);
  });
  const shown = login || (info && !info.account ? info.login : null);
  return html`
    <h4 class="group">Subir a HubSpot</h4>
    <label>Carpeta del tema en HubSpot<input value=${name} onChange=${(e) => upd(e.target.value.trim().replace(/[^\w-]+/g, '-'))} /></label>
    <label>Cuenta de HubSpot<input value=${s.site.hubspot?.account || ''} placeholder="La predeterminada de la CLI" onChange=${(e) => upd(e.target.value.trim(), 'account')} /></label>
    <button disabled=${!!busy} onClick=${go}>${busy === 'upload' ? 'Subiendo…' : 'Subir el tema'}</button>
    ${shown ? html`<div class="card stack-s">
      <strong class="small">Conecta tu cuenta de HubSpot (sólo la primera vez)</strong>
      <p class="hint">Abre Terminal, pega esto y sigue los pasos: te pedirá una clave de acceso personal que se crea en HubSpot (Configuración → Integraciones → Clave de acceso personal). Después vuelve a pulsar «Subir el tema».</p>
      <div class="row"><code class="grow">${shown}</code><button class="secondary small" onClick=${() => { navigator.clipboard?.writeText(shown); toast('Copiado'); }}>Copiar</button></div>
    </div>` : html`<p class="hint">En HubSpot: Contenido → Páginas web → Crear → elige una plantilla del tema. Las secciones son módulos que marketing puede editar, mover, quitar y añadir.</p>`}`;
}

function SitePanel() {
  const [git, setGit] = useState(null);
  const [log, setLog] = useState('');
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState('Actualización del tema');
  const loadGit = () => api('git').then(setGit).catch(() => {});
  useLayoutEffect(() => { loadGit(); }, []);
  const run = (kind, fn) => attempt(async () => { setBusy(kind); try { await fn(); } finally { setBusy(null); } });

  return html`
    <div class="panel-body stack">
      <${AuditPanel} />
      <button class="secondary" disabled=${!!busy} onClick=${() => run('build', async () => { await save(); const r = await api('build', {}); setLog(r.log); toast(r.ok ? 'El tema no tiene errores' : 'El tema tiene errores: revisa el registro', !r.ok); })}>${busy === 'build' ? 'Revisando…' : 'Revisar el tema'}</button>
      <${HubspotPanel} busy=${busy} run=${run} setLog=${setLog} />

      <h4 class="group">Guardar versión (git)</h4>
      ${git ? (git.repo
        ? html`<p class="small">Rama <code>${git.branch}</code> · ${git.changes.length} cambio(s) sin guardar${git.remote ? html`<br /><span class="muted">Remoto: ${git.remote}</span>` : null}</p>`
        : html`<p class="hint">El proyecto aún no usa git. «Guardar versión» lo inicializa.</p>`) : null}
      <label>Mensaje<input value=${msg} onInput=${(e) => setMsg(e.target.value)} /></label>
      <button class="secondary" disabled=${!!busy} onClick=${() => run('pub', async () => { await save(); const r = await api('git/publish', { message: msg }); setLog(r.log || ''); toast(r.pushed ? 'Versión guardada y enviada al remoto' : r.note || 'Versión guardada'); loadGit(); })}>${busy === 'pub' ? 'Guardando…' : 'Guardar versión'}</button>
      ${log ? html`<pre class="log">${log}</pre>` : null}
    </div>`;
}

// ---------- barra superior ----------

function TopBar() {
  const s = useStore();
  const status = { saved: 'Guardado', saving: 'Guardando…', error: 'Error al guardar' }[s.status];
  return html`
    <header class="topbar">
      <button class="ghost" title="Proyectos" onClick=${async () => { await save(); await api('projects/close', {}); goProjects(); }}>←</button>
      <strong class="project">${s.project?.split('/').pop()}</strong>
      ${s.page ? html`<select class="page-select" value=${s.page.id} aria-label="Página" onChange=${(e) => attempt(() => openPage(e.target.value))}>
        ${s.pages.map((p) => html`<option value=${p.id}>${p.title} (${p.route})</option>`)}</select>` : null}
      <span class="spacer"></span>
      <button class="ghost" title="Deshacer (⌘Z)" disabled=${!canUndo()} onClick=${undo}>↶</button>
      <button class="ghost" title="Rehacer (⇧⌘Z)" disabled=${!canRedo()} onClick=${redo}>↷</button>
      <div class="seg" role="group" aria-label="Tamaño de pantalla">
        ${BREAKPOINTS.map((b) => html`<button class=${s.bp === b.id ? 'on' : ''} aria-pressed=${s.bp === b.id} title=${`${b.label} · ${b.width}px`} onClick=${() => set({ bp: b.id })}>${b.label}</button>`)}
      </div>
      <span class="spacer"></span>
      <span class=${'status ' + s.status}>${status}</span>
      <button onClick=${() => set({ leftTab: 'site' })}>Subir a HubSpot</button>
    </header>`;
}

const TABS = [['add', 'Añadir'], ['layers', 'Capas'], ['pages', 'Páginas'], ['media', 'Medios'], ['theme', 'Tema'], ['site', 'Sitio']];

export function Editor() {
  const s = useStore();
  useLayoutEffect(() => {
    window.addEventListener('keydown', handleKey);
    const leave = (e) => { if (S.status === 'saving') { save(); e.preventDefault(); } };
    window.addEventListener('beforeunload', leave);
    const focus = () => attempt(reloadFromDisk);
    window.addEventListener('focus', focus);
    return () => { window.removeEventListener('keydown', handleKey); window.removeEventListener('beforeunload', leave); window.removeEventListener('focus', focus); };
  }, []);
  if (!s.hasBuilder) return html`<${Onboarding} />`;
  if (!s.page && !s.pages.length) return html`
    <div class="onboard card stack">
      <h2>El sitio no tiene páginas</h2>
      <p class="hint">Crea una. Para la portada usa la URL «/».</p>
      <${PagesPanel} />
    </div>`;
  if (!s.page) return html`<div class="center muted">Cargando…</div>`;
  const Left = { add: AddPanel, layers: LayersPanel, pages: PagesPanel, media: MediaPanel, theme: ThemePanel, site: SitePanel }[s.leftTab];
  return html`
    <div class="editor">
      <${TopBar} />
      <aside class="left">
        <nav class="tabs">${TABS.map(([id, l]) => html`<button class=${s.leftTab === id ? 'active' : ''} onClick=${() => set({ leftTab: id })}>${l}</button>`)}</nav>
        <${Left} />
      </aside>
      <main class="stage"><${Canvas} /></main>
      <${RightPanel} />
      <${ContextMenu} />
    </div>`;
}
