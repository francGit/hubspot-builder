import { render } from 'preact';
import { html, Toasts, Ask, attempt } from './lib.js';
import { useStore } from './state.js';
import { Projects } from './projects.js';
import { Editor, loadProject } from './editor.js';

function App() {
  const s = useStore();
  return html`
    ${s.screen === 'projects' ? html`<${Projects} onOpen=${() => attempt(loadProject)} />` : null}
    ${s.screen === 'editor' ? html`<${Editor} />` : null}
    ${s.screen === 'loading' ? html`<div class="center muted">Cargando…</div>` : null}
    <${Toasts} />
    <${Ask} />`;
}

render(html`<${App} />`, document.getElementById('app'));
attempt(loadProject);
