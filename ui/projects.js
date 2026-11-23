// Pantalla de proyectos: recientes, abrir carpeta, crear desde cero o plantilla, clonar.
import { useLayoutEffect, useState } from 'preact/hooks';
import { html, api, attempt, toast } from './lib.js';
import { set } from './state.js';
import { SITE_TEMPLATES, header, footer } from '/shared/blocks.mjs';
import { renderList, cssFor, themeCss, googleFontsHref, DEFAULT_THEME } from '/shared/render.mjs';

// Vista previa de la portada de una plantilla de sitio, a escala, en un iframe aislado.
function SitePreview({ id }) {
  const t = SITE_TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  const theme = { ...DEFAULT_THEME, colors: { ...DEFAULT_THEME.colors, ...t.theme.colors }, fonts: { ...DEFAULT_THEME.fonts, ...t.theme.fonts } };
  const site = { name: t.label, lang: 'es', theme, header: [header()], footer: [footer()] };
  site.header[0].children[0].children[0].props.text = t.label;
  const pages = t.pages.map((p, i) => ({ id: 'p' + i, route: p.route, title: p.title }));
  const trees = [site.header, t.pages.find((p) => p.route === '/').make(), site.footer];
  const ctx = { mode: 'canvas', site, pages, lang: 'es', alternates: [] };
  const doc = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${googleFontsHref(theme)}"><style>${themeCss(theme)}${trees.map((l) => cssFor(l, site)).join('\n')}body{margin:0;pointer-events:none}</style></head><body>${trees.map((l) => renderList(l, ctx)).join('\n')}</body></html>`;
  return html`
    <div class="site-preview">
      <iframe title=${'Vista previa: ' + t.label} srcdoc=${doc} sandbox="" tabindex="-1"></iframe>
    </div>
    <p class="hint">Páginas: ${t.pages.map((p) => p.title).join(', ')}. Todo se puede cambiar después.</p>`;
}

const TEMPLATES = [
  ['blank', 'Tema en blanco'],
  ['blank-restaurante', 'Tema completo: restaurante'],
  ['blank-portfolio', 'Tema completo: portfolio'],
  ['blank-negocio', 'Tema completo: negocio local'],
];

const pick = (prompt) => api('pick-folder', { prompt }).then((r) => r.path);

export function Projects({ onOpen }) {
  const [reg, setReg] = useState(null);
  const [busy, setBusy] = useState(null);
  const [tpl, setTpl] = useState('blank');
  const load = () => api('projects').then(setReg);
  useLayoutEffect(() => { load(); }, []);
  if (!reg) return null;

  const open = (path) => attempt(async () => { setBusy('open'); try { await api('projects/open', { path }); onOpen(); } finally { setBusy(null); } });
  const submit = (kind) => (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    attempt(async () => {
      setBusy(kind);
      toast(kind === 'create' ? 'Creando el proyecto…' : 'Clonando…');
      try { await api(`projects/${kind}`, f); onOpen(); } finally { setBusy(null); }
    });
  };
  const browse = (e) => attempt(async () => {
    const path = await pick('Elige dónde guardar el proyecto');
    if (path) e.target.closest('form').elements.parent.value = path;
  });

  return html`
    <section class="projects">
      <h1>hubspot-builder</h1>
      <p class="muted">Diseña temas de HubSpot arrastrando bloques: cada sección llega a HubSpot como un módulo que marketing puede editar y mover. <a href="/manual" target="_blank" rel="noopener">Manual de uso</a></p>
      <h2>Recientes</h2>
      <ul class="list recent">
        ${reg.projects.length ? reg.projects.map((p) => html`
          <li key=${p.path} onClick=${() => open(p.path)}>
            <span class="grow"><strong>${p.name}</strong> <span class="muted small">${p.path}</span></span>
            <button class="ghost small" title="Quitar de la lista" onClick=${(e) => { e.stopPropagation(); attempt(async () => { await api('projects/forget', { path: p.path }); load(); }); }}>✕</button>
          </li>`) : html`<li class="muted">Aún no hay proyectos.</li>`}
      </ul>
      <div class="cards">
        <form class="card stack" onSubmit=${submit('create')}>
          <h3>Nuevo tema</h3>
          <label>Nombre<input name="name" required pattern="[A-Za-z0-9][A-Za-z0-9._-]*" placeholder="mi-web" /></label>
          <label>Carpeta<span class="pick"><input name="parent" required value=${reg.defaultParent} /><button type="button" class="secondary" onClick=${browse}>Explorar…</button></span></label>
          <label>Empezar con<select name="template" value=${tpl} onChange=${(e) => setTpl(e.target.value)}>${TEMPLATES.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select></label>
          ${tpl.startsWith('blank-') ? html`<${SitePreview} id=${tpl.slice(6)} />` : null}
          <button disabled=${!!busy}>${busy === 'create' ? 'Creando…' : 'Crear'}</button>
        </form>
        <div class="card stack">
          <h3>Abrir un proyecto</h3>
          <button disabled=${!!busy} onClick=${() => attempt(async () => { const p = await pick('Elige la carpeta del proyecto'); if (p) open(p); })}>Explorar…</button>
          <form class="stack" onSubmit=${(e) => { e.preventDefault(); open(e.target.elements.path.value.trim()); }}>
            <label>O escribe la ruta<input name="path" required placeholder="/Users/tu/Sites/mi-web" /></label>
            <button class="secondary" disabled=${!!busy}>Abrir ruta</button>
          </form>
        </div>
        <form class="card stack" onSubmit=${submit('clone')}>
          <h3>Clonar de git</h3>
          <label>URL del repositorio<input name="url" required placeholder="https://github.com/tu/web.git" /></label>
          <label>Carpeta<span class="pick"><input name="parent" required value=${reg.defaultParent} /><button type="button" class="secondary" onClick=${browse}>Explorar…</button></span></label>
          <button disabled=${!!busy}>${busy === 'clone' ? 'Clonando…' : 'Clonar'}</button>
        </form>
      </div>
    </section>`;
}

export const goProjects = () => set({ screen: 'projects', page: null, site: null, selected: null });
