// Menú del clic derecho en el lienzo: las mismas acciones que Capas, junto al bloque.
import { useLayoutEffect } from 'preact/hooks';
import { S, useStore, set, locate } from './state.js';
import { removeNode, duplicateNode, wrapNode, copyNode, pasteNode, hasClipboard, makeGlobal, moveSibling, saveSection, target } from './actions.js';
import { html } from './lib.js';

export function ContextMenu() {
  const s = useStore();
  const m = s.menu;
  useLayoutEffect(() => {
    if (!m) return;
    const close = (e) => { if (!e.target.closest?.('.ctx-menu')) set({ menu: null }); };
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close); };
  }, [m]);
  const hit = m && s.selected && target(s.selected);
  if (!hit) return null;
  const run = (fn) => () => { set({ menu: null }); fn(); };
  const inGlobal = locate(s.selected)?.where.startsWith('g:');
  const items = [
    ['Copiar', '⌘C', () => copyNode()],
    hasClipboard() && ['Pegar', '⌘V', () => pasteNode()],
    ['Duplicar', '⌘D', () => duplicateNode()],
    ['Envolver en contenedor', '', () => wrapNode()],
    null,
    hit.index > 0 && ['Subir', '⌥↑', () => moveSibling(s.selected, -1)],
    hit.index < hit.list.length - 1 && ['Bajar', '⌥↓', () => moveSibling(s.selected, 1)],
    hit.parent && ['Seleccionar el padre', '←', () => set({ selected: hit.parent.id })],
    null,
    !inGlobal && hit.node.type !== 'global' && ['Hacer global', '', () => makeGlobal()],
    ['Guardar como sección…', '', () => saveSection()],
    null,
    ['Borrar', '⌫', () => removeNode(), 'danger'],
  ];
  const x = Math.min(m.x, window.innerWidth - 230);
  const y = Math.min(m.y, window.innerHeight - 340);
  return html`
    <div class="ctx-menu" role="menu" style=${{ left: x + 'px', top: y + 'px' }} onKeyDown=${(e) => e.key === 'Escape' && set({ menu: null })}>
      ${items.filter((i) => i !== false).map((i) => (i === null ? html`<hr />` : html`
        <button role="menuitem" class=${i[3] || ''} onClick=${run(i[2])}><span class="grow">${i[0]}</span><kbd>${i[1]}</kbd></button>`))}
    </div>`;
}
