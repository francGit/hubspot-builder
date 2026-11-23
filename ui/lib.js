import { h } from 'preact';
import { useState, useLayoutEffect } from 'preact/hooks';
import htm from 'htm';

export const html = htm.bind(h);

export async function api(path, body) {
  const res = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-astro-builder': '1', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

// ---------- avisos ----------
let toasts = [];
const toastSubs = new Set();
export function toast(msg, error = false) {
  const t = { id: Math.random(), msg, error };
  toasts = [...toasts, t];
  toastSubs.forEach((f) => f(toasts));
  setTimeout(() => { toasts = toasts.filter((x) => x !== t); toastSubs.forEach((f) => f(toasts)); }, error ? 8000 : 2500);
}
export function Toasts() {
  const [list, set] = useState(toasts);
  useLayoutEffect(() => { toastSubs.add(set); return () => toastSubs.delete(set); }, []);
  return html`<div class="toasts" role="status">${list.map((t) => html`<div key=${t.id} class=${'toast' + (t.error ? ' error' : '')}>${t.msg}</div>`)}</div>`;
}

// Ejecuta una acción mostrando el error si falla.
export async function attempt(fn) {
  try { return await fn(); } catch (e) { toast(e.message, true); return undefined; }
}

export const fileToDataUrl = (file) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = rej;
  r.readAsDataURL(file);
});

// ---------- pregunta con texto (sustituye a prompt(), que Electron no admite) ----------
let asking = null;
const askSubs = new Set();
export function ask(question, value = '') {
  return new Promise((resolve) => { asking = { question, value, resolve }; askSubs.forEach((f) => f(asking)); });
}
export function Ask() {
  const [q, setQ] = useState(asking);
  useLayoutEffect(() => { askSubs.add(setQ); return () => askSubs.delete(setQ); }, []);
  if (!q) return null;
  const done = (v) => { asking = null; askSubs.forEach((f) => f(null)); q.resolve(v); };
  return html`
    <div class="modal-back" onClick=${(e) => e.target === e.currentTarget && done(null)}>
      <form class="modal ask" role="dialog" aria-modal="true" aria-label=${q.question}
        onSubmit=${(e) => { e.preventDefault(); done(e.target.elements.v.value.trim() || null); }}
        onKeyDown=${(e) => { e.stopPropagation(); if (e.key === 'Escape') done(null); }}>
        <div class="modal-body stack">
          <label>${q.question}<input name="v" value=${q.value} autofocus ref=${(el) => el && setTimeout(() => el.select(), 0)} /></label>
        </div>
        <footer><button type="button" class="secondary" onClick=${() => done(null)}>Cancelar</button><button>Aceptar</button></footer>
      </form>
    </div>`;
}
